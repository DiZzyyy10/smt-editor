// === Smalruby: This file is Smalruby-specific (a subclass gets the blocks of its superclass) ===
import {messages, translate} from './messages.js';

/**
 * A subclass gets the blocks of its superclass too, so that everything an object can do is listed under its own class.
 * The constructor is inherited when the subclass has none (`Dog.new("Rex")` calls Animal's initialize), and a method
 * the subclass defines again replaces the inherited one. A superclass that was not pasted is reported.
 * @param {object[]} classes - Interfaces from parseClassInterface, changed in place.
 */
export const resolveInheritance = classes => {
    const byName = {};
    classes.forEach(cls => {
        byName[cls.name] = cls;
    });
    const own = new Map(classes.map(cls => [cls, {ctor: cls.ctor, methods: cls.methods}]));
    const resolved = new Set();
    const resolve = (cls, chain) => {
        if (resolved.has(cls) || !cls.superclass) return;
        // inside `module Shapes`, `< Shape` means Shapes::Shape
        const parent = byName[`${cls.namespace || ''}${cls.superclass}`] || byName[cls.superclass];
        if (!parent) {
            cls.diagnostics.push(translate(messages.superclassUnknown, {NAME: cls.superclass}));
            resolved.add(cls);
            return;
        }
        if (chain.includes(parent)) {
            cls.diagnostics.push(translate(messages.superclassCycle, {NAME: cls.name, PARENT: cls.superclass}));
            resolved.add(cls);
            return;
        }
        // The board reads the class text from the top, so a subclass above its superclass fails there (NameError)
        if (classes.indexOf(parent) > classes.indexOf(cls)) {
            cls.diagnostics.push(translate(messages.superclassOrder, {PARENT: parent.name, NAME: cls.name}));
        }
        resolve(parent, chain.concat(cls));
        // an instance method and a class method may share a name
        const keyOf = m => `${m.static ? 'self.' : ''}${m.name}`;
        // a method this class redefines as private or hidden is not inherited either
        const names = new Set(own.get(cls).methods.map(keyOf).concat(cls.hiddenMethods || []));
        cls.methods = own.get(cls).methods.concat(parent.methods.filter(m => !names.has(keyOf(m))));
        if (!cls.ctor) cls.ctor = parent.ctor;
        resolved.add(cls);
    };
    classes.forEach(cls => resolve(cls, []));
};
