// === Smalruby: This file is Smalruby-specific (the texts the pasted-class feature shows) ===
import {defineMessages} from 'react-intl';

/**
 * What the palette and the generated Ruby say about a pasted class. The Japanese texts are in src/locales. The errors of
 * the Ruby tab are in ruby-to-blocks-converter/converter-errors.js, with the other ones of the converter.
 */
export const messages = defineMessages({
    line: {
        defaultMessage: 'line { LINE }: { TEXT }',
        id: 'gui.smalruby3.userClass.line'
    },
    more: {
        defaultMessage: '...and { COUNT } more',
        id: 'gui.smalruby3.userClass.more'
    },
    returnNeedsType: {
        defaultMessage: '@return above { NAME } needs a type, such as [Float]',
        id: 'gui.smalruby3.userClass.returnNeedsType'
    },
    notOneSlot: {
        defaultMessage: '{ TAG } [{ TYPES }] cannot be one slot; write one type',
        id: 'gui.smalruby3.userClass.notOneSlot'
    },
    notAParameter: {
        defaultMessage: '@param { PARAM } is not a parameter of { NAME }',
        id: 'gui.smalruby3.userClass.notAParameter'
    },
    objectMethod: {
        defaultMessage: 'def { NAME } is not supported',
        id: 'gui.smalruby3.userClass.objectMethod'
    },
    noSlot: {
        defaultMessage: '{ NAME }: splat and block parameters get no slot',
        id: 'gui.smalruby3.userClass.noSlot'
    },
    attrWriter: {
        defaultMessage: 'attr_writer :{ NAME } does not exist in mruby/c on the board; use attr_accessor',
        id: 'gui.smalruby3.userClass.attrWriter'
    },
    notOnBoard: {
        defaultMessage: '{ NAME } is not in mruby/c',
        id: 'gui.smalruby3.userClass.notOnBoard'
    },
    structMembers: {
        defaultMessage: '{ NAME } is not in mruby/c; its members get no blocks',
        id: 'gui.smalruby3.userClass.structMembers'
    },
    structConstant: {
        defaultMessage: '{ NAME } = Struct.new is not in mruby/c; no blocks',
        id: 'gui.smalruby3.userClass.structConstant'
    },
    superclassNotAName: {
        defaultMessage: 'superclass { NAME } is not a class name; no blocks from it',
        id: 'gui.smalruby3.userClass.superclassNotAName'
    },
    singletonClass: {
        defaultMessage: 'class << self does not work on the board; use def self.name',
        id: 'gui.smalruby3.userClass.singletonClass'
    },
    alias: {
        defaultMessage: 'alias { NAME } gets no block; use def',
        id: 'gui.smalruby3.userClass.alias'
    },
    classVariable: {
        defaultMessage: '{ NAME } (class variable) is not in mruby/c',
        id: 'gui.smalruby3.userClass.classVariable'
    },
    innerClass: {
        defaultMessage: 'class { NAME } inside { CLASS } gets no blocks',
        id: 'gui.smalruby3.userClass.innerClass'
    },
    moduleMethods: {
        defaultMessage: '{ NAME }: its methods get no blocks',
        id: 'gui.smalruby3.userClass.moduleMethods'
    },
    superclassUnknown: {
        defaultMessage: 'superclass { NAME } is not among the pasted classes',
        id: 'gui.smalruby3.userClass.superclassUnknown'
    },
    superclassCycle: {
        defaultMessage: '{ NAME } inherits from itself through { PARENT }',
        id: 'gui.smalruby3.userClass.superclassCycle'
    },
    superclassOrder: {
        defaultMessage: '{ PARENT } must come before { NAME } (it is read from the top)',
        id: 'gui.smalruby3.userClass.superclassOrder'
    },
    builtInName: {
        defaultMessage: '{ NAME } is built into SmT (the board has a { NAME } class too); give your class another name',
        id: 'gui.smalruby3.userClass.builtInName'
    },
    classNameUnderscore: {
        defaultMessage: '{ NAME }: a class name cannot contain "__" or end with "_" (SmT uses "__" to tell the class from the method)',
        id: 'gui.smalruby3.userClass.classNameUnderscore'
    },
    replacesSensor: {
        defaultMessage: "{ NAME } replaces SmT's built-in { NAME } blocks when Ruby is converted",
        id: 'gui.smalruby3.userClass.replacesSensor'
    },
    alsoBuiltIn: {
        defaultMessage: '{ NAME } is also built into SmT: a call to one of your methods becomes your block',
        id: 'gui.smalruby3.userClass.alsoBuiltIn'
    },
    oldParameters: {
        defaultMessage: '{ NAME }: { COUNT } block(s) still have the old parameters',
        id: 'gui.smalruby3.userClass.oldParameters'
    },
    noBlockAnyMore: {
        defaultMessage: '{ NAME } no longer has a block',
        id: 'gui.smalruby3.userClass.noBlockAnyMore'
    },
    otherShape: {
        defaultMessage: '{ NAME } is now another kind of block; this is the old one',
        id: 'gui.smalruby3.userClass.otherShape'
    },
    lostParameter: {
        defaultMessage: '{ NAME } no longer has the parameter "{ PARAM }"; its value { VALUE } is not used',
        id: 'gui.smalruby3.userClass.lostParameter'
    }
});

let catalog = {};

/**
 * Choose the language of the texts.
 * @param {object} localeMessages - Message id -> text, the `messages` of the locales reducer.
 */
export const setLanguage = localeMessages => {
    catalog = localeMessages || {};
};

/**
 * A message in the language of the editor.
 * @param {{id: string, defaultMessage: string}} message - One of `messages`.
 * @param {object} [values] - What to put in place of `{ NAME }`.
 * @returns {string} The text.
 */
export const translate = (message, values = {}) =>
    (catalog[message.id] || message.defaultMessage).replace(/\{ ?(\w+) ?\}/g, (whole, name) =>
        (name in values ? String(values[name]) : whole));
