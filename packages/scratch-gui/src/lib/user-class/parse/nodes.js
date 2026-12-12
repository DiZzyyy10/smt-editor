// === Smalruby: This file is Smalruby-specific (small helpers for reading prism nodes of a pasted class) ===
import {BeginNode} from '@ruby/prism/src/nodes.js';

/**
 * The text of a symbol (or string) node.
 * @param {object} node - Prism SymbolNode or StringNode.
 * @returns {string} The text without the colon or the quotes.
 */
export const symbolText = node => {
    const u = node.unescaped;
    return u && typeof u.value !== 'undefined' ? u.value : u;
};

/**
 * The statements of a def, class or module body. A body with `rescue` is a BeginNode around the statements.
 * @param {?object} body - The `body` of a prism DefNode, ClassNode or ModuleNode.
 * @returns {object[]} The statements, in order.
 */
export const bodyStatements = body => {
    if (!body) return [];
    const inner = body instanceof BeginNode ? body.statements : body;
    return inner ? inner.body : [];
};

/**
 * @param {object} def - Prism DefNode.
 * @returns {object[]} The statements of its body.
 */
export const statementsOf = def => bodyStatements(def.body);
