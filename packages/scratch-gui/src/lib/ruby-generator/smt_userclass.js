// === SmT: クラスのブロックから Ruby を生成する ===
import {ghostSpecFor} from '../user-class/model/block-specs.js';
import {messages, translate} from '../user-class/messages.js';
import {inputName, isSetterName, slotKind} from '../user-class/model/params.js';
import {getRegistry} from '../user-class/registry-store.js';

// 入力欄の値は、入力された文字列ではなく入力欄の種類（slotKind）に従って出力する

const IDENTIFIER = /^[A-Za-z_]\w*$/;
const SYMBOL_NAME = /^[A-Za-z_]\w*[?!=]?$/;

// 入力欄の内容を返す。own は、ブロックが入っておらず直接入力された値なら true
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

// `options = {}` の入力欄は、キーワード引数の文字列をそのまま出力する
const optionsCode = text => {
    const trimmed = text.trim();
    return trimmed === '' || trimmed === '{}' ? null : trimmed;
};

// 引数 1 つ分の Ruby を返す（空欄なら null）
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
        // `i2c` や `gpio13` のような名前はそのまま、それ以外は文字列として出力する
        return IDENTIFIER.test(text.trim()) ? text.trim() : Generator.quote_(text);
    case 'array':
        // 入力された要素を [ ] で囲む（[ ] 付きで入力されても二重にしない）
        return `[${text.trim().replace(/^\[([\s\S]*)\]$/, '$1')
            .trim()}]`;
    default:
        return slot.code;
    }
};

// 初期値が定数や nil のまま変更されていない入力欄は、引数なしとして扱う
const isConstantDefault = param => typeof param.default === 'string' && /^(?:[A-Z][\w:]*|nil)$/.test(param.default.trim());

const isUntouchedConstant = (Generator, block, param) => {
    if (!isConstantDefault(param)) return false;
    const slot = slotOf(Generator, block, inputName(param));
    return slot.own && slot.text.trim() === param.default.trim();
};

// クラスの外でも同じ意味になる初期値（数、シンボル、文字列など）
const PORTABLE_DEFAULT = /^(?:-?\d+(?:\.\d+)?|0x[0-9a-fA-F]+|:[A-Za-z_]\w*[?!]?|"(?:[^"\\#]|\\.)*"|'(?:[^'\\]|\\.)*'|true|false|nil)$/;

// 途中の引数が省略されたときに渡す値を返す（定数は `クラス名::定数名`）
const defaultCode = (param, className) => {
    const text = typeof param.default === 'string' ? param.default.trim() : '';
    if (PORTABLE_DEFAULT.test(text)) return text;
    return /^[A-Z]\w*$/.test(text) ? `${className}::${text}` : 'nil';
};

const callArguments = (Generator, block, spec) => {
    const out = [];
    let pending = []; // 省略された引数（後ろの引数があるときだけ渡す）
    spec.params.forEach(p => {
        const code = isUntouchedConstant(Generator, block, p) ? null : argCode(Generator, block, p);
        if (p.kind === 'req' || p.kind === 'opt') {
            if (code !== null) {
                out.push(...pending, code);
                pending = [];
            } else if (p.kind === 'req') {
                // 必須の引数は省略できないので nil を渡す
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

// ブロックの定義を返す（定義がなくなっていればゴーストブロックとして扱う）
const specOf = (Generator, block) => {
    const registry = registryOf(Generator);
    return (registry && registry.specs[block.opcode]) ||
        ghostSpecFor(block.opcode, Object.keys(Generator.getInputs(block)));
};

// ブロックの上に出力する `# SmT: ...` の注意書きを作る
const notesFor = (Generator, block, spec) => {
    const label = `${spec.className}.${spec.role === 'new' ? 'new' : spec.member}`;
    if (spec.ghost) {
        // メソッドが別の形のブロックとして残っているかを調べる
        const registry = registryOf(Generator);
        const stillThere = registry && Object.values(registry.specs).some(other => other.className === spec.className &&
            other.member === spec.member && other.role === spec.role && other.static === spec.static);
        return [`# SmT: ${translate(stillThere ? messages.otherShape : messages.noBlockAnyMore, {NAME: label})}`];
    }
    // なくなった引数に残っている値は使われないことを知らせる
    const known = spec.params.map(inputName);
    return Object.keys(Generator.getInputs(block))
        .filter(name => name.startsWith('P_') && !known.includes(name))
        .map(name => [name, Generator.valueToCode(block, name, Generator.ORDER_NONE)])
        .filter(([, code]) => code && code !== '""')
        .map(([name, code]) => translate(messages.lostParameter, {NAME: label, PARAM: name.slice(2), VALUE: code}))
        .map(text => `# SmT: ${text}`);
};

// 入力欄に書かれた名前（`dog`）はグローバル変数 `$dog` として出力する
const GLOBAL_NAME = /^\$?([A-Za-z_]\w*)$/;

// オブジェクトの入力欄の Ruby を返す（名前でない文字列は、間違いに気づけるようそのまま文字列にする）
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
 * クラスのブロックごとに Ruby の生成関数を登録する。
 * @param {RubyGenerator} Generator - RubyGenerator。
 * @param {object} registry - レジストリ。
 */
export const defineUserClassGenerators = (Generator, registry) => {
    const handle = block => generate(Generator, block);
    Object.keys(registry.specs).concat(Object.keys(registry.ghosts))
        .forEach(opcode => {
            Generator[opcode] = handle;
        });
};
