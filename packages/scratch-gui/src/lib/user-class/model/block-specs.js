// === Smalruby: This file is Smalruby-specific (what blocks a pasted class gets, described as plain data) ===
import {CONSTRUCTOR, buildOpcode, extensionOpcode, suffixFor, parseOpcode} from './opcode.js';
import {inputName, isSetterName, objectDefault, paramLabel, slotDefault, slotKind, usableParams} from './params.js';

/**
 * A BlockSpec describes one block of the palette. It is plain data (no functions) so it can be handed to the VM
 * extension, compared as JSON to find out whether the palette changed, and read by the Ruby generator and converter.
 * Nothing outside this file decides which blocks a class has or what they are called.
 * @typedef {object} BlockSpec
 * @property {string} opcode - Full opcode, see opcode.js.
 * @property {string} extensionOpcode - The opcode as the userclass extension registers it.
 * @property {string} className - Class name (`Shapes::Square` inside a module).
 * @property {string} member - Method name, or `initialize` for the constructor block.
 * @property {string} suffix - Key of SUFFIXES in opcode.js.
 * @property {string} role - `new`, `call` or `key`.
 * @property {string} shape - `command`, `value` or `boolean`.
 * @property {boolean} static - true for a class method: no object slot.
 * @property {boolean} setter - true for `count=` with one parameter, printed as `obj.count = value`.
 * @property {{name: string, kind: string, default: ?string, slot: string}[]} params - The parameters that have a
 *     slot; `slot` is the slot kind (params.js slotKind).
 * @property {string} text - Block label; `[NAME]` marks an input.
 * @property {object} args - Input name -> `{default: string, type: 'number'|'string', menu?: string}`.
 * @property {?{name: string, items: string[]}} menu - The dropdown of a key block.
 * @property {boolean} ghost - true for a block the project uses that the class text no longer defines.
 */

const plainParam = p => ({
    name: p.name, kind: p.kind, default: typeof p.default === 'string' ? p.default : null, slot: slotKind(p)
});

// `type` is `number` for a number slot and `string` for every other slot (text, symbol, handle, options, object)
const argsFor = (className, isStatic, params) => {
    const args = {};
    if (!isStatic) args.OBJ = {default: objectDefault(className), type: 'string'};
    params.forEach(p => {
        args[inputName(p)] = {default: slotDefault(p), type: slotKind(p) === 'number' ? 'number' : 'string'};
    });
    return args;
};

const makeSpec = fields => Object.assign({
    setter: false, params: [], menu: null, ghost: false
}, fields, {
    opcode: buildOpcode(fields.className, fields.member, fields.suffix),
    extensionOpcode: extensionOpcode(buildOpcode(fields.className, fields.member, fields.suffix))
});

/**
 * The blocks of one class: its constructor, one block for every method, and the key block of a method that
 * returns a hash with known keys.
 * @param {object} cls - A class interface from parseClassInterface (after resolveInheritance).
 * @returns {BlockSpec[]} The specs, constructor first.
 */
export const blockSpecsFor = cls => {
    const specs = [];
    const className = cls.name;

    const ctorParams = usableParams(cls.ctor ? cls.ctor.params : []).map(plainParam);
    specs.push(makeSpec({
        className, member: CONSTRUCTOR, suffix: 'new', role: 'new', shape: 'command', static: false,
        params: ctorParams,
        text: `[OBJ] = ${className}.new ${ctorParams.map(paramLabel).join(' ')}`.trim(),
        args: argsFor(className, false, ctorParams)
    }));

    cls.methods.forEach(method => {
        const params = usableParams(method.params).map(plainParam);
        const isStatic = Boolean(method.static);
        const setter = !isStatic && isSetterName(method.name, params);
        const shape = method.kind;
        const labels = params.map(paramLabel).join(' ');

        let text = `[OBJ].${method.name} ${labels}`.trim();
        if (setter) text = `[OBJ].${method.name.slice(0, -1)} = [P_${params[0].name}]`;
        if (isStatic) text = `${className}.${method.name} ${labels}`.trim();
        specs.push(makeSpec({
            className, member: method.name, suffix: suffixFor('call', shape, isStatic), role: 'call', shape,
            static: isStatic, setter, params, text, args: argsFor(className, isStatic, params)
        }));

        // A value method that returns a hash with known symbol keys also gets `[OBJ].accel [KEY]`, which prints as
        // obj.accel[:x]. The keys come from the class text, so the dropdown cannot hold a typo.
        if (!isStatic && method.keys && method.keys.length > 0 && shape === 'value') {
            const menuName = `${className}_${method.name}_keys`;
            specs.push(makeSpec({
                className, member: method.name, suffix: 'key', role: 'key', shape: 'value', static: false,
                keys: method.keys.slice(), text: `[OBJ].${method.name} [KEY]`,
                args: Object.assign(argsFor(className, false, []), {
                    KEY: {default: method.keys[0], type: 'string', menu: menuName}
                }),
                menu: {name: menuName, items: method.keys.slice()}
            }));
        }
    });
    return specs;
};

/**
 * A block the project uses although the class text no longer defines it (a renamed or deleted method, a removed
 * class). Without a definition the editor cannot draw the block and drops the rest of its script, so it stays defined,
 * hidden from the palette and marked with a warning sign. Only the opcode and the names of the stored inputs are known.
 * @param {string} opcode - The opcode of the stored block.
 * @param {string[]} storedInputs - Names of the inputs the stored block has.
 * @returns {?BlockSpec} The spec, or null when the opcode is not a pasted-class opcode.
 */
export const ghostSpecFor = (opcode, storedInputs) => {
    const parsed = parseOpcode(opcode);
    if (!parsed) return null;
    // the kind of a ghost's slot is not known any more; whatever the stored slot holds prints as itself
    const params = storedInputs.filter(n => n.startsWith('P_'))
        .map(n => ({name: n.slice(2), kind: 'opt', default: null, slot: 'text'}));
    const labels = params.map(p => ` [P_${p.name}]`).join('');
    let text;
    if (parsed.role === 'new') text = `⚠ [OBJ] = ${parsed.className}.new${labels}`;
    else if (parsed.role === 'key') text = `⚠ [OBJ].${parsed.member} [KEY]`;
    else text = `⚠ ${parsed.static ? parsed.className : '[OBJ]'}.${parsed.member}${labels}`;

    const args = argsFor(parsed.className, parsed.static, params);
    // a ghost shows nothing the class could have suggested: every slot starts empty
    Object.keys(args).forEach(name => {
        args[name] = {default: '', type: 'string'};
    });
    if (parsed.role === 'key') args.KEY = {default: '', type: 'string'};
    return {
        opcode, extensionOpcode: extensionOpcode(opcode), className: parsed.className, member: parsed.member,
        suffix: parsed.suffix, role: parsed.role, shape: parsed.shape, static: parsed.static,
        setter: parsed.role === 'call' && !parsed.static && isSetterName(parsed.member, params),
        params, text, args, menu: null, ghost: true
    };
};
