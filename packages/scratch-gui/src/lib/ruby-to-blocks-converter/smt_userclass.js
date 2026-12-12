// === Smalruby: This file is Smalruby-specific (Ruby -> blocks for classes pasted into a Stage comment) ===
import {
    CallNode,
    GlobalVariableWriteNode,
    InstanceVariableWriteNode,
    LocalVariableWriteNode
} from '@ruby/prism/src/nodes.js';
import Utils from './smt_common.js';
import {RubyToBlocksConverterError} from './errors';
import {messages} from './converter-errors';
import {messages as coreMessages} from './ast-handlers/core';
import {SENSOR_CLASS_NAMES} from '../user-class/builtin-names.js';
import {inputName, slotKind} from '../user-class/model/params.js';
import {variableClasses} from '../user-class/project-blocks.js';
import {getRegistry} from '../user-class/registry-store.js';

const registryOf = converter => getRegistry(converter.vm && converter.vm.runtime);

// The text of a literal inside an options slot (osr_t: :x1, osr_p: :x4) or an array slot (26, 11, 17), as it is
// written in the Ruby (so 1.0 and 0x10 come back as written). Anything else cannot be written as text and is
// refused, because a silently dropped value is worse than a failed conversion.
const literalText = (converter, value) => {
    const LITERAL_TYPES = ['sym', 'int', 'float', 'str', 'nil'];
    if (value && value._isPrimitive && LITERAL_TYPES.includes(value.type) && value.node) {
        return converter._getSource(value.node);
    }
    if (value && value._isPrimitive) {
        if (value.type === 'sym') return `:${value.value}`;
        if (value.type === 'int' || value.type === 'float') return String(value.value);
        if (value.type === 'str') return JSON.stringify(value.value);
        if (value.type === 'nil') return 'nil';
    } else if (value && value.comment) {
        // `true` / `false` arrive as boolean blocks carrying an `@ruby:literal:true` marker comment
        const comment = converter._context.comments[value.comment];
        const marker = String((comment && comment.text) || '');
        if (marker.includes('@ruby:literal:true')) return 'true';
        if (marker.includes('@ruby:literal:false')) return 'false';
    }
    throw new Error('This value cannot be written in an options slot (use symbols, numbers, strings, true, false or nil)');
};

const hashText = (converter, hash) => {
    const parts = [];
    hash.value.forEach((value, key) => {
        if (!key || !key._isPrimitive || key.type !== 'sym') {
            throw new Error('Only keys like osr_t: can be used in an options slot');
        }
        parts.push(`${key.value}: ${literalText(converter, value)}`);
    });
    return parts.join(', ');
};

const isPrimitiveOf = (arg, ...types) => Boolean(arg && arg._isPrimitive && types.includes(arg.type));

// the message that names each slot kind, translated like the others
const KIND_MESSAGES = {
    text: messages.userClassKindText,
    number: messages.userClassKindNumber,
    symbol: messages.userClassKindSymbol,
    handle: messages.userClassKindHandle,
    array: messages.userClassKindArray,
    options: messages.userClassKindOptions
};

// A literal the slot cannot hold so that it prints back the same. Refusing it is better than changing the program.
const cannotHold = (converter, arg, param, kind) => new RubyToBlocksConverterError(
    arg.node,
    converter._translator(messages.userClassArgumentDoesNotFit, {
        SOURCE: converter._truncateSource(converter._getSource(arg.node)),
        PARAM: param.name,
        KIND: KIND_MESSAGES[kind] ? converter._translator(KIND_MESSAGES[kind]) : kind
    })
);

/**
 * Put one Ruby argument into its slot, so that the generator prints it back exactly. What goes where depends on the
 * slot kind (model/params.js), never on what the value looks like as text:
 * - a block (a variable, an operator) is dropped in as it is;
 * - a literal of the slot's kind fills the slot's field; a number for a text parameter gets a number field and a
 *   string for a number parameter a text field, so each stays what it was;
 * - a symbol anywhere but in a symbol slot becomes Smalruby's symbol block;
 * - `nil` for a required parameter is an empty slot (which prints as nil);
 * - anything else is refused with an error.
 * @param {object} converter - The RubyToBlocksConverter.
 * @param {object} block - The block receiving the argument.
 * @param {object} param - The parameter (from the BlockSpec).
 * @param {object} arg - Converted argument (Primitive or block), or undefined when not given.
 */
