// === Smalruby: This file is Smalruby-specific (reads the pasted-class blocks a project already contains) ===
import {isUserClassOpcode, parseOpcode} from './model/opcode.js';

/**
 * Everything here reads the blocks of the VM's targets as they are stored (target.blocks._blocks), across all targets:
 * an object made in the Stage is used by the sprites, so what one target knows is not enough.
 */

const storedBlocks = target => Object.values((target && target.blocks && target.blocks._blocks) || {});

const isNewBlock = block => {
    const parsed = block && parseOpcode(block.opcode);
    return Boolean(parsed) && parsed.role === 'new';
};

/**
 * The pasted-class blocks of the project, reduced to what the registry compares with the class text.
 * @param {object[]} targets - The VM's targets.
 * @returns {{opcode: string, inputs: string[]}[]} One entry per block.
 */
export const usedBlocks = targets => {
    const out = [];
    targets.forEach(target => storedBlocks(target).forEach(block => {
        if (!block || block.shadow || !isUserClassOpcode(block.opcode)) return;
        out.push({opcode: block.opcode, inputs: Object.keys(block.inputs || {})});
    }));
    return out;
};

const childOf = (target, block, inputName) => {
    const input = block.inputs && block.inputs[inputName];
    return input ? target.blocks._blocks[input.block || input.shadow] : null;
};

/**
 * Which class a Scratch variable holds, learned from `[obj] = Name.new` blocks whose object is a variable block (what
 * the Ruby converter builds for `x = Name.new`). The converter learns the same thing from the text it is converting;
 * this gives it the objects made elsewhere: a global created in the Stage and used in a sprite.
 * Only variables the target can see: its own, and the global ones.
 * @param {object[]} targets - The VM's targets.
 * @param {?object} currentTarget - The target being converted.
 * @returns {{[name: string]: string}} Scratch variable name -> class name.
 */
export const variableClasses = (targets, currentTarget) => {
    const stage = targets.find(t => t.isStage);
    const isGlobal = id => Boolean(stage && stage.variables && stage.variables[id]);
    const classes = {};
    targets.forEach(target => storedBlocks(target).forEach(block => {
        if (!isNewBlock(block)) return;
        const child = childOf(target, block, 'OBJ');
        const field = child && child.opcode === 'data_variable' && child.fields && child.fields.VARIABLE;
        if (!field) return;
        if (target !== currentTarget && !isGlobal(field.id)) return;
        classes[field.value] = parseOpcode(block.opcode).className;
    }));
    return classes;
};
