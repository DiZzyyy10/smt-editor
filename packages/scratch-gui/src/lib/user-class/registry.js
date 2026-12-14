// === SmT: 貼り付けたクラスの情報をまとめるレジストリ ===
import {messages, translate} from './messages.js';
import {blockSpecsFor, ghostSpecFor} from './model/block-specs.js';
import {isUserClassOpcode, parseOpcode} from './model/opcode.js';
import {buildPalette} from './model/palette.js';

/**
 * 貼り付けたクラスとそのブロックの情報。変更のたびに作り直す。
 * @typedef {object} Registry
 * @property {object[]} classes - クラスの情報（継承は解決済み）。
 * @property {object[]} errors - 構文エラー `{line, message}`。
 * @property {{[opcode: string]: object}} specs - 定義済みのブロック。
 * @property {{[opcode: string]: object}} ghosts - 使われているが、定義がなくなったブロック。
 * @property {object[]} stale - 引数が古いままのブロック `{opcode, blocks, lost, blank}`。
 * @property {object[]} palette - パレットの項目（palette.js）。
 * @property {string} signature - パレットの変化を調べるための文字列。
 */

/**
 * プロジェクトで使われているブロック。
 * @typedef {object} UsedBlock
 * @property {string} opcode - ブロックの opcode。
 * @property {string[]} inputs - ブロックが持つ入力名。
 */

const inputsOf = used => used.inputs.filter(n => n.startsWith('P_')).map(n => n.slice(2));

const staleWarning = ({opcode, blocks}) => {
    const parsed = parseOpcode(opcode);
    const name = parsed.role === 'new' ? 'new' : parsed.member;
    return translate(messages.oldParameters, {NAME: `${parsed.className}.${name}`, COUNT: blocks});
};

// 使われているブロックと定義を比べ、定義がないもの（ghosts）と引数が古いもの（stale）を探す
const compareWithProject = (specs, usedBlocks) => {
    const ghostInputs = new Map();
    const staleByOpcode = new Map();
    usedBlocks.forEach(used => {
        if (!isUserClassOpcode(used.opcode)) return;
        const spec = specs[used.opcode];
        if (!spec) {
            const names = ghostInputs.get(used.opcode) || [];
            used.inputs.forEach(n => {
                if (!names.includes(n)) names.push(n);
            });
            ghostInputs.set(used.opcode, names);
            return;
        }
        const stored = inputsOf(used);
        const defined = spec.params.map(p => p.name);
        const lost = stored.filter(n => !defined.includes(n));
        const blank = defined.filter(n => !stored.includes(n));
        if (lost.length === 0 && blank.length === 0) return;
        const entry = staleByOpcode.get(used.opcode) || {opcode: used.opcode, blocks: 0, lost: [], blank: []};
        entry.blocks++;
        lost.forEach(n => entry.lost.includes(n) || entry.lost.push(n));
        blank.forEach(n => entry.blank.includes(n) || entry.blank.push(n));
        staleByOpcode.set(used.opcode, entry);
    });
    const ghosts = [...ghostInputs.entries()].sort(([a], [b]) => a.localeCompare(b))
        .map(([opcode, names]) => ghostSpecFor(opcode, names))
        .filter(Boolean);
    const stale = [...staleByOpcode.values()].sort((a, b) => a.opcode.localeCompare(b.opcode));
    return {ghosts, stale};
};

/**
 * レジストリを作る。
 * @param {object} parts - プロジェクトから読み取った情報。
 * @param {object[]} parts.classes - クラスの情報（継承は解決済み）。
 * @param {object[]} parts.errors - 構文エラー。
 * @param {UsedBlock[]} parts.usedBlocks - 使われているブロック。
 * @returns {Registry} レジストリ。
 */
export const buildRegistry = ({classes, errors, usedBlocks}) => {
    const specs = {};
    const perClass = classes.map(cls => {
        const classSpecs = blockSpecsFor(cls);
        classSpecs.forEach(spec => {
            specs[spec.opcode] = spec;
        });
        return {cls, specs: classSpecs};
    });
    const {ghosts, stale} = compareWithProject(specs, usedBlocks);
    const palette = buildPalette({
        errors, classes: perClass, staleWarnings: stale.map(staleWarning), ghosts
    });
    const ghostsByOpcode = {};
    ghosts.forEach(spec => {
        ghostsByOpcode[spec.opcode] = spec;
    });
    return {classes, errors, specs, ghosts: ghostsByOpcode, stale, palette, signature: JSON.stringify(palette)};
};
