// === Smalruby: This file is Smalruby-specific (finds what a pasted class uses that gets no block, or has no board) ===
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

/**
 * What the parser cannot turn into blocks, and what mruby/c on the board does not have, said once and plainly. The text
 * of a class always goes to the board unchanged, so a warning here means "no block for this", or "the board will refuse
 * this". What the board lacks was read from the vendored mruby/c 3.4.0 source (src/vm.c, src/c_object.c): class
 * variables and `class << self` are not implemented, and there is no Struct, Comparable, Enumerable, define_method,
 * alias_method, module_function or private_class_method.
 */

// constants that are not defined on the board
const MISSING_CONSTANTS = ['Struct', 'Comparable', 'Enumerable'];

// calls in a class body that do not exist on the board
const MISSING_CALLS = ['define_method', 'alias_method', 'module_function', 'private_class_method'];

const CLASS_VARIABLE_WRITES = [
    ClassVariableWriteNode, ClassVariableOperatorWriteNode, ClassVariableOrWriteNode, ClassVariableAndWriteNode
];

const isConstant = node => node instanceof ConstantReadNode || node instanceof ConstantPathNode;

/**
 * The superclass of a class, when it is not a plain class name (`class Pt < Struct.new(:x, :y)`).
 * @param {object} superclass - Prism node.
 * @param {Function} slice - Source text of a location.
 * @returns {string} What to tell the author.
 */
export const describeSuperclass = (superclass, slice) => {
    const text = slice(superclass.location);
    if (superclass instanceof CallNode && superclass.receiver && slice(superclass.receiver.location) === 'Struct') {
        return translate(messages.structMembers, {NAME: text.split('(')[0]});
    }
    return translate(messages.superclassNotAName, {NAME: text});
};

/**
 * A statement directly in a class body that gets no block, or that the board does not have.
 * @param {object} node - Prism node of the statement.
 * @param {string} className - Name of the class.
 * @param {Function} slice - Source text of a location.
 * @returns {?string} What to tell the author, or null.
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
 * A statement outside any class that makes something class-like the parser does not read.
 * @param {object} node - Prism node of the statement.
 * @param {Function} slice - Source text of a location.
 * @returns {?string} What to tell the author, or null.
 */
export const describeTopLevelStatement = (node, slice) => {
    if (node instanceof ConstantWriteNode && node.value instanceof CallNode && node.value.receiver &&
        slice(node.value.receiver.location) === 'Struct') {
        return translate(messages.structConstant, {NAME: node.name});
    }
    return null;
};
