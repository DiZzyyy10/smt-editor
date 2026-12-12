// === Smalruby: This file is Smalruby-specific (finds the keys of a hash a pasted class returns) ===
import {AssocNode, HashNode, InstanceVariableReadNode, InstanceVariableWriteNode, SymbolNode} from '@ruby/prism/src/nodes.js';
import {statementsOf, symbolText} from './nodes.js';

/** A symbol key that can be written as `obj.accel[:x]`. */
export const KEY_NAME = /^[A-Za-z_]\w*$/;

/**
 * The symbol keys of `@name = { x: 0.0, y: 0.0 }` statements in an initialize body: the only place the keys of a
 * returned hash are visible without running the class. A hash with any other kind of key or entry is skipped.
 * @param {object} def - Prism DefNode of initialize.
 * @returns {object} instance variable name (`@accel`) -> key names.
 */
export const hashKeysInInitialize = def => {
    const found = {};
    statementsOf(def).forEach(st => {
        if (!(st instanceof InstanceVariableWriteNode) || !(st.value instanceof HashNode)) return;
        const elements = st.value.elements;
        if (elements.length === 0 || !elements.every(e => e instanceof AssocNode && e.key instanceof SymbolNode)) return;
        const keys = [...new Set(elements.map(e => symbolText(e.key)))];
        if (keys.every(k => KEY_NAME.test(k))) found[st.name] = keys;
    });
    return found;
};

/**
 * The instance variable a getter written as a def returns and does nothing else with, to find the keys of its hash.
 * @param {object} def - Prism DefNode.
 * @returns {?string} `@accel`, or null.
 */
export const loneIvarOf = def => {
    const st = statementsOf(def);
    return st.length === 1 && st[0] instanceof InstanceVariableReadNode ? st[0].name : null;
};
