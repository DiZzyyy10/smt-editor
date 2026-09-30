const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 代入行のみを識別子として拾う (例: `gpio5.write(0)` や `sleep(1)` のような
// 非代入の呼び出し行は無視する)。
const ASSIGNMENT_LINE = /^\s*([a-zA-Z_]\w*)\s*=(?!=)/;

/**
 * prepares_[key] の宣言テキストから、代入されている識別子をすべて抽出する
 * （出現順を保持、重複なし）。GPS/SD 等は 1 つの宣言で複数のローカル変数
 * （例: `gpio5`/`uart2`）を代入するため、行ごとに走査する。
 * @param {string} declarationText - prepares_[key] の宣言テキスト。
 * @returns {string[]} 代入されている識別子名（出現順）。
 */
export const parsePrepareIdentifiers = declarationText => {
    const identifiers = [];
    declarationText.split('\n').forEach(line => {
        const match = line.match(ASSIGNMENT_LINE);
        if (match && !identifiers.includes(match[1])) {
            identifiers.push(match[1]);
        }
    });
    return identifiers;
};

/**
 * text 内で identifierNames のいずれかが「裸の識別子」として現れる箇所を
 * `$識別子名` に書き換える。`@` や `$` が既に前置されている箇所（ユーザーが
 * 同名で定義した Scratch 変数の `@gpio13` 等）は否定後読みで除外し、
 * `@$gpio13` のような壊れた Ruby を生成しないようにする。
 * @param {string} text - 書き換え対象のコード片（init.rb 断片や task ファイル本文）。
 * @param {string[]} identifierNames - `$` 化する識別子名の一覧。
 * @returns {string} 書き換え後のテキスト。
 */
export const renameIdentifiersToGlobal = (text, identifierNames) =>
    identifierNames.reduce(
        (acc, name) => acc.replace(new RegExp(`(?<![@$])\\b${escapeRegExp(name)}\\b`, 'g'), `$${name}`),
        text
    );
