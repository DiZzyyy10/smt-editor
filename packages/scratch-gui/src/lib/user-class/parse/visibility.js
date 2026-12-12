// === Smalruby: This file is Smalruby-specific (reads `private` / `protected` / `public` in a pasted class) ===
import {CallNode, DefNode, SymbolNode} from '@ruby/prism/src/nodes.js';
import {symbolText} from './nodes.js';

// `protected` is not told apart from `private`: neither gets a block
const MODE_OF_KEYWORD = {private: 'private', protected: 'private', public: 'public'};

/**
 * Recognise a visibility statement in a class body: the bare keyword (`private`, every def after it until `public`),
 * the keyword with names (`private :a, :b`, the methods already defined) or with a def (`private def x ... end`).
 * @param {object} node - A statement of the class body.
 * @returns {?{mode: string, region: boolean, names: string[], defs: object[]}} `mode` is `private` or `public`;
 *     `region` is true for the bare keyword; `names` are the symbols given; `defs` are the defs given. Null when the
 *     statement is not a visibility statement.
 */
export const visibilityCall = node => {
    if (!(node instanceof CallNode) || node.receiver || !(node.name in MODE_OF_KEYWORD)) return null;
    const mode = MODE_OF_KEYWORD[node.name];
    const args = node.arguments_ ? node.arguments_.arguments_ : [];
    if (args.length === 0) return {mode, region: true, names: [], defs: []};
    return {
        mode,
        region: false,
        names: args.filter(a => a instanceof SymbolNode).map(symbolText),
        defs: args.filter(a => a instanceof DefNode)
    };
};
