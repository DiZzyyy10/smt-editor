// === Smalruby: This file is Smalruby-specific (reads the parameters of a def) ===
import {RequiredKeywordParameterNode} from '@ruby/prism/src/nodes.js';

/**
 * The parameters of a def, in the order they are written.
 * @param {object} def - Prism DefNode.
 * @param {{slice: Function}} src - Source helpers, to read a default as text.
 * @returns {{name: string, kind: string, default: ?string}[]} `kind` is req, opt, rest, key, keyreq, keyrest or block;
 *     `default` is the text of the default value of an opt or key parameter.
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
 * Splat, double splat and block parameters have no slot in a block.
 * @param {{kind: string}[]} params - Parameters from paramsOf.
 * @returns {boolean} true when one of them has no slot.
 */
export const hasUnslottedParams = params => params.some(p => ['rest', 'keyrest', 'block'].includes(p.kind));
