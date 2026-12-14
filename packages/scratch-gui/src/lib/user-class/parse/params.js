// === SmT: def の引数を読み取る ===
import {RequiredKeywordParameterNode} from '@ruby/prism/src/nodes.js';

/**
 * def の引数を書かれた順に返す。
 * @param {object} def - Prism の DefNode。
 * @param {{slice: Function}} src - makeSource の結果。
 * @returns {{name: string, kind: string, default: ?string}[]} `kind` は req、opt、rest、key、keyreq、keyrest、block のいずれか。
 */
export const paramsOf = (def, src) => {
    const p = def.parameters;
    if (!p) return [];
    const out = [];
    p.requireds.forEach(x => out.push({name: x.name || '?', kind: 'req', default: null}));
    p.optionals.forEach(x => out.push({name: x.name, kind: 'opt', default: src.slice(x.value.location)}));
    if (p.rest) out.push({name: p.rest.name || '*', kind: 'rest', default: null});
    p.posts.forEach(x => out.push({name: x.name || '?', kind: 'req', default: null}));
    p.keywords.forEach(x => {
        if (x instanceof RequiredKeywordParameterNode) {
            out.push({name: x.name, kind: 'keyreq', default: null});
        } else {
            out.push({name: x.name, kind: 'key', default: src.slice(x.value.location)});
        }
    });
    if (p.keywordRest) out.push({name: p.keywordRest.name || '**', kind: 'keyrest', default: null});
    if (p.block) out.push({name: p.block.name || '&', kind: 'block', default: null});
    return out;
};

/**
 * 入力欄を作れない引数（`*args`、`**opts`、`&block`）があるかを判定する。
 * @param {{kind: string}[]} params - paramsOf の結果。
 * @returns {boolean} あれば true。
 */
export const hasUnslottedParams = params => params.some(p => ['rest', 'keyrest', 'block'].includes(p.kind));
