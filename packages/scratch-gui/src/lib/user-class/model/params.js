// === SmT: メソッドの引数をブロックの入力欄にする ===

const USABLE_KINDS = ['req', 'opt', 'key', 'keyreq'];

/**
 * 入力欄を持つ引数だけを返す（`*args` や `&block` は除く）。
 * @param {object[]} params - メソッドの全引数。
 * @returns {object[]} 入力欄を持つ引数。
 */
export const usableParams = params => params.filter(p => USABLE_KINDS.includes(p.kind));

/**
 * `options = {}` の引数かどうかを判定する。
 * @param {object} param - 引数。
 * @returns {boolean} オプション引数なら true。
 */
export const isOptionsParam = param =>
    param.kind === 'opt' && typeof param.default === 'string' && param.default.trim() === '{}';

/**
 * `count=` のようなセッターかどうかを判定する。
 * @param {string} name - メソッド名。
 * @param {object[]} params - 入力欄を持つ引数。
 * @returns {boolean} セッターなら true。
 */
export const isSetterName = (name, params) => /^[A-Za-z_]\w*=$/.test(name) && params.length === 1;

/**
 * 引数の入力名を返す。
 * @param {object} param - 引数。
 * @returns {string} `P_<名前>`。
 */
export const inputName = param => `P_${param.name}`;

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;
const HEX_TEXT = /^0x[0-9a-fA-F]+$/;
const SYMBOL_TEXT = /^:[A-Za-z_]\w*[?!]?$/;
const STRING_TEXT = /^"((?:[^"\\]|\\.)*)"$|^'((?:[^'\\]|\\.)*)'$/;
const ARRAY_TEXT = /^\[([\s\S]*)\]$/;

/**
 * 入力欄の種類を決める。`@param` の型を優先し、なければ初期値から判断する。
 * @param {object} param - 引数。
 * @returns {string} `number`、`text`、`symbol`、`handle`、`array`、`options` のいずれか。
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
 * 入力欄に最初に表示する文字列を返す。
 * @param {object} param - 引数。
 * @returns {string} 初期値（なければ空文字列）。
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
 * ブロックに表示する引数のラベルを作る。
 * @param {object} param - 引数。
 * @returns {string} キーワード引数は `address: [P_address]`、ほかは `size [P_size]`。
 */
export const paramLabel = param => {
    const keyword = param.kind === 'key' || param.kind === 'keyreq';
    return `${keyword ? `${param.name}:` : param.name} [P_${param.name}]`;
};

/**
 * クラス名を変数名の形にする（BMP280 -> bmp280）。
 * @param {string} className - クラス名。
 * @returns {string} 変数名。
 */
export const defaultObjectName = className =>
    className.split('::').pop().replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase();

/**
 * オブジェクトの入力欄に最初に表示する名前を返す。
 * @param {string} className - クラス名。
 * @returns {string} BMP280 なら `bmp280`。
 */
export const objectDefault = className => defaultObjectName(className);
