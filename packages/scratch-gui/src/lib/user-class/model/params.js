// === Smalruby: This file is Smalruby-specific (how the parameters of a pasted class become block slots) ===

/**
 * The rules about parameters that the palette, the Ruby generator and the Ruby converter all share. A parameter is
 * `{name, kind, default}` as parse-class-interface.js reads it; kind is req, opt, rest, key, keyreq, keyrest or block.
 */

const USABLE_KINDS = ['req', 'opt', 'key', 'keyreq'];

/**
 * The parameters that get a slot. Splat and block parameters have none.
 * @param {object[]} params - All parameters of a method.
 * @returns {object[]} The ones with a slot.
 */
export const usableParams = params => params.filter(p => USABLE_KINDS.includes(p.kind));

/**
 * `options = {}` (a hash of keyword options): the option names are not in the signature, so the slot holds the keyword
 * text, such as `osr_t: :x1, osr_p: :x4`, which is spliced into the call as it is.
 * @param {object} param - A parameter.
 * @returns {boolean} true for an options parameter.
 */
export const isOptionsParam = param =>
    param.kind === 'opt' && typeof param.default === 'string' && param.default.trim() === '{}';

/**
 * `count=` with one parameter reads as the assignment it prints: obj.count = value.
 * @param {string} name - Method name.
 * @param {object[]} params - The method's usable parameters.
 * @returns {boolean} true for a setter.
 */
export const isSetterName = (name, params) => /^[A-Za-z_]\w*=$/.test(name) && params.length === 1;

/**
 * The name of the block input that holds a parameter.
 * @param {object} param - A parameter.
 * @returns {string} `P_<name>`.
 */
export const inputName = param => `P_${param.name}`;

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;
const HEX_TEXT = /^0x[0-9a-fA-F]+$/;
const SYMBOL_TEXT = /^:[A-Za-z_]\w*[?!]?$/;
const STRING_TEXT = /^"((?:[^"\\]|\\.)*)"$|^'((?:[^'\\]|\\.)*)'$/;
const ARRAY_TEXT = /^\[([\s\S]*)\]$/;

/**
 * What a slot holds, and so how it prints. The kind comes from the class text, never from what a student typed:
 * The author names it with a YARD type (`@param i2c [I2C]`, see slotsOfTypes in parse/yard.js); without one:
 * - `number`: the default is a number (`age = 1`); a number slot, printed as a number.
 * - `symbol`: the default is a symbol (`range: :G2`); printed as `:text`.
 * - `handle`: only from the author's `@param i2c [I2C]`; printed as a bare name (`i2c`, `gpio13`), for the
 *   hardware handles SmT's own blocks create, which have no block of their own to drop in.
 * - `array`: the default is an array (`list = [1, 2]`), or `@param idate [Array]`; the slot holds the items
 *   (`26, 11, 17`) and prints them in brackets (`[26, 11, 17]`).
 * - `options`: `options = {}`; the keyword text is spliced into the call as it is.
 * - `text`: everything else; printed as a quoted string.
 * A block dropped into any slot (a variable, an operator) prints as itself.
 * @param {object} param - A parameter; `param.slot` is the kind the author's `@param` type names, if any.
 * @returns {string} `number`, `text`, `symbol`, `handle`, `array` or `options`.
 */
export const slotKind = param => {
    if (isOptionsParam(param)) return 'options';
    if (param.slot) return param.slot;
    const text = typeof param.default === 'string' ? param.default.trim() : '';
    if (NUMBER_TEXT.test(text) || HEX_TEXT.test(text)) return 'number';
    if (SYMBOL_TEXT.test(text)) return 'symbol';
    if (ARRAY_TEXT.test(text)) return 'array';
    return 'text';
};

/**
 * The text a fresh slot shows: the parameter's own default, written the way the slot shows it (a string default
 * without its quotes, a hex number in decimal). A default that is not a value of the slot's kind (a constant such as
 * ADDR, nil) is shown as it is written; a slot that still shows it counts as "not given" (see the Ruby generator).
 * @param {object} param - A parameter.
 * @returns {string} Text for the slot ('' for none).
 */
export const slotDefault = param => {
    const kind = slotKind(param);
    if (kind === 'options' || typeof param.default !== 'string') return '';
    const text = param.default.trim();
    if (kind === 'number' && HEX_TEXT.test(text)) return String(parseInt(text, 16));
    if (kind === 'number' && !NUMBER_TEXT.test(text)) return '';
    const string = kind === 'text' && STRING_TEXT.exec(text);
    if (string) return typeof string[1] === 'string' ? string[1] : string[2];
    const array = kind === 'array' && ARRAY_TEXT.exec(text);
    if (array) return array[1].trim();
    return text === 'nil' ? '' : text;
};

/**
 * The text of a slot in a block label: `address: [P_address]` for a keyword, `size [P_size]` otherwise.
 * @param {object} param - A parameter.
 * @returns {string} Label text.
 */
export const paramLabel = param => {
    const keyword = param.kind === 'key' || param.kind === 'keyreq';
    return `${keyword ? `${param.name}:` : param.name} [P_${param.name}]`;
};

/**
 * The class name written the way a variable would be (BMP280 -> bmp280, MathUtil -> math_util, AQM0802A -> aqm0802a).
 * @param {string} className - Class name, `Shapes::Square` for a class inside a module.
 * @returns {string} A variable name.
 */
export const defaultObjectName = className =>
    className.split('::').pop().replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase();

/**
 * What a fresh object slot shows: the class name as a variable name. A name in the object slot is the object of that
 * name (printed `$bmp280`, see the Ruby generator), so blocks dragged from the palette refer to the same object
 * without typing. A variable block can be dropped into the slot instead.
 * @param {string} className - Class name.
 * @returns {string} `bmp280` for BMP280.
 */
export const objectDefault = className => defaultObjectName(className);
