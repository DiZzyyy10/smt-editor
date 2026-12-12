// === Smalruby: This file is Smalruby-specific (keeps the VM's userclass blocks in step with Stage class text) ===
import RubyParser from '../ruby-parser';
import RubyGenerator from '../ruby-generator';
import RubyToBlocksConverter from '../ruby-to-blocks-converter';
import {defineUserClassGenerators} from '../ruby-generator/smt_userclass.js';
import {messages, setLanguage, translate} from './messages.js';
import {parseClassInterface} from './parse-class-interface.js';
import {resolveInheritance} from './inheritance.js';
import {buildRegistry} from './registry.js';
import {usedBlocks} from './project-blocks.js';
import {classNameProblem} from './model/opcode.js';
import {SENSOR_CLASS_NAMES, builtInClassNames, hardwareClassNames} from './builtin-names.js';
import {getRegistry, setRegistry} from './registry-store.js';

const EXTENSION_ID = 'userclass';

const log = e => console.warn('[user-class]', e); // eslint-disable-line no-console

// A line that is only a class header (`class Name`, `class Name < Base`, `class Name < Struct.new(:x)`): a lesson note
// such as "in this class Students ..." or "class Notes for the teacher:" is prose, not Ruby.
const CLASS_HEADER = /^\s*class\s+[A-Z]\w*(?:\s*<\s*[A-Z][\w:]*(?:\.\w+)*(?:\([^)\n]*\))?)?\s*(?:#.*)?$/m;

/**
 * Whether the text of a Stage comment is a class (and not a note that mentions one).
 * @param {string} text - Text of a comment.
 * @returns {boolean} true when one of its lines is a class header.
 */
export const isClassText = text => CLASS_HEADER.test(text);

const stageSources = vm => {
    const stage = vm.runtime.getTargetForStage();
    if (!stage) return [];
    return Object.values(stage.comments || {}).map(c => c.text || '')
        .filter(isClassText);
};

/**
 * Take the classes that cannot get blocks out of the list and report why.
 * @param {object[]} classes - Interfaces; the refused ones are removed in place.
 * @param {object[]} errors - Where the reasons go.
 */
const refuseClasses = (classes, errors) => {
    const hardware = hardwareClassNames(RubyToBlocksConverter);
    const reasonOf = cls => {
        // A class called GPIO, PWM, ... would take over `GPIO.new(...)` of the whole project. Sensors are meant to be
        // replaced by a pasted driver of the same name, so they are allowed (and noted, see below).
        if (hardware.includes(cls.name)) {
            return translate(messages.builtInName, {NAME: cls.name});
        }
        return classNameProblem(cls.name);
    };
    classes.slice().forEach(cls => {
        const message = reasonOf(cls);
        if (!message) return;
        classes.splice(classes.indexOf(cls), 1);
        errors.push({line: cls.line, message});
    });
};

/**
 * Parse the class text in the Stage comments, publish what the editor knows about it as the registry (see
 * registry-store.js for who reads it), and make sure the extension
 * is loaded exactly when there is something to show.
 * @param {VirtualMachine} vm The VM.
 * @returns {Promise<{registry: object, changed: boolean}>} The new registry, and whether the palette is different.
 */
export const syncUserClasses = async vm => {
    const rt = vm.runtime;
    const prism = RubyParser.getPrism() || await RubyParser.loadPrism();
    const classes = [];
    const errors = [];
    stageSources(vm).forEach(text => {
        const result = parseClassInterface(prism.parse, text, hardwareClassNames(RubyToBlocksConverter));
        classes.push(...result.classes);
        errors.push(...result.errors, ...result.warnings);
    });
    refuseClasses(classes, errors);
    const {other} = builtInClassNames(RubyToBlocksConverter);
    classes.forEach(cls => {
        if (SENSOR_CLASS_NAMES.includes(cls.name)) {
            cls.diagnostics.push(translate(messages.replacesSensor, {NAME: cls.name}));
        } else if (other.includes(cls.name)) {
            cls.diagnostics.push(translate(messages.alsoBuiltIn, {NAME: cls.name}));
        }
    });
    resolveInheritance(classes);

    const registry = buildRegistry({classes, errors, usedBlocks: usedBlocks(rt.targets)});
    const previous = getRegistry(rt);
    const changed = registry.signature !== (previous && previous.signature);
    setRegistry(rt, registry);
    defineUserClassGenerators(RubyGenerator, registry);

    const hasGhosts = Object.keys(registry.ghosts).length > 0;
    const loaded = vm.extensionManager.isExtensionLoaded(EXTENSION_ID);
    if ((classes.length > 0 || errors.length > 0 || hasGhosts) && !loaded) {
        // A project that only carries class text (no userclass block yet) must still get the palette category,
        // and so must a class with a syntax error: the category then shows why nothing else appeared.
        await vm.extensionManager.loadExtensionURL(EXTENSION_ID);
    } else if (loaded && changed) {
        await vm.extensionManager.refreshBlocks();
        // Blocks already in a script keep the definition they were drawn with: show the warning sign on a ghost, and
        // the slots of a method whose parameters changed.
        if (hasGhosts || registry.stale.length > 0) vm.emitWorkspaceUpdate();
    }
    return {registry, changed};
};

/**
 * Keep the userclass blocks in step with the Stage class text for the lifetime of the VM.
 * @param {VirtualMachine} vm The VM.
 * @param {object} localeMessages - The texts of the editor's language.
 */
export const installUserClassSync = (vm, localeMessages) => {
    setLanguage(localeMessages);
    if (vm.smtUserClassSyncInstalled) return;
    vm.smtUserClassSyncInstalled = true;
    const rt = vm.runtime;
    let timer = null;

    // extensions load before the project's targets are added, so the first getInfo() sees no class text and the
    // script is drawn before its blocks exist. Once the project is fully loaded, rebuild and draw again.
    rt.on('PROJECT_LOADED', () => {
        syncUserClasses(vm).then(({registry}) => {
            if (registry.classes.length > 0 || Object.keys(registry.ghosts).length > 0) vm.emitWorkspaceUpdate();
        })
            .catch(log);
    });
    rt.on('PROJECT_CHANGED', () => {
        clearTimeout(timer);
        timer = setTimeout(() => syncUserClasses(vm).catch(log), 500);
    });
    syncUserClasses(vm).catch(log);
};

/**
 * Show the palette in another language.
 * @param {VirtualMachine} vm The VM.
 * @param {object} localeMessages - The texts of the new language.
 * @returns {Promise} Resolves when the palette is up to date.
 */
export const setUserClassLanguage = (vm, localeMessages) => {
    setLanguage(localeMessages);
    return syncUserClasses(vm).catch(log);
};
