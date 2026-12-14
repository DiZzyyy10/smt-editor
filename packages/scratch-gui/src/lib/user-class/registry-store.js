// === SmT: レジストリの保存場所 ===

// VM の拡張機能からも読めるように、レジストリは runtime に置く
const FIELD = 'smtUserClassRegistry';

/**
 * レジストリを取得する。
 * @param {?object} runtime - VM の runtime。
 * @returns {?object} レジストリ（まだ無ければ null）。
 */
export const getRegistry = runtime => (runtime && runtime[FIELD]) || null;

/**
 * レジストリを丸ごと置き換える。
 * @param {object} runtime - VM の runtime。
 * @param {object} registry - 新しいレジストリ。
 */
export const setRegistry = (runtime, registry) => {
    runtime[FIELD] = registry;
};
