// === SmT: 貼り付けたクラスを使う Ruby をブロックに変換する ===
import {
    CallNode,
    GlobalVariableWriteNode,
    InstanceVariableWriteNode,
    LocalVariableWriteNode
} from '@ruby/prism/src/nodes.js';
import Utils from './smt_common.js';
import {RubyToBlocksConverterError} from './errors';
import {messages} from './converter-errors';
import {messages as coreMessages} from './ast-handlers/core';
import {SENSOR_CLASS_NAMES} from '../user-class/builtin-names.js';
import {inputName, slotKind} from '../user-class/model/params.js';
import {variableClasses} from '../user-class/project-blocks.js';
import {getRegistry} from '../user-class/registry-store.js';

const registryOf = converter => getRegistry(converter.vm && converter.vm.runtime);

// 値を Ruby に書かれたとおりの文字列にする（できない値はエラー）
const literalText = (converter, value) => {
    const LITERAL_TYPES = ['sym', 'int', 'float', 'str', 'nil'];
    if (value && value._isPrimitive && LITERAL_TYPES.includes(value.type) && value.node) {
        return converter._getSource(value.node);
    }
    if (value && value._isPrimitive) {
        if (value.type === 'sym') return `:${value.value}`;
        if (value.type === 'int' || value.type === 'float') return String(value.value);
        if (value.type === 'str') return JSON.stringify(value.value);
        if (value.type === 'nil') return 'nil';
    } else if (value && value.comment) {
        // true / false は目印のコメントが付いたブロックとして届く
        const comment = converter._context.comments[value.comment];
        const marker = String((comment && comment.text) || '');
        if (marker.includes('@ruby:literal:true')) return 'true';
        if (marker.includes('@ruby:literal:false')) return 'false';
    }
    throw new Error('This value cannot be written in an options slot (use symbols, numbers, strings, true, false or nil)');
};

const hashText = (converter, hash) => {
    const parts = [];
    hash.value.forEach((value, key) => {
        if (!key || !key._isPrimitive || key.type !== 'sym') {
            throw new Error('Only keys like osr_t: can be used in an options slot');
        }
        parts.push(`${key.value}: ${literalText(converter, value)}`);
    });
    return parts.join(', ');
};

const isPrimitiveOf = (arg, ...types) => Boolean(arg && arg._isPrimitive && types.includes(arg.type));

// 入力欄の種類ごとの名前
const KIND_MESSAGES = {
    text: messages.userClassKindText,
    number: messages.userClassKindNumber,
    symbol: messages.userClassKindSymbol,
    handle: messages.userClassKindHandle,
    array: messages.userClassKindArray,
    options: messages.userClassKindOptions
};

// 入力欄に入れられない値のエラーを作る
const cannotHold = (converter, arg, param, kind) => new RubyToBlocksConverterError(
    arg.node,
    converter._translator(messages.userClassArgumentDoesNotFit, {
        SOURCE: converter._truncateSource(converter._getSource(arg.node)),
        PARAM: param.name,
        KIND: KIND_MESSAGES[kind] ? converter._translator(KIND_MESSAGES[kind]) : kind
    })
);

// 引数を入力欄に入れる。元の Ruby に戻せない値はエラーにする
const setArg = (converter, block, param, arg) => {
    const input = inputName(param);
    const kind = slotKind(param);
    const empty = () => (kind === 'number' ?
        converter.addNumberInput(block, input, 'math_number', '', '') :
        converter.addTextInput(block, input, '', ''));
    const addBlock = value => (kind === 'number' ?
        converter.addNumberInput(block, input, 'math_number', value, '') :
        converter.addTextInput(block, input, value, ''));

    if (typeof arg === 'undefined' || arg === null) return empty();
    if (!arg._isPrimitive) return addBlock(arg);
    // 変換できない Ruby も nil として届くので、`nil` と書かれた場合だけ空欄にする
    const isNilLiteral = isPrimitiveOf(arg, 'nil') && arg.node && converter._getNodeTypeName(arg.node) === 'NilNode';
    if (isNilLiteral && param.kind === 'req') return empty();
    if (isPrimitiveOf(arg, 'sym')) {
        if (kind === 'symbol') return converter.addTextInput(block, input, `:${arg.value}`, '');
        return addBlock(converter._symbolToBlock(arg.value, arg.node));
    }
    if (kind === 'options' && isPrimitiveOf(arg, 'hash')) {
        try {
            return converter.addTextInput(block, input, hashText(converter, arg), '');
        } catch (e) {
            throw cannotHold(converter, arg, param, kind);
        }
    }
    if (kind === 'array' && isPrimitiveOf(arg, 'array')) {
        // 配列の要素は値だけ（変数や式は文字列にできない）
        if (!arg.value.every(item => isPrimitiveOf(item, 'int', 'float', 'str', 'sym', 'nil'))) {
            throw cannotHold(converter, arg, param, kind);
        }
        return converter.addTextInput(block, input, arg.value.map(item => literalText(converter, item)).join(', '), '');
    }
    if ((kind === 'text' || kind === 'number') && isPrimitiveOf(arg, 'int', 'float')) {
        return converter.addNumberInput(block, input, 'math_number', arg, '');
    }
    if ((kind === 'text' || kind === 'number') && isPrimitiveOf(arg, 'str')) {
        return converter.addTextInput(block, input, String(arg.value), '');
    }
    throw cannotHold(converter, arg, param, kind);
};

