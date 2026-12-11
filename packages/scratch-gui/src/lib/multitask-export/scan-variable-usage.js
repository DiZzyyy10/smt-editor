import RubyGenerator from '../ruby-generator';

const VARIABLE_REFERENCE_OPCODES = [
    'data_setvariableto',
    'data_changevariableby',
    'data_variable'
];

const useTarget = target => {
    RubyGenerator.currentTarget = target;
};

/**
 * トップレベルスクリプトを画面位置（上→下、左→右）順に並べる。
 * @param {Target} target - 対象ターゲット。
 * @returns {string[]} 位置順のトップブロック ID。
 */
export const sortedTopBlockIds = target => {
    useTarget(target);
    const ids = target.blocks.getScripts();
    return [...ids].sort((a, b) => {
        const blockA = target.blocks.getBlock(a);
        const blockB = target.blocks.getBlock(b);
        return (blockA.y - blockB.y) || (blockA.x - blockB.x);
    });
};

// 変数はスプライト自身の他、真にステージ所有（「すべてのスプライト用」変数等）
// の場合もある。RubyGenerator.variableName のフォールバックと一致させる。
const targetHasVariable = (target, variableId) => {
    if (Object.prototype.hasOwnProperty.call(target.variables, variableId)) {
        return true;
    }
    if (target.runtime && !target.isStage) {
        const stage = target.runtime.getTargetForStage();
        if (stage && Object.prototype.hasOwnProperty.call(stage.variables, variableId)) {
            return true;
        }
    }
    return false;
};

/**
 * 1 スクリプトが参照する変数 ID を列挙する。
 * @param {Target} target - 対象ターゲット。
 * @param {string} topBlockId - スクリプトのトップブロック ID。
 * @returns {Set<string>} 参照されている変数 ID。
 */
export const findVariableReferences = (target, topBlockId) => {
    useTarget(target);
    const topBlock = target.blocks.getBlock(topBlockId);
    const descendants = RubyGenerator.getDescendants(topBlock, true);

    const variableIds = new Set();
    descendants.forEach(block => {
        if (!VARIABLE_REFERENCE_OPCODES.includes(block.opcode)) return;
        const variableId = RubyGenerator.getFieldId(block, 'VARIABLE');
        if (variableId && targetHasVariable(target, variableId)) {
            variableIds.add(variableId);
        }
    });
    return variableIds;
};

// トップレベルの無条件チェーン (block.next) のみを辿る。`if` の中の
// 代入は条件付きなので宣言とは見なさない。
export const findDeclaration = (target, topBlockId, variableId) => {
    let nextId = target.blocks.getBlock(topBlockId).next;
    while (nextId) {
        const block = target.blocks.getBlock(nextId);
        if (
            block.opcode === 'data_setvariableto' &&
            RubyGenerator.getFieldId(block, 'VARIABLE') === variableId
        ) {
            return block;
        }
        nextId = block.next;
    }
    return null;
};

/**
 * 2 スクリプト以上から参照されている変数 ID を「昇格対象」として返す。
 * @param {Target} target - 対象ターゲット。
 * @param {string[]} topBlockIds - スクリプトのトップブロック ID 一覧。
 * @returns {Set<string>} 昇格対象の変数 ID。
 */
export const promotedVariableIds = (target, topBlockIds) => {
    const scriptCountByVariable = new Map();
    topBlockIds.forEach(topBlockId => {
        findVariableReferences(target, topBlockId).forEach(variableId => {
            scriptCountByVariable.set(
                variableId,
                (scriptCountByVariable.get(variableId) || 0) + 1
            );
        });
    });

    const promoted = new Set();
    scriptCountByVariable.forEach((count, variableId) => {
        if (count >= 2) promoted.add(variableId);
    });
    return promoted;
};
