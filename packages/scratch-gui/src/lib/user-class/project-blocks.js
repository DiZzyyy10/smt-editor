// === SmT: プロジェクト内のクラスのブロックを調べる ===
import {isUserClassOpcode, parseOpcode} from './model/opcode.js';

const storedBlocks = target => Object.values((target && target.blocks && target.blocks._blocks) || {});

const isNewBlock = block => {
    const parsed = block && parseOpcode(block.opcode);
    return Boolean(parsed) && parsed.role === 'new';
};

/**
 * プロジェクトで使われているクラスのブロックを集める。
 * @param {object[]} targets - VM の全ターゲット。
 * @returns {{opcode: string, inputs: string[]}[]} ブロックごとの opcode と入力名。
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
 * `[obj] = Name.new` のブロックから、各変数に入っているクラスを調べる。
 * @param {object[]} targets - VM の全ターゲット。
 * @param {?object} currentTarget - 変換中のターゲット。
 * @returns {{[name: string]: string}} 変数名 -> クラス名。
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
