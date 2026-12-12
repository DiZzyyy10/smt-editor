// === Smalruby: This file is Smalruby-specific (Ruby generation for blocks built from pasted class text) ===
import {ghostSpecFor} from '../user-class/model/block-specs.js';
import {messages, translate} from '../user-class/messages.js';
import {inputName, isSetterName, slotKind} from '../user-class/model/params.js';
import {getRegistry} from '../user-class/registry-store.js';

/**
 * How a slot prints is decided by the slot, never by what was typed into it (see slotKind in model/params.js):
 * a block dropped into a slot (a variable, an operator, a Ruby expression) prints as itself; the slot's own field
 * prints as its kind says. A slot whose field is empty counts as "not given".
 */

const IDENTIFIER = /^[A-Za-z_]\w*$/;
const SYMBOL_NAME = /^[A-Za-z_]\w*[?!=]?$/;

/**
 * What one input holds.
 * @param {RubyGenerator} Generator The RubyGenerator.
 * @param {object} block - The block.
 * @param {string} name - Input name.
 * @returns {{own: boolean, text: string, code: string}} `own` is true when the input holds the slot's own field
 *     (no block dropped in); `text` is that field's text; `code` is the input as Ruby.
 */
const slotOf = (Generator, block, name) => {
    const input = Generator.getInputs(block)[name];
    const code = Generator.valueToCode(block, name, Generator.ORDER_NONE) || '';
    const child = input && Generator.getBlock(input.block || input.shadow);
    if (!child) return {own: true, text: '', code};
    const own = !input.block || input.block === input.shadow;
    const field = child.fields && (child.fields.TEXT || child.fields.NUM);
    return {own, text: own && field ? String(field.value) : '', code};
};

const quoteSymbol = (Generator, text) => (SYMBOL_NAME.test(text) ? `:${text}` : `:${Generator.quote_(text)}`);

// `options = {}`: the option names are not in the signature, so the slot holds keyword text such as
// `osr_t: :x1, osr_p: :x4` and is spliced into the call as it is.
const optionsCode = text => {
    const trimmed = text.trim();
    return trimmed === '' || trimmed === '{}' ? null : trimmed;
};

/**
 * The Ruby of one argument slot, or null when it is not given.
 * @param {RubyGenerator} Generator The RubyGenerator.
 * @param {object} block - The block.
 * @param {object} param - The parameter (from the BlockSpec).
 * @returns {?string} Ruby code.
 */
const argCode = (Generator, block, param) => {
    const slot = slotOf(Generator, block, inputName(param));
    if (!slot.own) return slot.code || null;
    const text = slot.text;
    if (text.trim() === '') return null;
    switch (slotKind(param)) {
    case 'options':
        return optionsCode(text);
    case 'symbol':
        return quoteSymbol(Generator, text.trim().replace(/^:/, ''));
    case 'handle':
        // a name the class gets from SmT's own blocks (i2c, gpio13); anything else is printed as the text it is
        return IDENTIFIER.test(text.trim()) ? text.trim() : Generator.quote_(text);
    case 'array':
        // the items as typed, in brackets (brackets typed into the slot are not doubled)
        return `[${text.trim().replace(/^\[([\s\S]*)\]$/, '$1')
            .trim()}]`;
    default:
        return slot.code;
    }
};

// A default that the call cannot be given as a value of the slot (a constant such as ADDR, which printed as text
// would be the string "ADDR"; nil): a slot that still shows it is the same as not giving the argument.
const isConstantDefault = param => typeof param.default === 'string' && /^(?:[A-Z][\w:]*|nil)$/.test(param.default.trim());

const isUntouchedConstant = (Generator, block, param) => {
    if (!isConstantDefault(param)) return false;
    const slot = slotOf(Generator, block, inputName(param));
    return slot.own && slot.text.trim() === param.default.trim();
};

