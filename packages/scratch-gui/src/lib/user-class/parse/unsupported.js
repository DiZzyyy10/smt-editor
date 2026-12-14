// === SmT: ブロックにできない書き方を見つける ===
import {
    AliasMethodNode,
    CallNode,
    ClassNode,
    ClassVariableAndWriteNode,
    ClassVariableOperatorWriteNode,
    ClassVariableOrWriteNode,
    ClassVariableWriteNode,
    ConstantPathNode,
    ConstantReadNode,
    ConstantWriteNode,
    SingletonClassNode
} from '@ruby/prism/src/nodes.js';
import {messages, translate} from '../messages.js';

// mruby/c にないものは mruby/c 3.4.0 のソースで確認した

// mruby/c にない定数
const MISSING_CONSTANTS = ['Struct', 'Comparable', 'Enumerable'];

// mruby/c にないメソッド
const MISSING_CALLS = ['define_method', 'alias_method', 'module_function', 'private_class_method'];

const CLASS_VARIABLE_WRITES = [
    ClassVariableWriteNode, ClassVariableOperatorWriteNode, ClassVariableOrWriteNode, ClassVariableAndWriteNode
];

const isConstant = node => node instanceof ConstantReadNode || node instanceof ConstantPathNode;

/**
 * クラス名ではない親クラス（`Struct.new(:x)` など）の警告文を返す。
 * @param {object} superclass - Prism のノード。
 * @param {Function} slice - ソースの文字列を取り出す関数。
 * @returns {string} 警告文。
 */
export const describeSuperclass = (superclass, slice) => {
    const text = slice(superclass.location);
    if (superclass instanceof CallNode && superclass.receiver && slice(superclass.receiver.location) === 'Struct') {
        return translate(messages.structMembers, {NAME: text.split('(')[0]});
    }
    return translate(messages.superclassNotAName, {NAME: text});
};

/**
 * クラスの中の、ブロックにできない文の警告文を返す。
 * @param {object} node - Prism のノード。
 * @param {string} className - クラス名。
 * @param {Function} slice - ソースの文字列を取り出す関数。
 * @returns {?string} 警告文。問題なければ null。
 */
export const describeClassStatement = (node, className, slice) => {
    if (node instanceof SingletonClassNode) return translate(messages.singletonClass);
    if (node instanceof AliasMethodNode) return translate(messages.alias, {NAME: slice(node.newName.location)});
    if (CLASS_VARIABLE_WRITES.some(type => node instanceof type)) return translate(messages.classVariable, {NAME: node.name});
    if (node instanceof ClassNode) {
        return translate(messages.innerClass, {NAME: slice(node.constantPath.location), CLASS: className});
    }
    if (node instanceof CallNode && !node.receiver) {
        if (MISSING_CALLS.includes(node.name)) return translate(messages.notOnBoard, {NAME: node.name});
        if (node.name === 'include' || node.name === 'extend') {
            const modules = (node.arguments_ ? node.arguments_.arguments_ : []).filter(isConstant).map(a => slice(a.location));
            const missing = modules.filter(m => MISSING_CONSTANTS.includes(m));
            if (missing.length > 0) return translate(messages.notOnBoard, {NAME: `${node.name} ${missing[0]}`});
            return translate(messages.moduleMethods, {NAME: `${node.name} ${modules.join(', ')}`});
        }
    }
    return null;
};

/**
 * クラスの外の `Point = Struct.new(...)` の警告文を返す。
 * @param {object} node - Prism のノード。
 * @param {Function} slice - ソースの文字列を取り出す関数。
 * @returns {?string} 警告文。問題なければ null。
 */
export const describeTopLevelStatement = (node, slice) => {
    if (node instanceof ConstantWriteNode && node.value instanceof CallNode && node.value.receiver &&
        slice(node.value.receiver.location) === 'Struct') {
        return translate(messages.structConstant, {NAME: node.name});
    }
    return null;
};