const setArg = (converter, block, param, arg) => {
    const input = inputName(param);
    const kind = slotKind(param);
    const empty = () => (kind === 'number' ?
        converter.addNumberInput(block, input, 'math_number', '', '') :
        converter.addTextInput(block, input, '', ''));
    const addBlock = value => (kind === 'number' ?
        converter.addNumberInput(block, input, 'math_number', value, '') :
        converter.addTextInput(block, input, value, ''));

    if (typeof arg === 'undefined' || arg === null) return empty();
    if (!arg._isPrimitive) return addBlock(arg);
    // only a `nil` written in the Ruby: other Ruby the converter has no block for may also arrive as a nil value
    const isNilLiteral = isPrimitiveOf(arg, 'nil') && arg.node && converter._getNodeTypeName(arg.node) === 'NilNode';
    if (isNilLiteral && param.kind === 'req') return empty();
    if (isPrimitiveOf(arg, 'sym')) {
        if (kind === 'symbol') return converter.addTextInput(block, input, `:${arg.value}`, '');
        return addBlock(converter._symbolToBlock(arg.value, arg.node));
    }
    if (kind === 'options' && isPrimitiveOf(arg, 'hash')) {
        try {
            return converter.addTextInput(block, input, hashText(converter, arg), '');
        } catch (e) {
            throw cannotHold(converter, arg, param, kind);
        }
    }
    if (kind === 'array' && isPrimitiveOf(arg, 'array')) {
        // the items, as written; only literals (a variable or an expression inside the brackets has no text form)
        if (!arg.value.every(item => isPrimitiveOf(item, 'int', 'float', 'str', 'sym', 'nil'))) {
            throw cannotHold(converter, arg, param, kind);
        }
        return converter.addTextInput(block, input, arg.value.map(item => literalText(converter, item)).join(', '), '');
    }
    if ((kind === 'text' || kind === 'number') && isPrimitiveOf(arg, 'int', 'float')) {
        return converter.addNumberInput(block, input, 'math_number', arg, '');
    }
    if ((kind === 'text' || kind === 'number') && isPrimitiveOf(arg, 'str')) {
        return converter.addTextInput(block, input, String(arg.value), '');
    }
    throw cannotHold(converter, arg, param, kind);
};

// Whether a keyword is written in the call (`name: value`), whatever its value converted to
const hasKeyword = (hash, name) => Boolean(hash) &&
    [...hash.value.keys()].some(key => key && key._isPrimitive && key.type === 'sym' && key.value === name);

const fillArguments = (converter, block, params, args, node) => {
    const last = args[args.length - 1];
    const hasKeywords = params.some(p => p.kind === 'key' || p.kind === 'keyreq');
    const hash = hasKeywords && last && last._isPrimitive && last.type === 'hash' ? last : null;
    const positional = hash ? args.slice(0, -1) : args;
    // An argument that is written but converted to nothing is Ruby the converter has no block for (such as a string
    // with #{...}). Taking it for a missing argument would drop it from the program without a word.
    const unconverted = () => new RubyToBlocksConverterError(node, converter._translator(messages.wrongInstruction, {
        SOURCE: converter._truncateSource(converter._getSource(node))
    }));
    let i = 0;
    params.forEach(p => {
        if (p.kind === 'req' || p.kind === 'opt') {
            const written = i < positional.length;
            const arg = positional[i];
            i++;
            if (written && (typeof arg === 'undefined' || arg === null)) throw unconverted();
            setArg(converter, block, p, arg);
        } else {
            const written = hasKeyword(hash, p.name);
            const arg = hash ? hash.get(`sym:${p.name}`) : null;
            if (written && (typeof arg === 'undefined' || arg === null)) throw unconverted();
            setArg(converter, block, p, arg);
        }
    });
};

/**
 * The variable block for the object of `x = Cls.new`: the one the converter builds for reading `x`, which prints back
 * as the variable is written in Ruby (`x`, `@x`, `$x`).
 * @param {object} converter - The RubyToBlocksConverter.
 * @param {string} scope - `local`, `instance` or `global`.
 * @param {object} variable - The converter's variable.
 * @returns {object} A data_variable block.
 */
