// === Smalruby: This file is Smalruby-specific (maps prism locations to text and lines) ===

/**
 * Prism reports UTF-8 byte offsets and the pasted classes carry Japanese comments, so offsets must not be used
 * to index the JS string directly.
 * @param {string} source - Ruby source.
 * @returns {{slice: Function, lineOf: Function}} Helpers mapping Prism locations to text and 1-based lines.
 */
export const makeSource = source => {
    const bytes = new TextEncoder().encode(source);
    const decoder = new TextDecoder();
    return {
        slice: loc => decoder.decode(bytes.subarray(loc.startOffset, loc.startOffset + loc.length)),
        lineOf: offset => decoder.decode(bytes.subarray(0, offset)).split('\n').length
    };
};
