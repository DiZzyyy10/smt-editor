// === SmT: クラスから作るブロックの定義 ===
import {CONSTRUCTOR, buildOpcode, extensionOpcode, suffixFor, parseOpcode} from './opcode.js';
import {inputName, isSetterName, objectDefault, paramLabel, slotDefault, slotKind, usableParams} from './params.js';

/**
 * ブロック 1 つの定義。
 * @typedef {object} BlockSpec
 * @property {string} opcode - opcode（opcode.js）。
 * @property {string} extensionOpcode - 拡張機能に登録する opcode。
 * @property {string} className - クラス名。
 * @property {string} member - メソッド名（コンストラクタは `initialize`）。
 * @property {string} suffix - opcode.js の SUFFIXES のキー。
 * @property {string} role - `new`、`call`、`key` のいずれか。
 * @property {string} shape - `command`、`value`、`boolean` のいずれか。
 * @property {boolean} static - クラスメソッドなら true。
 * @property {boolean} setter - `count=` のようなセッターなら true。
 * @property {{name: string, kind: string, default: ?string, slot: string}[]} params - 入力欄を持つ引数。
 * @property {string} text - ブロックの表示文字列。`[NAME]` は入力欄。
 * @property {object} args - 入力名 -> `{default: string, type: 'number'|'string', menu?: string}`。
 * @property {?{name: string, items: string[]}} menu - キーを選ぶメニュー。
 * @property {boolean} ghost - 定義がなくなったブロックなら true。
 */

const plainParam = p => ({
    name: p.name, kind: p.kind, default: typeof p.default === 'string' ? p.default : null, slot: slotKind(p)
});

// 数の入力欄だけ `number`、ほかはすべて `string`
const argsFor = (className, isStatic, params) => {
    const args = {};
    if (!isStatic) args.OBJ = {default: objectDefault(className), type: 'string'};
    params.forEach(p => {
        args[inputName(p)] = {default: slotDefault(p), type: slotKind(p) === 'number' ? 'number' : 'string'};
    });
    return args;
};

const makeSpec = fields => Object.assign({
    setter: false, params: [], menu: null, ghost: false
}, fields, {
    opcode: buildOpcode(fields.className, fields.member, fields.suffix),
    extensionOpcode: extensionOpcode(buildOpcode(fields.className, fields.member, fields.suffix))
});

// `@note` の文をブロック名の前に付ける。`[...]` や `%1` は入力欄として読まれるので全角にする
const withNote = (note, text) => {
    if (!note) return text;
    const safe = note.replace(/\[/g, '［').replace(/\]/g, '］')
        .replace(/%(?=[\d{])/g, '％');
    return `${safe}: ${text}`;
};

/**
 * 1 つのクラスから作るブロックの一覧を返す。
 * @param {object} cls - クラスの情報（継承は解決済み）。
 * @returns {BlockSpec[]} ブロックの定義（先頭はコンストラクタ）。
 */
export const blockSpecsFor = cls => {
    const specs = [];
    const className = cls.name;

    const ctorParams = usableParams(cls.ctor ? cls.ctor.params : []).map(plainParam);
    specs.push(makeSpec({
        className, member: CONSTRUCTOR, suffix: 'new', role: 'new', shape: 'command', static: false,
        params: ctorParams,
        text: withNote(cls.ctor && cls.ctor.note, `[OBJ] = ${className}.new ${ctorParams.map(paramLabel).join(' ')}`.trim()),
        args: argsFor(className, false, ctorParams)
    }));

    cls.methods.forEach(method => {
        const params = usableParams(method.params).map(plainParam);
        const isStatic = Boolean(method.static);
        const setter = !isStatic && isSetterName(method.name, params);
        const shape = method.kind;
        const labels = params.map(paramLabel).join(' ');

        let text = `[OBJ].${method.name} ${labels}`.trim();
        if (setter) text = `[OBJ].${method.name.slice(0, -1)} = [P_${params[0].name}]`;
        if (isStatic) text = `${className}.${method.name} ${labels}`.trim();
        specs.push(makeSpec({
            className, member: method.name, suffix: suffixFor('call', shape, isStatic), role: 'call', shape,
            static: isStatic, setter, params, text: withNote(method.note, text), args: argsFor(className, isStatic, params)
        }));

        // ハッシュを返すメソッドには、キーを選ぶ `[OBJ].accel [KEY]` ブロックも作る
        if (!isStatic && method.keys && method.keys.length > 0 && shape === 'value') {
            const menuName = `${className}_${method.name}_keys`;
            specs.push(makeSpec({
                className, member: method.name, suffix: 'key', role: 'key', shape: 'value', static: false,
                keys: method.keys.slice(), text: withNote(method.note, `[OBJ].${method.name} [KEY]`),
                args: Object.assign(argsFor(className, false, []), {
                    KEY: {default: method.keys[0], type: 'string', menu: menuName}
                }),
                menu: {name: menuName, items: method.keys.slice()}
            }));
        }
    });
    return specs;
};

/**
 * 定義がなくなったブロックの代わりを作る（無いとエディタが残りのスクリプトごと消してしまう）。
 * @param {string} opcode - 保存されているブロックの opcode。
 * @param {string[]} storedInputs - 保存されている入力名。
 * @returns {?BlockSpec} ブロックの定義。クラスのブロックでなければ null。
 */
export const ghostSpecFor = (opcode, storedInputs) => {
    const parsed = parseOpcode(opcode);
    if (!parsed) return null;
    // 入力欄の種類はもう分からないので text として扱う
    const params = storedInputs.filter(n => n.startsWith('P_'))
        .map(n => ({name: n.slice(2), kind: 'opt', default: null, slot: 'text'}));
    const labels = params.map(p => ` [P_${p.name}]`).join('');
    let text;
    if (parsed.role === 'new') text = `⚠ [OBJ] = ${parsed.className}.new${labels}`;
    else if (parsed.role === 'key') text = `⚠ [OBJ].${parsed.member} [KEY]`;
    else text = `⚠ ${parsed.static ? parsed.className : '[OBJ]'}.${parsed.member}${labels}`;

    const args = argsFor(parsed.className, parsed.static, params);
    // 初期値も分からないので、入力欄は空にする
    Object.keys(args).forEach(name => {
        args[name] = {default: '', type: 'string'};
    });
    if (parsed.role === 'key') args.KEY = {default: '', type: 'string'};
    return {
        opcode, extensionOpcode: extensionOpcode(opcode), className: parsed.className, member: parsed.member,
        suffix: parsed.suffix, role: parsed.role, shape: parsed.shape, static: parsed.static,
        setter: parsed.role === 'call' && !parsed.static && isSetterName(parsed.member, params),
        params, text, args, menu: null, ghost: true
    };
};
