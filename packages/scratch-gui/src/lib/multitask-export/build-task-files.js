import RubyGenerator from '../ruby-generator';
import {
    sortedTopBlockIds,
    findVariableReferences,
    findDeclaration,
    promotedVariableIds,
} from './scan-variable-usage';
import { parsePrepareIdentifiers, renameIdentifiersToGlobal } from './prepare-declaration-text';
import { findUnifiedapiResourceKeys } from './scan-unifiedapi-usage';

const declarationLineText = (declarationBlock) =>
    RubyGenerator.data_setvariableto(declarationBlock);

/**
 * スプライトのスクリプトを独立した Task ファイルに分割する。
 * @param {Target} spriteTarget - 対象スプライト。
 * @param {Target} stageTarget - ステージターゲット（init.rb 生成用）。
 * @param {object} options - RubyGenerator に渡すオプション。
 * @returns {{files: object, conflicts: Array}} 生成ファイルと宣言競合の一覧。
 */
export const buildMultitaskFiles = (spriteTarget, stageTarget, options) => {
    RubyGenerator.initTargets(options);
    // unifiedapi_* の _init に「多タスク分割中」を伝えるフラグ（単一ファイル表示では常に false）。
    RubyGenerator.isMultitaskExport = true;

    const topBlockIds = sortedTopBlockIds(spriteTarget);
    const promoted = promotedVariableIds(spriteTarget, topBlockIds);
    RubyGenerator.promotedVariableIds = promoted;

    const stageCode = RubyGenerator.targetToCode_(stageTarget, options);
    // ステージにハードウェアブロックは置かれない前提のため、$ 昇格せず無条件で init.rb に含める。
    const stagePrepareTexts = Object.values(RubyGenerator.prepares_ || {});

    RubyGenerator.currentTarget = spriteTarget;
    RubyGenerator.init(options);

    // prepares_ はキー→宣言テキストの共有オブジェクトなので、スクリプトごとにリセットして使用箇所を記録する。
    const prepareTextByKey = {};
    const touchersByKey = new Map(); // 挿入順を保持 (i2c -> i2c_lcd のような依存順を壊さない)
    // def の中で触られたキー。def にはローカル変数を置けるトップレベルが無いので、使用者が 1 つでも共有（$）にする。
    const forcedSharedKeys = new Set();
    const addToucher = (key, scriptIndex, isDefinition) => {
        if (!touchersByKey.has(key)) {
            touchersByKey.set(key, new Set());
        }
        touchersByKey.get(key).add(scriptIndex);
        if (isDefinition) {
            forcedSharedKeys.add(key);
        }
    };

    const scripts = topBlockIds.map((topBlockId, scriptIndex) => {
        const topBlock = spriteTarget.blocks.getBlock(topBlockId);
        // 各スクリプトは独立した mruby/c Task になるため、when_flag_clicked のラッパーは不要（中身だけ生成）。
        const isHatScript = topBlock.opcode === 'event_whenflagclicked';
        // カスタムブロック（define）は Task ではなく、全 Task から呼べるトップレベルの def として init.rb に置く。
        const isDefinition = topBlock.opcode === 'procedures_definition';
        const bodyBlock = isHatScript ? spriteTarget.blocks.getBlock(topBlock.next) : topBlock;

        // 新しいファイルごとに prepares_ をリセット
        RubyGenerator.prepares_ = {};
        const code = RubyGenerator.blockToCode(bodyBlock);
        Object.keys(RubyGenerator.prepares_).forEach((key) => {
            prepareTextByKey[key] = RubyGenerator.prepares_[key];
            addToucher(key, scriptIndex, isDefinition);
        });

        // unifiedapi_* は宣言と使用が分離しており prepares_ に現れないため、別スキャンで touchersByKey に合流させる。
        findUnifiedapiResourceKeys(spriteTarget, topBlockId).forEach((key) => {
            addToucher(key, scriptIndex, isDefinition);
        });

        // def の本体は先頭の set を init.rb へ巻き上げる対象にしない（def は呼ばれるたびに走る手続きで、
        // 本体の set を消すと中身が空になる）。
        const declarations = [];
        if (!isDefinition) {
            findVariableReferences(spriteTarget, topBlockId).forEach((variableId) => {
                if (!promoted.has(variableId)) return;
                const declarationBlock = findDeclaration(spriteTarget, topBlockId, variableId);
                if (!declarationBlock) return;

                declarations.push({
                    variableId,
                    lineText: declarationLineText(declarationBlock),
                });
            });
        }

        return { code, declarations, isHatScript, isDefinition };
    });

    // 同じ変数への宣言をスクリプト横断でグルーピングする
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
        if (entries.length < 2) return; // 1 スクリプトのみの宣言はローカルのまま
        const distinctLines = new Set(entries.map((entry) => entry.lineText));
        if (distinctLines.size === 1) {
            initLines.push(entries[0].lineText);
            entries.forEach(({ scriptIndex, lineText }) => {
                scripts[scriptIndex].code = scripts[scriptIndex].code.replace(lineText, '');
            });
        } else {
            conflicts.push({
                variableId,
                variableName: RubyGenerator.variableName(variableId),
                entries: entries.map(({ scriptIndex, lineText }) => ({ scriptIndex, lineText })),
            });
        }
    });

    const sharedPrepareKeys = new Set();
    touchersByKey.forEach((touchers, key) => {
        if (!prepareTextByKey[key]) return;
        // 1 スクリプトのみの使用はローカルのまま（変数と同じ判断基準）。ただし def 内で触られたキーは共有にする。
        if (touchers.size < 2 && !forcedSharedKeys.has(key)) return;
        sharedPrepareKeys.add(key);

        const identifiers = parsePrepareIdentifiers(prepareTextByKey[key]);
        // 宣言テキスト（まだファイルに未配置）側の識別子を昇格させる
        Object.keys(prepareTextByKey).forEach((otherKey) => {
            prepareTextByKey[otherKey] = renameIdentifiersToGlobal(
                prepareTextByKey[otherKey],
                identifiers,
            );
        });
        // 生成済みスクリプト本体コード側の識別子を実際に書き換える
        touchers.forEach((scriptIndex) => {
            scripts[scriptIndex].code = renameIdentifiersToGlobal(scripts[scriptIndex].code, identifiers);
        });
    });

    const localPrepareTextsByScript = new Map(); // scriptIndex -> string[] (出現順)
    const sharedPrepareDeclarations = [];
    touchersByKey.forEach((touchers, key) => {
        if (!prepareTextByKey[key]) return;
        const declarationText = prepareTextByKey[key];
        if (sharedPrepareKeys.has(key)) {
            sharedPrepareDeclarations.push(declarationText);
            return;
        }

        const [scriptIndex] = touchers;
        if (!localPrepareTextsByScript.has(scriptIndex)) {
            localPrepareTextsByScript.set(scriptIndex, []);
        }
        localPrepareTextsByScript.get(scriptIndex).push(declarationText);
    });
    localPrepareTextsByScript.forEach((texts, scriptIndex) => {
        scripts[scriptIndex].code = `${texts.join('\n')}\n${scripts[scriptIndex].code}`;
    });

    const defs = Object.values(RubyGenerator.definitions_ || {}).join('\n');
    const requires = Object.values(RubyGenerator.requires_ || {}).join('\n');
    const prepares = [...stagePrepareTexts, ...sharedPrepareDeclarations].join('\n');

    // 識別子の $ 昇格（上の rename）が済んだ後のコードを使うため、組み立てはここで行う。
    const definitionCode = scripts
        .filter(({ code, isDefinition }) => isDefinition && code && code.trim().length > 0)
        .map(({ code }) => code)
        .join('\n');

    const files = {};
    // カスタムブロックはハードウェア宣言（遅い I2C.new / UART.new など）より前に置く。
    const initContent = [stageCode, defs, requires, definitionCode, prepares, initLines.join('')]
        .filter((part) => part && part.length > 0)
        .join('\n\n');
    // 空の init.rb はコンパイルサーバーが "no source code found" で拒否するため省略する。
    if (initContent.length > 0) {
        files['init.rb'] = initContent;
    }

    // 旗も中身も無い孤立スクリプトは意味が無いので省略する（旗付きスクリプトは中身が空でも出力する）。
    // カスタムブロックは init.rb に出力済みなので Task ファイルにはしない。
    scripts
        .filter(
            ({ code, isHatScript, isDefinition }) =>
                !isDefinition && (isHatScript || (code && code.trim().length > 0)),
        )
        .forEach(({ code }, index) => {
            const fileName = `task_${String(index + 1).padStart(2, '0')}.rb`;
            files[fileName] = code;
        });

    return { files, conflicts };
};
