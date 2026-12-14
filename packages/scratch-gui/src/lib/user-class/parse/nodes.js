// === SmT: Prism のノードを読む補助関数 ===
import {BeginNode} from '@ruby/prism/src/nodes.js';

/**
 * シンボルや文字列の中身を返す。
 * @param {object} node - SymbolNode または StringNode。
 * @returns {string} コロンや引用符を除いた文字列。
 */
export const symbolText = node => {
    const u = node.unescaped;
    return u && typeof u.value !== 'undefined' ? u.value : u;
};

/**
 * def、class、module の中の文を返す（`rescue` がある場合も含む）。
 * @param {?object} body - ノードの `body`。
 * @returns {object[]} 文の一覧。
 */
export const bodyStatements = body => {
    if (!body) return [];
    const inner = body instanceof BeginNode ? body.statements : body;
    return inner ? inner.body : [];
};

/**
 * def の中の文を返す。
 * @param {object} def - Prism の DefNode。
 * @returns {object[]} 文の一覧。
 */
export const statementsOf = def => bodyStatements(def.body);