// キーワード引数が書かれているかを調べる
const hasKeyword = (hash, name) => Boolean(hash) &&
    [...hash.value.keys()].some(key => key && key._isPrimitive && key.type === 'sym' && key.value === name);

const fillArguments = (converter, block, params, args, node) => {
    const last = args[args.length - 1];
    const hasKeywords = params.some(p => p.kind === 'key' || p.kind === 'keyreq');
    const hash = hasKeywords && last && last._isPrimitive && last.type === 'hash' ? last : null;
    const positional = hash ? args.slice(0, -1) : args;
    // 変換できなかった引数は、黙って消さずにエラーにする
    const unconverted = () => new RubyToBlocksConverterError(node, converter._translator(messages.wrongInstruction, {
        SOURCE: converter._truncateSource(converter._getSource(node))
    }));
    let i = 0;
    params.forEach(p => {
        if (p.kind === 'req' || p.kind === 'opt') {
            const written = i < positional.length;
            const arg = positional[i];
            i++;
            if (written && (typeof arg === 'undefined' || arg === null)) throw unconverted();
            setArg(converter, block, p, arg);
        } else {
            const written = hasKeyword(hash, p.name);
            const arg = hash ? hash.get(`sym:${p.name}`) : null;
            if (written && (typeof arg === 'undefined' || arg === null)) throw unconverted();
            setArg(converter, block, p, arg);
        }
    });
};

// `x = Cls.new` の x を表す変数ブロックを作る
const variableBlockFor = (converter, scope, variable) => {
    const block = converter._callConvertersHandler('onVar', scope, variable);
    if (block) return block;
    const plain = converter.createBlock('data_variable', 'value');
    converter.addField(plain, 'VARIABLE', variable.name);
    plain.fields.VARIABLE.id = variable.id;
    return plain;
};

// 呼び出しに使える引数の数を一覧にする（キーワード引数はまとめて 1 つ）
const argCounts = params => {
    const required = params.filter(p => p.kind === 'req').length;
    const positional = params.filter(p => p.kind === 'req' || p.kind === 'opt').length;
    const hasKeywords = params.some(p => p.kind === 'key' || p.kind === 'keyreq');
    const counts = [];
    for (let n = required; n <= positional + (hasKeywords ? 1 : 0); n++) counts.push(n);
    return counts;
};

// ブロックの形と、コンバーターでの種類の対応
const BLOCK_TYPE_OF_SHAPE = {command: 'statement', value: 'value', boolean: 'value_boolean'};

const VARIABLE_WRITES = [LocalVariableWriteNode, InstanceVariableWriteNode, GlobalVariableWriteNode];

// 変数に代入している呼び出し（`x = ...`）を集める。`Name.new` はここでだけブロックにできる
const assignedCallsIn = root => {
    const calls = new Set();
    const walk = node => {
        if (VARIABLE_WRITES.some(type => node instanceof type) && node.value instanceof CallNode) calls.add(node.value);
        node.compactChildNodes().forEach(walk);
    };
    if (root) walk(root);
    return calls;
};