const variableBlockFor = (converter, scope, variable) => {
    const block = converter._callConvertersHandler('onVar', scope, variable);
    if (block) return block;
    const plain = converter.createBlock('data_variable', 'value');
    converter.addField(plain, 'VARIABLE', variable.name);
    plain.fields.VARIABLE.id = variable.id;
    return plain;
};

// How many arguments a call may have: every count from the required ones up to all of them (the keywords arrive as
// one hash argument).
const argCounts = params => {
    const required = params.filter(p => p.kind === 'req').length;
    const positional = params.filter(p => p.kind === 'req' || p.kind === 'opt').length;
    const hasKeywords = params.some(p => p.kind === 'key' || p.kind === 'keyreq');
    const counts = [];
    for (let n = required; n <= positional + (hasKeywords ? 1 : 0); n++) counts.push(n);
    return counts;
};

// The block type the converter wants for a shape of block
const BLOCK_TYPE_OF_SHAPE = {command: 'statement', value: 'value', boolean: 'value_boolean'};

const VARIABLE_WRITES = [LocalVariableWriteNode, InstanceVariableWriteNode, GlobalVariableWriteNode];

/**
 * The calls that are the value of a variable assignment (`x = ...`, `@x = ...`, `$x = ...`): the only place a
 * `Name.new(...)` block can stand, because the block holds the variable it assigns.
 * @param {object} root - The Prism program node of the code being converted.
 * @returns {Set<object>} CallNodes.
 */
const assignedCallsIn = root => {
    const calls = new Set();
    const walk = node => {
        if (VARIABLE_WRITES.some(type => node instanceof type) && node.value instanceof CallNode) calls.add(node.value);
        node.compactChildNodes().forEach(walk);
    };
    if (root) walk(root);
    return calls;
};

/**
 * What one conversion knows about the objects of pasted classes. It lives in the converter's context, which is made
 * anew for every conversion, so nothing carries over to the next one.
 * - `classOfVariable`: Ruby variable name (as the converter names it) -> class name. Learned from `x = Cls.new(...)` in
 *   the text being converted, and from the blocks the project already has: an object made in the Stage is used by the
 *   sprites.
 * - `assignedCalls`: see assignedCallsIn, read when a constructor is first converted.
 * @param {object} converter - The RubyToBlocksConverter.
 * @returns {{classOfVariable: object, assignedCalls: ?Set<object>}} The state.
 */
const stateOf = converter => {
    const context = converter._context;
    if (!context.userClass) {
        const targets = (converter.vm && converter.vm.runtime && converter.vm.runtime.targets) || [];
        context.userClass = {
            classOfVariable: variableClasses(targets, context.target),
            assignedCalls: null
        };
    }
    return context.userClass;
};

/**
 * The error for `obj.method` when `obj` is an instance of a pasted class that does not define `method`. The generic
 * "wrong instruction" would not tell the student that the class is the reason, and that a pasted SHT30 replaces the
 * built-in SHT30, so its list of methods is the only one.
 * @param {object} converter - The RubyToBlocksConverter.
 * @param {object} node - Prism CallNode.
 * @param {object} receiver - The converted receiver.
 * @param {string} name - Method name.
 * @returns {?RubyToBlocksConverterError} The error to throw, or null when the receiver is not a pasted class object.
 */
export const userClassMethodError = (converter, node, receiver, name) => {
    const registry = registryOf(converter);
    const variable = receiver && receiver.fields && receiver.fields.VARIABLE;
    if (!registry || registry.classes.length === 0 || !variable) return null;
    const className = stateOf(converter).classOfVariable[variable.value];
    const cls = className && registry.classes.find(c => c.name === className);
    if (!cls) return null;
    let text = converter._translator(messages.userClassHasNoMethod, {
        SOURCE: converter._truncateSource(converter._getSource(node)),
        CLASS: cls.name,
        METHOD: name,
        METHODS: cls.methods.map(m => m.name).join(', ') || '-'
    });
    if (SENSOR_CLASS_NAMES.includes(cls.name)) {
        text += `\n${converter._translator(messages.userClassShadowsBuiltIn, {CLASS: cls.name})}`;
    }
    return new RubyToBlocksConverterError(node, text);
};

