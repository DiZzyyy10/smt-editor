// === Smalruby: This file is Smalruby-specific (the "Classes" palette category as plain data) ===
import {messages, translate} from '../messages.js';

const MAX_WARNINGS = 4;
// The flyout cuts a label at its edge and cannot wrap it, so a warning is written as several short lines
const LINE_CHARS = 38;
const WORDS = /[\u2e80-\uffff][、。）」]*|[^\s\u2e80-\uffff]+|\s+/g;
// a Japanese character is a bit wider than two others
const widthOf = text => [...text].reduce((n, ch) => n + (ch >= '\u2e80' ? 2.2 : 1), 0);

/**
 * A palette entry is either `{type: 'label', text}` (a header or a warning) or `{type: 'block', spec}`.
 * @typedef {object} PaletteEntry
 * @property {string} type - `label` or `block`.
 * @property {string} [text] - The text of a label.
 * @property {object} [spec] - The BlockSpec of a block.
 */

/**
 * A warning in the palette. Problems must be visible: a teacher who pastes a class with a typo should see why nothing
 * appeared. The text is cut into lines that fit the flyout; the first starts with the warning sign.
 * @param {string} text - What is wrong.
 * @returns {PaletteEntry[]} One label per line.
 */
export const warningLabels = text => {
    const lines = [];
    let line = '⚠';
    let space = ' ';
    // a Japanese text has no spaces: it may break after any character (but not before 、 or 。)
    text.trim().match(WORDS)
        .forEach(word => {
            if (/^\s/.test(word)) {
                space = ' ';
                return;
            }
            if (line.length > 1 && widthOf(line + space + word) > LINE_CHARS) {
                lines.push(line);
                line = ' ';
                space = ' ';
            }
            line += space + word;
            space = '';
        });
    lines.push(line);
    return lines.map(t => ({type: 'label', text: t}));
};

// The first few warnings, and a line that says how many more there are (the palette is not the place for a long list)
const limitedWarnings = texts => {
    const shown = texts.slice(0, MAX_WARNINGS).flatMap(text => warningLabels(text));
    if (texts.length > MAX_WARNINGS) shown.push(...warningLabels(translate(messages.more, {COUNT: texts.length - MAX_WARNINGS})));
    return shown;
};

/**
 * @param {string} text - Header text.
 * @returns {PaletteEntry} A label.
 */
const headerLabel = text => ({type: 'label', text});

/**
 * The category in the order the palette shows it: syntax errors, then every class (its name, its warnings, its
 * blocks), then the blocks whose parameters changed under them, then the ghost blocks, which are defined but hidden.
 * @param {object} parts - What to show.
 * @param {object[]} parts.errors - Syntax errors `{line, message}` of the pasted text.
 * @param {{cls: object, specs: object[]}[]} parts.classes - Each class interface with its BlockSpecs.
 * @param {string[]} parts.staleWarnings - Warnings about blocks that carry the old parameters of a method.
 * @param {object[]} parts.ghosts - BlockSpecs of the ghost blocks.
 * @returns {PaletteEntry[]} The entries.
 */
export const buildPalette = ({errors, classes, staleWarnings, ghosts}) => {
    const entries = [];
    entries.push(...limitedWarnings(errors.map(e => translate(messages.line, {LINE: e.line, TEXT: e.message}))));
    classes.forEach(({cls, specs}) => {
        entries.push(headerLabel(cls.name));
        entries.push(...limitedWarnings(cls.diagnostics || []));
        specs.forEach(spec => entries.push({type: 'block', spec}));
    });
    entries.push(...limitedWarnings(staleWarnings));
    ghosts.forEach(spec => entries.push({type: 'block', spec}));
    return entries;
};
