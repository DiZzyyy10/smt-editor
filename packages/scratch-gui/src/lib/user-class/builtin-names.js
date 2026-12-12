// === Smalruby: This file is Smalruby-specific (the class names SmT's own Ruby converters already handle) ===
import {I2C_SENSORS} from '../ruby-to-blocks-converter/smt_i2c_sensors.js';
import {I2C_LCDS} from '../ruby-to-blocks-converter/smt_i2c_lcd.js';

/**
 * Sensors and displays that have blocks of their own. A pasted class of the same name (the Grove drivers are called
 * SHT30, BMP280, ...) is meant to replace them, so it is allowed, and the student is told. Read from the converters
 * that make those blocks, so a sensor added there is known here too.
 */
export const SENSOR_CLASS_NAMES = [...I2C_SENSORS, ...I2C_LCDS];

let cached = null;

/**
 * The class names SmT's own Ruby converters handle, read from a fresh converter: every `::Name` it has a handler for.
 * Built once; the converters do not change while the editor runs.
 * @param {Function} Converter - The RubyToBlocksConverter class (passed in, so this module does not import the
 *     converter, which imports the pasted-class converter, which imports this module).
 * @returns {{constructed: string[], other: string[]}} `constructed`: classes whose `Name.new` has a block of its own
 *     (GPIO, I2C, SHT30, ...), sensors included; `other`: classes that only have other calls (Time.now, ...).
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
 * The classes of the board's hardware handles (GPIO, I2C, ...): the built-in classes that are made with `Name.new` and are
 * not sensors. SmT's own blocks create these objects.
 * @param {Function} Converter - The RubyToBlocksConverter class.
 * @returns {string[]} Class names.
 */
export const hardwareClassNames = Converter =>
    builtInClassNames(Converter).constructed.filter(name => !SENSOR_CLASS_NAMES.includes(name));