// The blocks of the registry, grouped the way a Ruby call is looked up: by class, then by method.
const groupByClass = registry => {
    const classes = {};
    Object.values(registry.specs).forEach(spec => {
        const entry = classes[spec.className] || (classes[spec.className] = {ctor: null, instance: {}, static: {}});
        if (spec.role === 'new') {
            entry.ctor = spec;
        } else if (spec.role === 'call') {
            (spec.static ? entry.static : entry.instance)[spec.member] = spec;
        }
    });
    return classes;
};

/**
 * Refuse a value block of a pasted class that ended up attached to nothing: a bare call of a method that gives a value
 * (`sensor.temperature` on a line of its own). It would vanish from the program without a word. Called for every block
 * when the conversion is done, so nothing about the Ruby has to be guessed. The error is the one Smalruby itself gives
 * when such a call is the first line of a loop or an `if`.
 * @param {object} converter - The RubyToBlocksConverter.
 * @param {object} block - A converted block.
 */
export const rejectUnusedValue = (converter, block) => {
    const registry = registryOf(converter);
    const spec = registry && registry.specs[block.opcode];
    if (!spec || spec.shape === 'command' || block.parent) return;
    throw new RubyToBlocksConverterError(block, converter._translator(coreMessages.includeNotStatementBlocks));
};

const createCall = (converter, spec, node) => converter.createBlock(spec.opcode, BLOCK_TYPE_OF_SHAPE[spec.shape], node);

// The block of `obj.method(...)`: the receiver's own variable block goes into the object slot (no copy left behind,
// and it prints back as written, `x` / `@x`).
const methodCallBlock = (converter, spec, {receiver, args, node}) => {
    const block = createCall(converter, spec, node);
    converter.addTextInput(block, 'OBJ', receiver, '');
    fillArguments(converter, block, spec.params, args, node);
    return block;
};

// method name -> its block in every class that has it, for the instance methods
const instanceMethods = byClass => {
    const methods = {};
    Object.values(byClass).forEach(({instance}) => {
        Object.keys(instance).forEach(member => {
            (methods[member] = methods[member] || []).push(instance[member]);
        });
    });
    return methods;
};

// every argument count any of the classes accepts for the method
const countsOf = specs => [...new Set(specs.flatMap(spec => argCounts(spec.params)))];

const variableNameOf = receiver => (receiver && receiver.fields && receiver.fields.VARIABLE ?
    receiver.fields.VARIABLE.value : '');

/**
 * Teach a converter about the user classes of the project. The registry is published by src/lib/user-class (parsed
 * from the Stage comments), so hand-typed Ruby and generated Ruby convert the same way and no marker in the Ruby text is
 * needed to recognise a class.
 *
 * This converter is registered before all others (register-converters.js), and the converter asks handlers in the
 * order they were registered. So a method of a pasted class wins over the generic Ruby converters (min, max, size, ...)
 * that claim any `variable.name`, and a pasted SHT30 wins over SmT's built-in SHT30 blocks. Every handler returns null
 * for a call that is not about a pasted class, which leaves it to the converters after this one.
 * @param {object} converter - The RubyToBlocksConverter.
 */
