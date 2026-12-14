// === SmT: 返すハッシュのキーを探す ===
import {AssocNode, HashNode, InstanceVariableReadNode, InstanceVariableWriteNode, SymbolNode} from '@ruby/prism/src/nodes.js';
import {statementsOf, symbolText} from './nodes.js';

/** `obj.accel[:x]` と書けるキーの名前。 */
export const KEY_NAME = /^[A-Za-z_]\w*$/;

/**
 * initialize の `@name = { x: 0.0 }` からキーを集める。
 * @param {object} def - initialize の DefNode。
 * @returns {object} インスタンス変数名 -> キーの一覧。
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
 * インスタンス変数を返すだけのメソッドなら、その変数名を返す。
 * @param {object} def - Prism の DefNode。
 * @returns {?string} `@accel` など。なければ null。
 */
export const loneIvarOf = def => {
    const st = statementsOf(def);
    return st.length === 1 && st[0] instanceof InstanceVariableReadNode ? st[0].name : null;
};
