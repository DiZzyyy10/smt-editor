// === SmT: 貼り付けたクラスのブロックをパレットに表示する ===
const formatMessage = require('format-message');
const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');

const BLOCK_TYPE_OF_SHAPE = {
    command: BlockType.COMMAND,
    value: BlockType.REPORTER,
    boolean: BlockType.BOOLEAN
};

/** レジストリの内容を「クラス」カテゴリのブロックにする。クラスの解析は scratch-gui の user-class が行う。 */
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
        // 定義がなくなったブロックは、描画のためだけに定義してパレットには出さない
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
