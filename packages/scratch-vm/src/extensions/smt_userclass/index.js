// === Smalruby: This file is Smalruby-specific (blocks generated from user-written / pasted class text) ===
const formatMessage = require('format-message');
const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');

const BLOCK_TYPE_OF_SHAPE = {
    command: BlockType.COMMAND,
    value: BlockType.REPORTER,
    boolean: BlockType.BOOLEAN
};

/**
 * The "Classes" palette category: blocks for classes the user pasted into a Stage comment.
 *
 * This extension knows nothing about Ruby or classes. The GUI parses the class text, decides which blocks exist and
 * what they are called (scratch-gui src/lib/user-class), and publishes the result as plain data on
 * `runtime.smtUserClassRegistry.palette`: labels and block descriptions. This file turns each entry into a block
 * definition. Like the other SmT peripheral extensions the blocks do nothing in the VM; they exist so that the editor
 * can draw them and generate Ruby from them.
 *
 * The extension id must equal the first part of every opcode (`userclass_...`), see user-class/model/opcode.js.
 */
class UserClass {
    constructor (runtime) {
        this.runtime = runtime;
    }

    _blockFor (spec) {
        this[spec.extensionOpcode] = () => {};
        const args = {};
        Object.keys(spec.args).forEach(name => {
            const arg = spec.args[name];
            args[name] = {
                type: arg.type === 'number' ? ArgumentType.NUMBER : ArgumentType.STRING,
                defaultValue: arg.default
            };
            if (arg.menu) args[name].menu = arg.menu;
        });
        const block = {
            opcode: spec.extensionOpcode,
            blockType: BLOCK_TYPE_OF_SHAPE[spec.shape] || BlockType.COMMAND,
            text: spec.text,
            arguments: args
        };
        // A block the project uses but the class text no longer defines: defined so the editor can draw it, not offered.
        if (spec.ghost) block.hideFromPalette = true;
        return block;
    }

    getInfo () {
        const registry = this.runtime.smtUserClassRegistry;
        const blocks = [];
        const menus = {};
        ((registry && registry.palette) || []).forEach(entry => {
            if (entry.type === 'label') {
                blocks.push({blockType: BlockType.LABEL, text: entry.text});
                return;
            }
            blocks.push(this._blockFor(entry.spec));
            if (entry.spec.menu) {
                menus[entry.spec.menu.name] = {acceptReporters: false, items: entry.spec.menu.items.slice()};
            }
        });
        return {
            id: 'userclass',
            name: formatMessage({
                id: 'userclass.categoryName',
                default: 'Classes',
                description: 'Name of the palette category with the blocks of pasted classes'
            }),
            color1: '#AB47BC',
            color2: '#8E24AA',
            color3: '#8E24AA',
            blocks,
            menus
        };
    }
}

module.exports = UserClass;
