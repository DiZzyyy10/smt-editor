// === Smalruby: This file is Smalruby-specific (opcode names of the blocks made from pasted classes) ===
import {messages, translate} from '../messages.js';

/**
 * The one place that decides what a pasted-class opcode looks like, and reads one back.
 *
 *     userclass_<Class>__<member>__<suffix>
 *
 * - `<Class>` is the class name, `Shapes::Square` for a class inside `module Shapes`. It never contains `__`.
 * - `<member>` is the method name (`initialize` for the constructor block). It may contain anything a Ruby method name can.
 * - `<suffix>` says what kind of block it is (see SUFFIXES) and is always the last part, so the opcode is read back
 *   without guessing where the class ends: the class stops at the first `__`, the suffix starts after the last one.
 *
 * The shape (command / value / boolean) is part of the opcode on purpose. If the author changes what a method is
 * (`@return [void]` -> `[Float]`), the old blocks in the project keep the old shape and become ghost blocks instead of
 * being redrawn in a shape their script cannot hold.
 *
 * The extension id is the part before the first `_` (`userclass`); see getExtensionIdForOpcode in converter-errors.js.
 */
export const PREFIX = 'userclass_';

/** Member name of the constructor block. `initialize` is never offered as a method block, so it cannot clash. */
export const CONSTRUCTOR = 'initialize';

const SEPARATOR = '__';

/**
 * What each suffix means.
 * - role: `new` is `[obj] = Class.new ...`, `call` is a method call, `key` is `[obj].method [key]` (obj.method[:key]).
 * - shape: command (stack block), value (round reporter) or boolean (hexagonal reporter).
 * - static: the method belongs to the class (`def self.name`), so the block has no object slot.
 */
export const SUFFIXES = Object.freeze({
    new: Object.freeze({role: 'new', shape: 'command', static: false}),
    command: Object.freeze({role: 'call', shape: 'command', static: false}),
    value: Object.freeze({role: 'call', shape: 'value', static: false}),
    boolean: Object.freeze({role: 'call', shape: 'boolean', static: false}),
    key: Object.freeze({role: 'key', shape: 'value', static: false}),
    static_command: Object.freeze({role: 'call', shape: 'command', static: true}),
    static_value: Object.freeze({role: 'call', shape: 'value', static: true}),
    static_boolean: Object.freeze({role: 'call', shape: 'boolean', static: true})
});

const OPCODE = new RegExp(`^${PREFIX}(.+?)${SEPARATOR}(.+)${SEPARATOR}(${Object.keys(SUFFIXES).join('|')})$`);

/**
 * The suffix of a block.
 * @param {string} role - `new`, `call` or `key`.
 * @param {string} shape - `command`, `value` or `boolean` (ignored for `new` and `key`).
 * @param {boolean} [isStatic] - true for a class method.
 * @returns {string} A key of SUFFIXES.
 */
export const suffixFor = (role, shape, isStatic = false) => {
    if (role === 'new') return 'new';
    if (role === 'key') return 'key';
    return `${isStatic ? 'static_' : ''}${shape}`;
};

/**
 * Build the opcode of a block.
 * @param {string} className - Class name.
 * @param {string} member - Method name, or CONSTRUCTOR.
 * @param {string} suffix - A key of SUFFIXES.
 * @returns {string} The opcode.
 */
export const buildOpcode = (className, member, suffix) =>
    `${PREFIX}${className}${SEPARATOR}${member}${SEPARATOR}${suffix}`;

/**
 * Read an opcode back.
 * @param {string} opcode - Any opcode.
 * @returns {?{opcode: string, className: string, member: string, suffix: string, role: string, shape: string,
 *     static: boolean}} What the opcode says, or null when it is not a pasted-class opcode.
 */
export const parseOpcode = opcode => {
    const m = typeof opcode === 'string' ? OPCODE.exec(opcode) : null;
    if (!m) return null;
    return Object.assign({opcode, className: m[1], member: m[2], suffix: m[3]}, SUFFIXES[m[3]]);
};

/**
 * Whether an opcode belongs to a pasted-class block (including one that parseOpcode cannot read).
 * @param {*} opcode - Any opcode.
 * @returns {boolean} true for `userclass_...`.
 */
export const isUserClassOpcode = opcode => typeof opcode === 'string' && opcode.startsWith(PREFIX);

/**
 * The extension registers an opcode without its extension id.
 * @param {string} opcode - A full opcode.
 * @returns {string} The opcode as the userclass extension names it.
 */
export const extensionOpcode = opcode => opcode.slice(PREFIX.length);

/**
 * A class name the opcode scheme cannot carry. `__` separates the parts, and a trailing `_` would run into it.
 * @param {string} className - Class name.
 * @returns {?string} What is wrong, or null.
 */
export const classNameProblem = className => {
    if (className.includes(SEPARATOR) || className.endsWith('_')) {
        return translate(messages.classNameUnderscore, {NAME: className});
    }
    return null;
};
