// === Smalruby: This file is Smalruby-specific (everything the editor knows about the pasted classes of a project) ===
import {messages, translate} from './messages.js';
import {blockSpecsFor, ghostSpecFor} from './model/block-specs.js';
import {isUserClassOpcode, parseOpcode} from './model/opcode.js';
import {buildPalette} from './model/palette.js';

/**
 * The registry is built from three things that are read from the project, and from nothing else:
 * the class interfaces parsed from the Stage comments, their syntax errors, and the pasted-class blocks the project
 * already contains. It is replaced as a whole on every change (never edited), and it is plain data.
 * @typedef {object} Registry
 * @property {object[]} classes - Class interfaces (inheritance resolved).
 * @property {object[]} errors - Syntax errors `{line, message}`.
 * @property {{[opcode: string]: object}} specs - Every defined block, by full opcode.
 * @property {{[opcode: string]: object}} ghosts - Blocks the project uses that the
 *     class text no longer defines, by full opcode.
 * @property {object[]} stale - Defined blocks whose stored inputs differ from the method's parameters:
 *     `{opcode, blocks, lost, blank}` (parameter names the old blocks have and the method lost, and the other way).
 * @property {object[]} palette - Entries for the userclass extension, see palette.js.
 * @property {string} signature - Changes exactly when the palette changes.
 */

/**
 * A block of the project, reduced to what the registry needs.
 * @typedef {object} UsedBlock
 * @property {string} opcode - Opcode of the block.
 * @property {string[]} inputs - Names of the inputs the stored block has.
 */

const inputsOf = used => used.inputs.filter(n => n.startsWith('P_')).map(n => n.slice(2));

const staleWarning = ({opcode, blocks}) => {
    const parsed = parseOpcode(opcode);
    const name = parsed.role === 'new' ? 'new' : parsed.member;
    return translate(messages.oldParameters, {NAME: `${parsed.className}.${name}`, COUNT: blocks});
};

/**
 * @param {{[opcode: string]: object}} specs - Defined blocks.
 * @param {UsedBlock[]} usedBlocks - The pasted-class blocks of the project.
 * @returns {{ghosts: object[], stale: object[]}} Ghost specs, and the stale report.
 */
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
 * Build the registry.
 * @param {object} parts - What was read from the project.
 * @param {object[]} parts.classes - Class interfaces, inheritance resolved.
 * @param {object[]} parts.errors - Syntax errors.
 * @param {UsedBlock[]} parts.usedBlocks - The pasted-class blocks of the project (every target).
 * @returns {Registry} The registry.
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
