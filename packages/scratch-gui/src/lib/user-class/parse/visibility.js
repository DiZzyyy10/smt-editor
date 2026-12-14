// === SmT: private / protected / public を読み取る ===
import {CallNode, DefNode, SymbolNode} from '@ruby/prism/src/nodes.js';
import {symbolText} from './nodes.js';

// protected も private と同じく、ブロックにしない
const MODE_OF_KEYWORD = {private: 'private', protected: 'private', public: 'public'};

/**
 * `private`、`private :a`、`private def x` などの文を読み取る。
 * @param {object} node - クラスの中の文。
 * @returns {?{mode: string, region: boolean, names: string[], defs: object[]}} 読み取った内容（`region` は引数なしの場合に true）。該当しなければ null。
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
