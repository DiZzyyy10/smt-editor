// === SmT: SmT に最初からあるクラス名の一覧 ===
import {I2C_SENSORS} from '../ruby-to-blocks-converter/smt_i2c_sensors.js';
import {I2C_LCDS} from '../ruby-to-blocks-converter/smt_i2c_lcd.js';

/** 専用ブロックを持つセンサーと LCD。同じ名前のクラスを貼り付けると置き換わる。 */
export const SENSOR_CLASS_NAMES = [...I2C_SENSORS, ...I2C_LCDS];

let cached = null;

/**
 * SmT のコンバーターが扱うクラス名を調べる（結果は使い回す）。
 * @param {Function} Converter - RubyToBlocksConverter（循環 import を避けるため引数で受け取る）。
 * @returns {{constructed: string[], other: string[]}} `Name.new` のブロックがあるクラスと、それ以外のクラス。
 */
export const builtInClassNames = Converter => {
    if (cached) return cached;
    const converter = new Converter(null, {version: 2});
    const names = Object.keys(converter._receiverToMethods)
        .filter(receiver => /^::[A-Z]/.test(receiver))
        .map(receiver => receiver.slice(2));
    cached = {
        constructed: names.filter(name => converter._receiverToMethods[`::${name}`].new),
        other: names.filter(name => !converter._receiverToMethods[`::${name}`].new)
    };
    return cached;
};

/**
 * GPIO や I2C など、ハードウェアのクラス名を返す。
 * @param {Function} Converter - RubyToBlocksConverter。
 * @returns {string[]} クラス名。
 */
export const hardwareClassNames = Converter =>
    builtInClassNames(Converter).constructed.filter(name => !SENSOR_CLASS_NAMES.includes(name));