// 変換中の状態（どの変数にどのクラスが入っているか）を返す。変換ごとに作り直す
const stateOf = converter => {
    const context = converter._context;
    if (!context.userClass) {
        const targets = (converter.vm && converter.vm.runtime && converter.vm.runtime.targets) || [];
        context.userClass = {
            classOfVariable: variableClasses(targets, context.target),
            assignedCalls: null
        };
    }
    return context.userClass;
};

/**
 * クラスにないメソッドを呼んだときのエラーを作る。
 * @param {object} converter - RubyToBlocksConverter。
 * @param {object} node - Prism の CallNode。
 * @param {object} receiver - 変換済みのレシーバー。
 * @param {string} name - メソッド名。
 * @returns {?RubyToBlocksConverterError} エラー。貼り付けたクラスのオブジェクトでなければ null。
 */
export const userClassMethodError = (converter, node, receiver, name) => {
    const registry = registryOf(converter);
    const variable = receiver && receiver.fields && receiver.fields.VARIABLE;
    if (!registry || registry.classes.length === 0 || !variable) return null;
    const className = stateOf(converter).classOfVariable[variable.value];
    const cls = className && registry.classes.find(c => c.name === className);
    if (!cls) return null;
    let text = converter._translator(messages.userClassHasNoMethod, {
        SOURCE: converter._truncateSource(converter._getSource(node)),
        CLASS: cls.name,
        METHOD: name,
        METHODS: cls.methods.map(m => m.name).join(', ') || '-'
    });
    if (SENSOR_CLASS_NAMES.includes(cls.name)) {
        text += `\n${converter._translator(messages.userClassShadowsBuiltIn, {CLASS: cls.name})}`;
    }
    return new RubyToBlocksConverterError(node, text);
};

// ブロックの定義をクラスごとにまとめる
const groupByClass = registry => {
    const classes = {};
    Object.values(registry.specs).forEach(spec => {
        const entry = classes[spec.className] || (classes[spec.className] = {ctor: null, instance: {}, static: {}});
        if (spec.role === 'new') {
            entry.ctor = spec;
        } else if (spec.role === 'call') {
            (spec.static ? entry.static : entry.instance)[spec.member] = spec;
        }
    });
    return classes;
};

/**
 * どこにもつながっていない値ブロック（`d.age` だけの行など）をエラーにする。
 * @param {object} converter - RubyToBlocksConverter。
 * @param {object} block - 変換済みのブロック。
 */
export const rejectUnusedValue = (converter, block) => {
    const registry = registryOf(converter);
    const spec = registry && registry.specs[block.opcode];
    if (!spec || spec.shape === 'command' || block.parent) return;
    throw new RubyToBlocksConverterError(block, converter._translator(coreMessages.includeNotStatementBlocks));
};

const createCall = (converter, spec, node) => converter.createBlock(spec.opcode, BLOCK_TYPE_OF_SHAPE[spec.shape], node);

// `obj.method(...)` のブロックを作る
const methodCallBlock = (converter, spec, {receiver, args, node}) => {
    const block = createCall(converter, spec, node);
    converter.addTextInput(block, 'OBJ', receiver, '');
    fillArguments(converter, block, spec.params, args, node);
    return block;
};

// メソッド名ごとに、それを持つクラスのブロックをまとめる
const instanceMethods = byClass => {
    const methods = {};
    Object.values(byClass).forEach(({instance}) => {
        Object.keys(instance).forEach(member => {
            (methods[member] = methods[member] || []).push(instance[member]);
        });
    });
    return methods;
};

// どれかのクラスで使える引数の数をすべて集める
const countsOf = specs => [...new Set(specs.flatMap(spec => argCounts(spec.params)))];

const variableNameOf = receiver => (receiver && receiver.fields && receiver.fields.VARIABLE ?
    receiver.fields.VARIABLE.value : '');

