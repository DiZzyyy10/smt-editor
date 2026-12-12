// === Smalruby: This file is Smalruby-specific (reads the YARD tags above the methods of a pasted class) ===
import {KEY_NAME} from './keys.js';

/**
 * The author of a class says what its blocks are with standard YARD tags (https://yardoc.org/). Only what decides a
 * block is read: `@return`, `@param`, `@api private` and `@private`. A tag is followed as written, never corrected.
 */

const TAG = /^#(\s*)@(\w+)(.*)$/;
const INDENT = /^#(\s*)/;
// `[Float, nil] a description`
const TYPES = /^\s*\[([^\]]*)\]/;

// `@param name [Type] description`, or `@param [Type] name description`
const PARAM = /^\s*(?:\[([^\]]*)\]\s+[*&]*([^\s[\]]+)|[*&]*([^\s[\]]+)(?:\s+\[([^\]]*)\])?)/;

const NUMBER_TYPES = ['Integer', 'Float', 'Numeric', 'Number'];
const BOOLEAN_TYPES = ['Boolean', 'true', 'false', 'TrueClass', 'FalseClass'];

/**
 * Split a list at the commas (and semicolons) that are not inside `<...>`, `{...}` or `(...)`.
 * @param {string} text - `Integer, Array<String, Symbol>`.
 * @returns {string[]} `['Integer', 'Array<String, Symbol>']`.
 */
export const splitTypes = text => {
    const out = [''];
    let depth = 0;
    [...text].forEach((ch, i) => {
        if ('<{('.includes(ch)) depth++;
        if ('>})'.includes(ch) && text.slice(i - 1, i + 1) !== '=>') depth--;
        if (',;'.includes(ch) && depth === 0) out.push('');
        else out[out.length - 1] += ch;
    });
    return out.map(type => type.trim()).filter(Boolean);
};

// The tags in the comment lines directly above `line`, in order. A line that is indented more than its tag continues it.
const tagsAbove = (commentLines, line) => {
    let first = line;
    while (commentLines.has(first - 1)) first--;
    const tags = [];
    let current = null;
    for (let l = first; l < line; l++) {
        const text = commentLines.get(l);
        const indent = INDENT.exec(text)[1].length;
        const tag = TAG.exec(text);
        if (current && indent > current.indent) {
            current.text += ` ${text.slice(1).trim()}`;
        } else if (tag) {
            current = {name: tag[2], text: tag[3], indent, line: l};
            tags.push(current);
        } else {
            current = null;
        }
    }
    return tags;
};

/**
 * What the YARD comment directly above a def or an attribute says.
 * @param {Map<number, string>} commentLines - From readCommentLines.
 * @param {number} line - Line of the def or attribute.
 * @returns {{isPrivate: boolean, returns: ?string[], untypedReturn: ?number, params: object[]}} `returns` are the types
 *     of `@return` (null without one); `untypedReturn` is the line of a `@return` that names no type; `params` has
 *     `{name, types, line}` for every `@param`.
 */
export const readYard = (commentLines, line) => {
    const tags = tagsAbove(commentLines, line);
    const returns = [];
    let untypedReturn = null;
    tags.filter(tag => tag.name === 'return').forEach(tag => {
        const types = splitTypes((TYPES.exec(tag.text) || ['', ''])[1]);
        if (types.length === 0) untypedReturn = tag.line;
        returns.push(...types);
    });
    const params = tags.filter(tag => tag.name === 'param').map(tag => ({tag, match: PARAM.exec(tag.text)}))
        .filter(({match}) => match)
        .map(({tag, match}) => ({
            name: match[2] || match[3], types: splitTypes(match[1] || match[4] || ''), line: tag.line
        }));
    return {
        isPrivate: tags.some(tag => tag.name === 'private' || (tag.name === 'api' && tag.text.trim() === 'private')),
        returns: returns.length > 0 ? returns : null,
        untypedReturn,
        params
    };
};

/**
 * The shape of the block of a method that returns these types.
 * @param {string[]} types - The types of `@return`.
 * @returns {string} `command`, `boolean` or `value`.
 */
export const shapeOfReturn = types => {
    const given = types.filter(type => type !== 'nil' && type !== 'void');
    if (given.length === 0) return 'command';
    return given.every(type => BOOLEAN_TYPES.includes(type)) ? 'boolean' : 'value';
};

/**
 * The symbol keys a hash type lists: `Hash{:x, :y => Float}`.
 * @param {string[]} types - The types of `@return`.
 * @returns {?string[]} `['x', 'y']`, or null when no type lists symbol keys.
 */
export const hashKeysOf = types => {
    const hash = types.map(type => /^Hash\{(.*)\}$/.exec(type)).find(Boolean);
    if (!hash) return null;
    const keys = splitTypes(hash[1]).map(entry => entry.split('=>')[0].trim())
        .filter(key => key.startsWith(':') && KEY_NAME.test(key.slice(1)))
        .map(key => key.slice(1));
    return keys.length > 0 ? [...new Set(keys)] : null;
};

const slotOfType = (type, hardware) => {
    if (NUMBER_TYPES.includes(type)) return 'number';
    if (type === 'String') return 'text';
    if (type === 'Symbol' || type.startsWith(':')) return 'symbol';
    if (/^Array\b/.test(type)) return 'array';
    return hardware.includes(type) ? 'handle' : null;
};

/**
 * The slots a list of types asks for. `[Integer, Float]` is one kind of slot; `[Integer, String]` is two, which no slot
 * can be.
 * @param {string[]} types - The types of a `@param`, or of the `@return` above an attribute.
 * @param {string[]} hardware - The classes of the hardware handles (I2C, GPIO, ...).
 * @returns {Array<?string>} The different slot kinds, in order (see slotKind in model/params.js); null stands for a type
 *     that says nothing about the slot (Hash, another class).
 */
export const slotsOfTypes = (types, hardware) =>
    [...new Set(types.filter(type => type !== 'nil').map(type => slotOfType(type, hardware)))];
