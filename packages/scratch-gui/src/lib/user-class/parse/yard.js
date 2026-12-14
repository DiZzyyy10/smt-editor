// === SmT: メソッドの上の YARD タグを読み取る ===
import {KEY_NAME} from './keys.js';

// 読み取るタグは `@return`、`@param`、`@note`、`@api private`、`@private` だけ

const TAG = /^#(\s*)@(\w+)(.*)$/;
const INDENT = /^#(\s*)/;
// `[Float, nil] 説明` の型の部分
const TYPES = /^\s*\[([^\]]*)\]/;

// `@param name [Type] 説明` または `@param [Type] name 説明`
const PARAM = /^\s*(?:\[([^\]]*)\]\s+[*&]*([^\s[\]]+)|[*&]*([^\s[\]]+)(?:\s+\[([^\]]*)\])?)/;

const NUMBER_TYPES = ['Integer', 'Float', 'Numeric', 'Number'];
const BOOLEAN_TYPES = ['Boolean', 'true', 'false', 'TrueClass', 'FalseClass'];

/**
 * 型の一覧をカンマで分ける（`<...>` などの中のカンマは除く）。
 * @param {string} text - `Integer, Array<String, Symbol>` など。
 * @returns {string[]} 型の一覧。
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

// `line` のすぐ上にあるタグを集める。字下げした行は前のタグの続き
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
 * メソッドのすぐ上の YARD コメントを読み取る。
 * @param {Map<number, string>} commentLines - readCommentLines の結果。
 * @param {number} line - メソッドの行番号。
 * @returns {{isPrivate: boolean, returns: ?string[], untypedReturn: ?number, params: object[], note: string}} 非公開かどうか、`@return` の型、型のない `@return` の行番号、`@param` の一覧、最初の `@note` の文。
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
    const note = tags.find(tag => tag.name === 'note');
    return {
        isPrivate: tags.some(tag => tag.name === 'private' || (tag.name === 'api' && tag.text.trim() === 'private')),
        returns: returns.length > 0 ? returns : null,
        untypedReturn,
        params,
        note: note ? note.text.trim() : ''
    };
};

/**
 * `@return` の型からブロックの形を決める。
 * @param {string[]} types - `@return` の型。
 * @returns {string} `command`、`boolean`、`value` のいずれか。
 */
export const shapeOfReturn = types => {
    const given = types.filter(type => type !== 'nil' && type !== 'void');
    if (given.length === 0) return 'command';
    return given.every(type => BOOLEAN_TYPES.includes(type)) ? 'boolean' : 'value';
};

/**
 * `Hash{:x, :y => Float}` からキーを取り出す。
 * @param {string[]} types - `@return` の型。
 * @returns {?string[]} `['x', 'y']` など。なければ null。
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
 * 型に合う入力欄の種類を返す（2 種類以上なら 1 つの入力欄にできない）。
 * @param {string[]} types - 型の一覧。
 * @param {string[]} hardware - ハードウェアのクラス名。
 * @returns {Array<?string>} 入力欄の種類。型から決まらないものは null。
 */
export const slotsOfTypes = (types, hardware) =>
    [...new Set(types.filter(type => type !== 'nil').map(type => slotOfType(type, hardware)))];