// 貼り付けたクラスの変換を登録する。ほかのコンバーターより先に登録し、対象外なら null を返して任せる
const registerUserClassConverters = converter => {
    const registry = registryOf(converter);
    if (!registry || Object.keys(registry.specs).length === 0) return;
    const byClass = groupByClass(registry);

    Object.keys(byClass).forEach(className => {
        const ctor = byClass[className].ctor;
        if (!ctor) return;
        converter.registerOnSend(`::${className}`, 'new', argCounts(ctor.params), params => {
            const {args, node} = params;
            // `Name.new` は変数に代入するときだけブロックにできる
            const state = stateOf(converter);
            if (!state.assignedCalls) state.assignedCalls = assignedCallsIn(converter._context.rootNode);
            if (!state.assignedCalls.has(node)) {
                throw new RubyToBlocksConverterError(node, converter._translator(messages.userClassNewNeedsVariable, {
                    SOURCE: converter._truncateSource(converter._getSource(node)),
                    CLASS: className
                }));
            }
            const block = converter.createBlock(ctor.opcode, 'statement', node);
            Utils.fixLocationToLineStart(block);
            fillArguments(converter, block, ctor.params, args, node);
            return block;
        });
    });

    converter.registerOnVasgn((scope, variable, rh) => {
        const parsed = rh && typeof rh.opcode === 'string' && registry.specs[rh.opcode];
        if (!parsed || parsed.role !== 'new') return null;
        converter.addTextInput(rh, 'OBJ', variableBlockFor(converter, scope, variable), '');
        stateOf(converter).classOfVariable[variable.name] = parsed.className;
        return rh;
    });

    // クラスメソッド（`Util.square(3)`）
    Object.keys(byClass).forEach(className => {
        Object.keys(byClass[className].static).forEach(member => {
            const spec = byClass[className].static[member];
            converter.registerOnSend(`::${className}`, member, argCounts(spec.params), params => {
                const block = createCall(converter, spec, params.node);
                fillArguments(converter, block, spec.params, params.args, params.node);
                return block;
            });
        });
    });

    // インスタンスメソッド。変数に入っているクラスからブロックを選ぶ
    const methods = instanceMethods(byClass);
    Object.keys(methods).forEach(name => {
        converter.registerOnSend('variable', name, countsOf(methods[name]), params => {
            const varName = variableNameOf(params.receiver);
            const hit = methods[name].find(({className}) => className === stateOf(converter).classOfVariable[varName]);
            return hit ? methodCallBlock(converter, hit, params) : null;
        });
    });

    // `obj.accel[:x]` をキーを選ぶブロックに変換する
    const keyed = {};
    Object.values(registry.specs).filter(spec => spec.role === 'key').forEach(keySpec => {
        const valueSpec = byClass[keySpec.className].instance[keySpec.member];
        if (valueSpec) keyed[valueSpec.opcode] = keySpec;
    });
    if (Object.keys(keyed).length > 0) {
        // 汎用の `[]` より先に登録する
        converter.registerOnSend('block', '[]', 1, params => {
            const {receiver, args} = params;
            const keySpec = converter.isBlock(receiver) && keyed[receiver.opcode];
            if (!keySpec || !converter._isSymbol(args[0])) return null;
            const key = converter._getSymbolValue(args[0]);
            if (!keySpec.keys.includes(key)) {
                throw new Error(converter._translator(messages.userClassHasNoKey, {
                    METHOD: keySpec.member, KEY: key, KEYS: keySpec.keys.join(', ')
                }));
            }
            const block = converter._changeBlock(receiver, keySpec.opcode, 'value');
            converter.addField(block, 'KEY', key);
            return block;
        });
    }
};

// クラスが分からない変数の `x.bark` は、そのメソッドを持つクラスが 1 つだけならブロックにする。最後に登録する
const registerUserClassFallback = converter => {
    const registry = registryOf(converter);
    if (!registry || Object.keys(registry.specs).length === 0) return;
    const methods = instanceMethods(groupByClass(registry));
    Object.keys(methods).filter(name => methods[name].length === 1)
        .forEach(name => {
            converter.registerOnSend('variable', name, countsOf(methods[name]), params => {
                // クラスが分かっている変数は、先に登録したコンバーターが扱う
                if (stateOf(converter).classOfVariable[variableNameOf(params.receiver)]) return null;
                return methodCallBlock(converter, methods[name][0], params);
            });
            // def の引数は変数ではなく引数ブロックとして届く
            converter.registerOnSend('block', name, countsOf(methods[name]), params => {
                const opcode = params.receiver && params.receiver.opcode;
                if (typeof opcode !== 'string' || !opcode.startsWith('argument_reporter')) return null;
                return methodCallBlock(converter, methods[name][0], params);
            });
        });
};

const UserClassConverter = {
    register: registerUserClassConverters
};

const UserClassFallbackConverter = {
    register: registerUserClassFallback
};

export {UserClassFallbackConverter};
export default UserClassConverter;
