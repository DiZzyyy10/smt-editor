// === SmT: ステージのコメントのクラスとパレットのブロックを同期する ===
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

// クラス定義の行（`class Name`、`class Name < Base` など）だけに一致する。ただのメモは対象外
const CLASS_HEADER = /^\s*class\s+[A-Z]\w*(?:\s*<\s*[A-Z][\w:]*(?:\.\w+)*(?:\([^)\n]*\))?)?\s*(?:#.*)?$/m;

/**
 * コメントがクラス定義かどうかを判定する。
 * @param {string} text - コメントの文字列。
 * @returns {boolean} クラス定義の行があれば true。
 */
export const isClassText = text => CLASS_HEADER.test(text);

const stageSources = vm => {
    const stage = vm.runtime.getTargetForStage();
    if (!stage) return [];
    return Object.values(stage.comments || {}).map(c => c.text || '')
        .filter(isClassText);
};

// ブロックにできないクラスを一覧から外し、理由を errors に入れる
const refuseClasses = (classes, errors) => {
    const hardware = hardwareClassNames(RubyToBlocksConverter);
    const reasonOf = cls => {
        // GPIO などの名前を許すと、プロジェクト全体の `GPIO.new` を奪ってしまう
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
 * クラス定義を読み直してレジストリを更新し、必要なら拡張機能を読み込む。
 * @param {VirtualMachine} vm - VM。
 * @returns {Promise<{registry: object, changed: boolean}>} 新しいレジストリと、パレットが変わったかどうか。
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

    const used = usedBlocks(rt.targets);
    const registry = buildRegistry({classes, errors, usedBlocks: used});
    const previous = getRegistry(rt);
    const changed = registry.signature !== (previous && previous.signature);
    setRegistry(rt, registry);
    defineUserClassGenerators(RubyGenerator, registry);

    const hasGhosts = Object.keys(registry.ghosts).length > 0;
    const loaded = vm.extensionManager.isExtensionLoaded(EXTENSION_ID);
    if ((classes.length > 0 || errors.length > 0 || hasGhosts) && !loaded) {
        // ブロックが未使用でも、構文エラーだけでも、カテゴリは表示する
        await vm.extensionManager.loadExtensionURL(EXTENSION_ID);
    } else if (loaded && changed) {
        await vm.extensionManager.refreshBlocks();
        // 配置済みのブロックは古い定義のままなので、描き直す
        const textOf = (from, opcode) => from && from.specs[opcode] && from.specs[opcode].text;
        const renamed = used.some(({opcode}) => textOf(previous, opcode) !== textOf(registry, opcode));
        if (hasGhosts || registry.stale.length > 0 || renamed) vm.emitWorkspaceUpdate();
    }
    return {registry, changed};
};

/**
 * プロジェクトの変更を監視し、クラスのブロックを同期し続ける。
 * @param {VirtualMachine} vm - VM。
 * @param {object} localeMessages - 表示言語のメッセージ。
 */
export const installUserClassSync = (vm, localeMessages) => {
    setLanguage(localeMessages);
    if (vm.smtUserClassSyncInstalled) return;
    vm.smtUserClassSyncInstalled = true;
    const rt = vm.runtime;
    let timer = null;

    // 拡張機能はプロジェクトより先に読み込まれるので、読み込み後にもう一度描き直す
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
 * パレットの表示言語を切り替える。
 * @param {VirtualMachine} vm - VM。
 * @param {object} localeMessages - 新しい言語のメッセージ。
 * @returns {Promise} 更新が終わると解決する。
 */
export const setUserClassLanguage = (vm, localeMessages) => {
    setLanguage(localeMessages);
    return syncUserClasses(vm).catch(log);
};
