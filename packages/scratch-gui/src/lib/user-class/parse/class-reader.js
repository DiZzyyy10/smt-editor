// === Smalruby: This file is Smalruby-specific (reads the interface of one pasted class) ===
import {CallNode, ConstantPathNode, ConstantReadNode, DefNode, SelfNode} from '@ruby/prism/src/nodes.js';
import {messages, translate} from '../messages.js';
import {bodyStatements, symbolText} from './nodes.js';
import {hasUnslottedParams, paramsOf} from './params.js';
import {hashKeysInInitialize, loneIvarOf} from './keys.js';
import {visibilityCall} from './visibility.js';
import {describeClassStatement, describeSuperclass} from './unsupported.js';
import {hashKeysOf, readYard, shapeOfReturn, slotsOfTypes} from './yard.js';

const CLASS_ATTRS = ['attr_reader', 'attr_accessor', 'attr_writer'];

/**
 * Reads one `class ... end`: its constructor, the methods that become blocks, and what it uses that gets no block.
 * Method bodies are not interpreted: the YARD comment above a method says which block it gets (see yard.js).
 *
 * Every def and attribute is first collected as an entry with the reasons it may have no block: `private` (as a
 * region, a name, or `private def`), `@api private`, or no `@return`. `public` brings back what only `private` hid. Once
 * the whole body is read, the entries with a block become the methods of the interface.
 */
export class ClassReader {
    /**
     * @param {object} node - Prism ClassNode.
     * @param {string} prefix - `Shapes::` for a class inside `module Shapes`, else ''.
     * @param {{src: object, commentLines: Map<number, string>, hardware: string[]}} context - Source helpers, comment
     *     lines, and the classes of the hardware handles.
     */
    constructor (node, prefix, context) {
        this.node = node;
        this.src = context.src;
        this.commentLines = context.commentLines;
        this.hardware = context.hardware;
        this.startLine = this.src.lineOf(node.location.startOffset);
        this.endLine = this.src.lineOf(node.location.startOffset + node.location.length);
        this.iface = {
            name: `${prefix}${this.src.slice(node.constantPath.location)}`,
            namespace: prefix,
            line: this.startLine,
            ctor: null,
            methods: [],
            // methods the class defines but shows no block for (private, no `@return`): they also stop a superclass's
            // method of the same name from reaching this class (see resolveInheritance in inheritance.js)
            hiddenMethods: [],
            diagnostics: []
        };
        this.entries = [];
        this.isPrivate = false;
        this.initializeKeys = {};
    }

    /**
     * @returns {object} The interface: `{name, namespace, line, ctor, methods, hiddenMethods, diagnostics, superclass?}`.
     */
    read () {
        this.readSuperclass();
        bodyStatements(this.node.body).forEach(statement => this.readStatement(statement));
        this.finish();
        return this.iface;
    }

    note (line, text) {
        this.iface.diagnostics.push(translate(messages.line, {LINE: line, TEXT: text}));
    }

    noteUntypedReturn (yard, what) {
        if (yard.untypedReturn) this.note(yard.untypedReturn, translate(messages.returnNeedsType, {NAME: what}));
    }

    // The slot kind the types ask for, or null when they say nothing about it
    slotOf (types, line, tag) {
        const slots = slotsOfTypes(types, this.hardware);
        if (slots.length > 1) this.note(line, translate(messages.notOneSlot, {TAG: tag, TYPES: types.join(', ')}));
        return slots[0] || null;
    }

    // `@param name [Type]` sets the slot kind of the parameter
    setSlots (yard, params, what) {
        yard.params.forEach(tag => {
            const param = params.find(p => p.name === tag.name);
            if (!param) {
                this.note(tag.line, translate(messages.notAParameter, {PARAM: tag.name, NAME: what}));
                return;
            }
            const slot = this.slotOf(tag.types, tag.line, `@param ${tag.name}`);
            if (slot) param.slot = slot;
        });
    }

    readSuperclass () {
        const superclass = this.node.superclass;
        if (!superclass) return;
        // Resolved against the other pasted classes by resolveInheritance, which reports an unknown one.
        if (superclass instanceof ConstantReadNode || superclass instanceof ConstantPathNode) {
            this.iface.superclass = this.src.slice(superclass.location);
        } else {
            this.note(this.startLine, describeSuperclass(superclass, this.src.slice));
        }
    }