const registerUserClassConverters = converter => {
    const registry = registryOf(converter);
    if (!registry || Object.keys(registry.specs).length === 0) return;
    const byClass = groupByClass(registry);

    Object.keys(byClass).forEach(className => {
        const ctor = byClass[className].ctor;
        if (!ctor) return;
        converter.registerOnSend(`::${className}`, 'new', argCounts(ctor.params), params => {
            const {args, node} = params;
            // The block is `[obj] = Name.new ...`: it holds the variable it assigns. Anywhere else (in an array, as an
            // argument, on a line of its own) it could not print back the same, so it is refused.
            const state = stateOf(converter);
            if (!state.assignedCalls) state.assignedCalls = assignedCallsIn(converter._context.rootNode);
            if (!state.assignedCalls.has(node)) {
                throw new RubyToBlocksConverterError(node, converter._translator(messages.userClassNewNeedsVariable, {
                    SOURCE: converter._truncateSource(converter._getSource(node)),
                    CLASS: className
                }));
            }
            const block = converter.createBlock(ctor.opcode, 'statement', node);
            Utils.fixLocationToLineStart(block);
            fillArguments(converter, block, ctor.params, args, node);
            return block;
        });
    });

    converter.registerOnVasgn((scope, variable, rh) => {
        const parsed = rh && typeof rh.opcode === 'string' && registry.specs[rh.opcode];
        if (!parsed || parsed.role !== 'new') return null;
        converter.addTextInput(rh, 'OBJ', variableBlockFor(converter, scope, variable), '');
        stateOf(converter).classOfVariable[variable.name] = parsed.className;
        return rh;
    });

    // `Util.square(3)`: a method defined with `def self.name` is called on the class itself, so there is no object.
    Object.keys(byClass).forEach(className => {
        Object.keys(byClass[className].static).forEach(member => {
            const spec = byClass[className].static[member];
            converter.registerOnSend(`::${className}`, member, argCounts(spec.params), params => {
                const block = createCall(converter, spec, params.node);
                fillArguments(converter, block, spec.params, params.args, params.node);
                return block;
            });
        });
    });

    // One handler per (method name, argument count); the receiver's class decides which block it is.
    const methods = instanceMethods(byClass);
    Object.keys(methods).forEach(name => {
        // The handler returns null for every variable that is not an instance of a user class, so the generic
        // converters registered after this one still get their turn.
        converter.registerOnSend('variable', name, countsOf(methods[name]), params => {
            const varName = variableNameOf(params.receiver);
            const hit = methods[name].find(({className}) => className === stateOf(converter).classOfVariable[varName]);
            return hit ? methodCallBlock(converter, hit, params) : null;
        });
    });

    // `obj.accel[:x]`: indexing the hash a value method returns. The receiver is the method's own block, which
    // becomes the key block (same OBJ input, plus a KEY dropdown); a variable in front of `[` is not affected.
    const keyed = {};
    Object.values(registry.specs).filter(spec => spec.role === 'key').forEach(keySpec => {
        const valueSpec = byClass[keySpec.className].instance[keySpec.member];
        if (valueSpec) keyed[valueSpec.opcode] = keySpec;
    });
    if (Object.keys(keyed).length > 0) {
        // registered before the generic `[]` handlers (letter of a string, ...), which would otherwise claim it
        converter.registerOnSend('block', '[]', 1, params => {
            const {receiver, args} = params;
            const keySpec = converter.isBlock(receiver) && keyed[receiver.opcode];
            if (!keySpec || !converter._isSymbol(args[0])) return null;
            const key = converter._getSymbolValue(args[0]);
            if (!keySpec.keys.includes(key)) {
                throw new Error(converter._translator(messages.userClassHasNoKey, {
                    METHOD: keySpec.member, KEY: key, KEYS: keySpec.keys.join(', ')
                }));
            }
            const block = converter._changeBlock(receiver, keySpec.opcode, 'value');
            converter.addField(block, 'KEY', key);
            return block;
        });
    }
};

/**
 * `x.bark` where the converter cannot know what `x` holds: a parameter of a `def`, the variable of a `do |x|` block,
 * an object made somewhere the text being converted does not show. If exactly one pasted class has a method of that
 * name, the call is that class's block; if several have it, nothing is guessed (the call stays unconverted).
 *
 * This is registered after all other converters (register-converters.js), so every other converter has had its turn
 * first: `list.size` stays the list block even when a pasted class also has `size`.
 * @param {object} converter - The RubyToBlocksConverter.
 */
const registerUserClassFallback = converter => {
    const registry = registryOf(converter);
    if (!registry || Object.keys(registry.specs).length === 0) return;
    const methods = instanceMethods(groupByClass(registry));
    Object.keys(methods).filter(name => methods[name].length === 1)
        .forEach(name => {
            converter.registerOnSend('variable', name, countsOf(methods[name]), params => {
                // an object of a known class is the first converter's business (and its error, if it lacks the method)
                if (stateOf(converter).classOfVariable[variableNameOf(params.receiver)]) return null;
                return methodCallBlock(converter, methods[name][0], params);
            });
            // a parameter of a `def` is an argument block, not a variable
            converter.registerOnSend('block', name, countsOf(methods[name]), params => {
                const opcode = params.receiver && params.receiver.opcode;
                if (typeof opcode !== 'string' || !opcode.startsWith('argument_reporter')) return null;
                return methodCallBlock(converter, methods[name][0], params);
            });
        });
};

const UserClassConverter = {
    register: registerUserClassConverters
};

const UserClassFallbackConverter = {
    register: registerUserClassFallback
};

export {UserClassFallbackConverter};
export default UserClassConverter;
