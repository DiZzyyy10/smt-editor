import RubyGenerator from '../ruby-generator';
import {
    sortedTopBlockIds,
    findVariableReferences,
    findDeclaration,
    promotedVariableIds
} from './scan-variable-usage';

const declarationLineText = declarationBlock => RubyGenerator.data_setvariableto(declarationBlock);

/**
 * スプライトのスクリプトを Task ファイルに分割する。2 スクリプト以上で共有
 * される変数は `$` 変数に昇格し、一致する宣言は init.rb にまとめる。
 * @param {Target} spriteTarget - 対象スプライト。
 * @param {Target} stageTarget - ステージターゲット（init.rb 生成用）。
 * @param {object} options - RubyGenerator に渡すオプション。
 * @returns {{files: object, conflicts: Array}} 生成ファイルと宣言競合の一覧。
 */
export const buildMultitaskFiles = (spriteTarget, stageTarget, options) => {
    RubyGenerator.initTargets(options);

    const topBlockIds = sortedTopBlockIds(spriteTarget);
    const promoted = promotedVariableIds(spriteTarget, topBlockIds);
    RubyGenerator.promotedVariableIds = promoted;

    const stageCode = RubyGenerator.targetToCode_(stageTarget, options);

    RubyGenerator.currentTarget = spriteTarget;
    // options を必ず渡す -- init() は options.version が無いと this.version
    // を '1' にデフォルトしてしまい、上のステージパスで使った version を
    // 以降の全スクリプトで黙って上書きしてしまう。
    RubyGenerator.init(options);

    const scripts = topBlockIds.map(topBlockId => {
        const topBlock = spriteTarget.blocks.getBlock(topBlockId);
        // 各スクリプトはボードの execute コマンドで起動する独立の
        // mruby/c Task になる。物理的な旗は無いので when_flag_clicked
        // ラッパーは不要 -- 中身だけ生成し、ボード側に定義させない。
        const bodyBlock =
            topBlock.opcode === 'event_whenflagclicked'
                ? spriteTarget.blocks.getBlock(topBlock.next)
                : topBlock;
        const code = RubyGenerator.blockToCode(bodyBlock);

        const declarations = [];
        findVariableReferences(spriteTarget, topBlockId).forEach(variableId => {
            if (!promoted.has(variableId)) return;
            const declarationBlock = findDeclaration(spriteTarget, topBlockId, variableId);
            if (!declarationBlock) return;

            declarations.push({
                variableId,
                lineText: declarationLineText(declarationBlock)
            });
        });

        return { code, declarations };
    });

    // Group every script's declaration of the same variable together.
    const byVariable = new Map();
    scripts.forEach(({ declarations }, scriptIndex) => {
        declarations.forEach(({ variableId, lineText }) => {
            if (!byVariable.has(variableId)) {
                byVariable.set(variableId, []);
            }
            byVariable.get(variableId).push({ scriptIndex, lineText });
        });
    });

    const initLines = [];
    const conflicts = [];
    byVariable.forEach((entries, variableId) => {
        if (entries.length < 2) return; // only one script declares it -- leave it there
        const distinctLines = new Set(entries.map(entry => entry.lineText));
        if (distinctLines.size === 1) {
            initLines.push(entries[0].lineText);
            entries.forEach(({ scriptIndex, lineText }) => {
                scripts[scriptIndex].code = scripts[scriptIndex].code.replace(lineText, '');
            });
        } else {
            conflicts.push({
                variableId,
                variableName: RubyGenerator.variableName(variableId),
                entries: entries.map(({ scriptIndex, lineText }) => ({ scriptIndex, lineText }))
            });
        }
    });

    const defs = Object.values(RubyGenerator.definitions_ || {}).join('\n');
    const requires = Object.values(RubyGenerator.requires_ || {}).join('\n');
    const prepares = Object.values(RubyGenerator.prepares_ || {}).join('\n');

    const files = {};
    const initContent = [stageCode, defs, requires, prepares, initLines.join('')]
        .filter(part => part && part.length > 0)
        .join('\n\n');
    // 空の init.rb はよくあるケース (共有物なし) だが、コンパイルサーバーは
    // 空ファイルを "no source code found" で拒否するため丸ごと省略する。
    if (initContent.length > 0) {
        files['init.rb'] = initContent;
    }

    scripts.forEach(({ code }, index) => {
        const fileName = `task_${String(index + 1).padStart(2, '0')}.rb`;
        files[fileName] = code;
    });

    return { files, conflicts };
};
