// === Smalruby: This file is Smalruby-specific (finds the comment lines of the pasted text) ===

// Prism JS comment type: 0 inline (#). The =begin/=end form is 1, which this module does not need.
const INLINE_COMMENT = 0;

/**
 * The lines of the source that hold only a comment, by line number. A comment after code on the same line is not one.
 * @param {object} res - Prism parse result.
 * @param {string} source - Ruby source.
 * @param {{lineOf: Function}} src - Source helpers.
 * @returns {Map<number, string>} Line number -> the trimmed text of the line.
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
