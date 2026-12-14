// === SmT: 「クラス」カテゴリの表示内容を作る ===
import {messages, translate} from '../messages.js';

const MAX_WARNINGS = 4;
// パレットは長い文字列を折り返せないので、警告を短い行に分ける
const LINE_CHARS = 38;
const WORDS = /[\u2e80-\uffff][、。）」]*|[^\s\u2e80-\uffff]+|\s+/g;
// 日本語は英数字の約 2 倍の幅で数える
const widthOf = text => [...text].reduce((n, ch) => n + (ch >= '\u2e80' ? 2.2 : 1), 0);

/**
 * パレットの項目（見出しやブロック）。
 * @typedef {object} PaletteEntry
 * @property {string} type - `label` または `block`。
 * @property {string} [text] - 見出しの文字列。
 * @property {object} [spec] - ブロックの定義。
 */

/**
 * 警告文をパレットの幅に合わせて分ける。
 * @param {string} text - 警告文。
 * @returns {PaletteEntry[]} 1 行ごとの見出し。
 */
export const warningLabels = text => {
    const lines = [];
    let line = '⚠';
    let space = ' ';
    // 日本語は空白がないので文字ごとに改行できる（、。の前は除く）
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

// 警告は最初の数件だけ表示し、残りは件数を示す
const limitedWarnings = texts => {
    const shown = texts.slice(0, MAX_WARNINGS).flatMap(text => warningLabels(text));
    if (texts.length > MAX_WARNINGS) shown.push(...warningLabels(translate(messages.more, {COUNT: texts.length - MAX_WARNINGS})));
    return shown;
};

// 見出しの項目を作る
const headerLabel = text => ({type: 'label', text});

/**
 * パレットの項目を、エラー、クラスごとのブロック、警告の順に並べる。
 * @param {object} parts - 表示する内容。
 * @param {object[]} parts.errors - 構文エラー `{line, message}`。
 * @param {{cls: object, specs: object[]}[]} parts.classes - クラスとブロックの定義。
 * @param {string[]} parts.staleWarnings - 引数が古いブロックの警告。
 * @param {object[]} parts.ghosts - 定義がなくなったブロック。
 * @returns {PaletteEntry[]} パレットの項目。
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
