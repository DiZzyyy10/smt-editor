// === SmT: コメント行を集める ===

// Prism のコメントの種類。0 は `#` のコメント
const INLINE_COMMENT = 0;

/**
 * コメントだけの行を集める。
 * @param {object} res - Prism の解析結果。
 * @param {string} source - Ruby のソース。
 * @param {{lineOf: Function}} src - makeSource の結果。
 * @returns {Map<number, string>} 行番号 -> コメントの文字列。
 */
export const readCommentLines = (res, source, src) => {
    const lines = source.split('\n');
    const commentLines = new Map();
    res.comments.filter(c => c.type === INLINE_COMMENT).forEach(c => {
        const line = src.lineOf(c.location.startOffset);
        if (lines[line - 1].trim().startsWith('#')) commentLines.set(line, lines[line - 1].trim());
    });
    return commentLines;
};
