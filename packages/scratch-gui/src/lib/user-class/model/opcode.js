// === SmT: クラスのブロックの opcode を作る・読み取る ===
import {messages, translate} from '../messages.js';

/**
 * opcode の形式は `userclass_<クラス>__<メソッド>__<種類>`。
 * ブロックの形も含めるので、形が変わったメソッドは別のブロックになる。
 */
export const PREFIX = 'userclass_';

/** コンストラクタのブロックのメソッド名。 */
export const CONSTRUCTOR = 'initialize';

const SEPARATOR = '__';

/** opcode の末尾が表すブロックの種類（役割、形、クラスメソッドかどうか）。 */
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
 * opcode の末尾を決める。
 * @param {string} role - `new`、`call`、`key` のいずれか。
 * @param {string} shape - `command`、`value`、`boolean` のいずれか。
 * @param {boolean} [isStatic] - クラスメソッドなら true。
 * @returns {string} SUFFIXES のキー。
 */
export const suffixFor = (role, shape, isStatic = false) => {
    if (role === 'new') return 'new';
    if (role === 'key') return 'key';
    return `${isStatic ? 'static_' : ''}${shape}`;
};

/**
 * opcode を作る。
 * @param {string} className - クラス名。
 * @param {string} member - メソッド名、または CONSTRUCTOR。
 * @param {string} suffix - SUFFIXES のキー。
 * @returns {string} opcode。
 */
export const buildOpcode = (className, member, suffix) =>
    `${PREFIX}${className}${SEPARATOR}${member}${SEPARATOR}${suffix}`;

/**
 * opcode をクラス名、メソッド名、種類に分ける。
 * @param {string} opcode - 調べる opcode。
 * @returns {?{opcode: string, className: string, member: string, suffix: string, role: string, shape: string,
 *     static: boolean}} 読み取った内容。クラスのブロックでなければ null。
 */
export const parseOpcode = opcode => {
    const m = typeof opcode === 'string' ? OPCODE.exec(opcode) : null;
    if (!m) return null;
    return Object.assign({opcode, className: m[1], member: m[2], suffix: m[3]}, SUFFIXES[m[3]]);
};

/**
 * クラスのブロックの opcode かどうかを判定する。
 * @param {*} opcode - 調べる opcode。
 * @returns {boolean} `userclass_...` なら true。
 */
export const isUserClassOpcode = opcode => typeof opcode === 'string' && opcode.startsWith(PREFIX);

/**
 * 拡張機能の ID を除いた opcode を返す。
 * @param {string} opcode - opcode。
 * @returns {string} 拡張機能に登録する opcode。
 */
export const extensionOpcode = opcode => opcode.slice(PREFIX.length);

/**
 * opcode に使えないクラス名（`__` を含む、`_` で終わる）を調べる。
 * @param {string} className - クラス名。
 * @returns {?string} エラーメッセージ。問題なければ null。
 */
export const classNameProblem = className => {
    if (className.includes(SEPARATOR) || className.endsWith('_')) {
        return translate(messages.classNameUnderscore, {NAME: className});
    }
    return null;
};
