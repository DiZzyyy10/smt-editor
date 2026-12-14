// === SmT: 親クラスのブロックを子クラスに引き継ぐ ===
import {messages, translate} from './messages.js';

/**
 * 親クラスのメソッドとコンストラクタを子クラスに加える。
 * @param {object[]} classes - parseClassInterface の結果（直接書き換える）。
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
        // `module Shapes` の中の `< Shape` は Shapes::Shape を指す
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
        // ボードは上から順に読むので、親クラスが後にあるとエラーになる
        if (classes.indexOf(parent) > classes.indexOf(cls)) {
            cls.diagnostics.push(translate(messages.superclassOrder, {PARENT: parent.name, NAME: cls.name}));
        }
        resolve(parent, chain.concat(cls));
        // インスタンスメソッドとクラスメソッドは同じ名前でもよい
        const keyOf = m => `${m.static ? 'self.' : ''}${m.name}`;
        // 子クラスで非公開にしたメソッドは引き継がない
        const names = new Set(own.get(cls).methods.map(keyOf).concat(cls.hiddenMethods || []));
        cls.methods = own.get(cls).methods.concat(parent.methods.filter(m => !names.has(keyOf(m))));
        if (!cls.ctor) cls.ctor = parent.ctor;
        resolved.add(cls);
    };
    classes.forEach(cls => resolve(cls, []));
};