    readStatement (n) {
        const visibility = visibilityCall(n);
        if (visibility && visibility.region) {
            this.isPrivate = visibility.mode === 'private';
        } else if (visibility) {
            this.applyVisibility(visibility);
        } else if (n instanceof CallNode && !n.receiver && CLASS_ATTRS.includes(n.name) && n.arguments_) {
            this.addAttributes(n);
        } else if (n instanceof DefNode) {
            this.addDef(n, this.isPrivate);
        } else {
            const text = describeClassStatement(n, this.iface.name, this.src.slice);
            if (text) this.note(this.src.lineOf(n.location.startOffset), text);
        }
    }

    // `private :a, :b` and `private def x` / `public :a` and `public def x`
    applyVisibility (visibility) {
        const hidden = visibility.mode === 'private';
        visibility.defs.forEach(def => this.addDef(def, hidden));
        visibility.names.forEach(name => this.entries.filter(e => e.name === name && !e.static).forEach(e => {
            e.visibilityHidden = hidden;
        }));
    }

    addDef (n, hiddenByVisibility) {
        const line = this.src.lineOf(n.location.startOffset);
        // `def self.name` is a class method; any other receiver (`def obj.name`) has no block
        if (n.receiver && !(n.receiver instanceof SelfNode)) {
            const name = `${this.src.slice(n.receiver.location)}.${n.name}`;
            this.note(line, translate(messages.objectMethod, {NAME: name}));
            return;
        }
        const isStatic = Boolean(n.receiver);
        const params = paramsOf(n, this.src);
        if (hasUnslottedParams(params)) this.note(line, translate(messages.noSlot, {NAME: n.name}));
        const yard = readYard(this.commentLines, line);
        this.setSlots(yard, params, n.name);
        if (n.name === 'initialize' && !isStatic) {
            this.iface.ctor = {params, line};
            this.initializeKeys = hashKeysInInitialize(n);
            return;
        }
        this.noteUntypedReturn(yard, n.name);
        this.entries.push({
            name: n.name, params, static: isStatic, returns: yard.returns, ivar: isStatic ? null : loneIvarOf(n),
            docHidden: yard.isPrivate, visibilityHidden: hiddenByVisibility
        });
    }

    // `@return [Type]` above an attribute gives it a block, and attr_accessor also `obj.count = 5`, a command block
    // (`count=` with one parameter, printed as an assignment). One comment covers every name on the line.
    addAttributes (n) {
        const line = this.src.lineOf(n.location.startOffset);
        const yard = readYard(this.commentLines, line);
        this.noteUntypedReturn(yard, n.name);
        const common = {
            static: false, returns: yard.returns, docHidden: yard.isPrivate, visibilityHidden: this.isPrivate
        };
        // the setter takes what the getter returns
        const value = {name: 'value', kind: 'req', default: null};
        const slot = n.name !== 'attr_reader' && yard.returns && this.slotOf(yard.returns, line, '@return');
        if (slot) value.slot = slot;
        n.arguments_.arguments_.forEach(a => {
            const name = symbolText(a);
            if (!name) return;
            if (n.name !== 'attr_writer') {
                this.entries.push(Object.assign({name, params: [], ivar: `@${name}`}, common));
            }
            if (n.name !== 'attr_reader') {
                this.entries.push(Object.assign({name: `${name}=`, params: [value], setter: true}, common));
            }
            if (n.name === 'attr_writer' && yard.returns && !this.isPrivate && !yard.isPrivate) {
                this.iface.diagnostics.push(translate(messages.attrWriter, {NAME: name}));
            }
        });
    }

    // The symbol keys of the hash a value method returns: the ones its `@return` lists, else the ones of `@name = { ... }`
    // in initialize. Only a method without parameters has a key block.
    keysOf (entry, kind) {
        if (entry.static || kind !== 'value' || entry.params.length > 0) return null;
        return hashKeysOf(entry.returns) || this.initializeKeys[entry.ivar] || null;
    }

    finish () {
        const isHidden = e => !e.returns || e.docHidden || e.visibilityHidden;
        this.iface.hiddenMethods = this.entries.filter(isHidden).map(e => `${e.static ? 'self.' : ''}${e.name}`);
        this.iface.methods = this.entries.filter(e => !isHidden(e)).map(e => {
            const kind = e.setter ? 'command' : shapeOfReturn(e.returns);
            return {name: e.name, params: e.params, kind, keys: this.keysOf(e, kind), static: e.static};
        });
    }
}