// A default that reads the same outside the class: a number, a symbol, a string, true / false / nil
const PORTABLE_DEFAULT = /^(?:-?\d+(?:\.\d+)?|0x[0-9a-fA-F]+|:[A-Za-z_]\w*[?!]?|"(?:[^"\\#]|\\.)*"|'(?:[^'\\]|\\.)*'|true|false|nil)$/;

// What to pass for a positional parameter that was left out when a later argument has to be passed: its default when
// that reads the same outside the class, a constant of the class as Class::NAME (the default is evaluated inside the
// class, the call is outside), else nil.
const defaultCode = (param, className) => {
    const text = typeof param.default === 'string' ? param.default.trim() : '';
    if (PORTABLE_DEFAULT.test(text)) return text;
    return /^[A-Z]\w*$/.test(text) ? `${className}::${text}` : 'nil';
};

const callArguments = (Generator, block, spec) => {
    const out = [];
    let pending = []; // positional parameters left out, passed only if a later one is given
    spec.params.forEach(p => {
        const code = isUntouchedConstant(Generator, block, p) ? null : argCode(Generator, block, p);
        if (p.kind === 'req' || p.kind === 'opt') {
            if (code !== null) {
                out.push(...pending, code);
                pending = [];
            } else if (p.kind === 'req') {
                // a required parameter cannot be left out: `nil` keeps the call the right shape and the gap visible
                out.push(...pending, 'nil');
                pending = [];
            } else {
                pending.push(defaultCode(p, spec.className));
            }
        } else if (p.kind === 'key' || p.kind === 'keyreq') {
            if (code !== null) out.push(`${p.name}: ${code}`);
            else if (p.kind === 'keyreq') out.push(`${p.name}: nil`);
        }
    });
    return out.length ? `(${out.join(', ')})` : '';
};

const registryOf = Generator => {
    const target = Generator.currentTarget;
    return getRegistry(target && target.runtime);
};

// What the editor knows about the block: its description in the registry, or - for a block the class text no longer
// defines - what the stored block itself shows.
const specOf = (Generator, block) => {
    const registry = registryOf(Generator);
    return (registry && registry.specs[block.opcode]) ||
        ghostSpecFor(block.opcode, Object.keys(Generator.getInputs(block)));
};

// `# SmT: ...` lines to print above a command block.
const notesFor = (Generator, block, spec) => {
    const label = `${spec.className}.${spec.role === 'new' ? 'new' : spec.member}`;
    if (spec.ghost) {
        // the method is still there, but as another kind of block: this one is the old version of it
        const registry = registryOf(Generator);
        const stillThere = registry && Object.values(registry.specs).some(other => other.className === spec.className &&
            other.member === spec.member && other.role === spec.role && other.static === spec.static);
        return [`# SmT: ${translate(stillThere ? messages.otherShape : messages.noBlockAnyMore, {NAME: label})}`];
    }
    // The method has other parameters now. The value the old slot held is not passed on, and saying so keeps the
    // call from silently changing meaning.
    const known = spec.params.map(inputName);
    return Object.keys(Generator.getInputs(block))
        .filter(name => name.startsWith('P_') && !known.includes(name))
        .map(name => [name, Generator.valueToCode(block, name, Generator.ORDER_NONE)])
        .filter(([, code]) => code && code !== '""')
        .map(([name, code]) => translate(messages.lostParameter, {NAME: label, PARAM: name.slice(2), VALUE: code}))
        .map(text => `# SmT: ${text}`);
};

// A name typed into the object slot (`dog`, also `$dog`) is the object of that name, printed as a global: the same
// Ruby a Stage variable `dog` dropped into the slot prints, so it converts back to that variable, it can be used from
// any script, and the multitask export shares it between tasks without a rule of its own.
const GLOBAL_NAME = /^\$?([A-Za-z_]\w*)$/;

// The object of a block: the variable dropped into the slot, or a typed name; any other text (the `[dog]`
// placeholder) prints as the string it is, so the Ruby shows the mistake.
const objectCode = (Generator, block) => {
    const slot = slotOf(Generator, block, 'OBJ');
    const typed = slot.own && GLOBAL_NAME.exec(slot.text.trim());
    if (typed) return `$${typed[1]}`;
    return slot.code || '""';
};

const generate = (Generator, block) => {
    const spec = specOf(Generator, block);
    if (!spec) return '';
    const object = () => objectCode(Generator, block);
    const notes = spec.shape === 'command' ? notesFor(Generator, block, spec).map(n => `${n}\n`)
        .join('') : '';

    if (spec.role === 'new') {
        return `${notes}${object()} = ${spec.className}.new${callArguments(Generator, block, spec)}\n`;
    }
    if (spec.role === 'key') {
        const key = Generator.getFieldValue(block, 'KEY') || (spec.keys && spec.keys[0]) || '';
        return [`${object()}.${spec.member}[:${key}]`, Generator.ORDER_INDEX];
    }

    const receiver = spec.static ? spec.className : object();
    let code;
    if (!spec.static && (spec.setter || isSetterName(spec.member, spec.params))) {
        const value = argCode(Generator, block, spec.params[0]);
        code = `${receiver}.${spec.member.slice(0, -1)} = ${value === null ? 'nil' : value}`;
    } else {
        code = `${receiver}.${spec.member}${callArguments(Generator, block, spec)}`;
    }
    return spec.shape === 'command' ? `${notes}${code}\n` : [code, Generator.ORDER_ATOMIC];
};

/**
 * Give the generator a function for every block of the pasted classes. The set of opcodes depends on the class text of
 * the project, so this is called each time the registry is rebuilt (user-class/index.js), with the blocks the class
 * text defines and the ghost blocks the project still uses. A function stays defined when its block disappears from
 * the class text: it looks the block up when it is asked, and prints a block it no longer finds as a ghost.
 * @param {RubyGenerator} Generator The RubyGenerator.
 * @param {object} registry - The registry (registry.js).
 */
export const defineUserClassGenerators = (Generator, registry) => {
    const handle = block => generate(Generator, block);
    Object.keys(registry.specs).concat(Object.keys(registry.ghosts))
        .forEach(opcode => {
            Generator[opcode] = handle;
        });
};
