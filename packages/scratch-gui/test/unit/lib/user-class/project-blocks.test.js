import {usedBlocks, variableClasses} from '../../../../src/lib/user-class/project-blocks';

const newOpcode = className => `userclass_${className}__initialize__new`;

const target = (blocks, extra = {}) => Object.assign({isStage: false, variables: {}, blocks: {_blocks: blocks}}, extra);

const text = (id, value) => ({id, opcode: 'text', shadow: true, fields: {TEXT: {name: 'TEXT', value}}, inputs: {}});
const variable = (id, name, varId) => ({
    id, opcode: 'data_variable', shadow: false, fields: {VARIABLE: {name: 'VARIABLE', value: name, id: varId}}, inputs: {}
});
const newBlock = (id, className, objChildId) => ({
    id, opcode: newOpcode(className), shadow: false, fields: {}, inputs: {OBJ: {name: 'OBJ', block: objChildId}}
});

describe('usedBlocks', () => {
    test('lists the pasted-class blocks of every target with the names of their inputs', () => {
        const sprite = target({
            a: {id: 'a', opcode: 'userclass_Counter__add__command', inputs: {OBJ: {}, P_amount: {}}},
            b: {id: 'b', opcode: 'looks_say', inputs: {MESSAGE: {}}},
            s: {id: 's', opcode: 'userclass_Counter__add__command', shadow: true, inputs: {}}
        });
        const stage = target({c: {id: 'c', opcode: 'userclass_Counter__initialize__new', inputs: {OBJ: {}}}}, {isStage: true});
        expect(usedBlocks([stage, sprite])).toEqual([
            {opcode: 'userclass_Counter__initialize__new', inputs: ['OBJ']},
            {opcode: 'userclass_Counter__add__command', inputs: ['OBJ', 'P_amount']}
        ]);
    });

    test('a target without blocks is fine', () => {
        expect(usedBlocks([{}, {blocks: {}}])).toEqual([]);
    });
});

describe('variableClasses', () => {
    const globalVar = {id1: {name: 'counter'}};

    test('a variable made by a constructor block holds that class', () => {
        const sprite = target({n: newBlock('n', 'Counter', 'v'), v: variable('v', 'counter', 'id1')});
        expect(variableClasses([sprite], sprite)).toEqual({counter: 'Counter'});
    });

    test('a global made in the Stage is known to a sprite', () => {
        const stage = target({n: newBlock('n', 'Counter', 'v'), v: variable('v', 'counter', 'id1')},
            {isStage: true, variables: globalVar});
        const sprite = target({});
        expect(variableClasses([stage, sprite], sprite)).toEqual({counter: 'Counter'});
    });

    test('a local variable of another sprite is not', () => {
        const stage = target({}, {isStage: true});
        const other = target({n: newBlock('n', 'Counter', 'v'), v: variable('v', 'mine', 'id9')});
        const sprite = target({});
        expect(variableClasses([stage, other, sprite], sprite)).toEqual({});
    });

    test('a constructor block with a typed name is not a variable', () => {
        const sprite = target({n: newBlock('n', 'Counter', 't'), t: text('t', 'counter')});
        expect(variableClasses([sprite], sprite)).toEqual({});
    });
});
