// === SmT: Prism の位置を文字列と行番号に変換する ===

/**
 * Prism の位置はバイト単位なので、日本語を含んでもずれないように変換する。
 * @param {string} source - Ruby のソース。
 * @returns {{slice: Function, lineOf: Function}} 文字列を取り出す関数と、行番号を返す関数。
 */
export const makeSource = source => {
    const bytes = new TextEncoder().encode(source);
    const decoder = new TextDecoder();
    return {
        slice: loc => decoder.decode(bytes.subarray(loc.startOffset, loc.startOffset + loc.length)),
        lineOf: offset => decoder.decode(bytes.subarray(0, offset)).split('\n').length
    };
};
