import RubyGenerator from '../../../../src/lib/ruby-generator'
import {
    sortedTopBlockIds,
    findVariableReferences,
    findDeclaration,
    promotedVariableIds
} from '../../../../src/lib/multitask-export/scan-variable-usage';

const makeTarget = (blocksById, scriptIds, variableIds) => ({
    isStage: false,
    comments: {},
    variables: Object.fromEntries(
        variableIds.map(id => [id, { id, name: id, type: '' }])
    ),
    blocks: {
        getScripts: () => scriptIds,
        getBlock: id => blocksById[id]
    }
});

const hat = (id, nextId, x = 0, y = 0) => ({
    id, opcode: 'event_whenflagclicked', next: nextId, x, y, fields: {}, inputs: {}
});

const setVar = (id, variableId, nextId = null) => ({
    id,
    opcode: 'data_setvariableto',
    next: nextId,
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: {}
});

describe('findVariableReferences', () => {
    test('finds a variable set inside one script', () => {
        const target = makeTarget(
            { hat1: hat('hat1', 'set1'), set1: setVar('set1', 'count') },
            ['hat1'],
            ['count']
        )
        expect([...findVariableReferences(target, 'hat1')]).toEqual(['count']);
    })
})

describe('findVariableReferences with a genuinely Stage-owned variable', () => {
    // A variable can be Stage-owned for real (a Scratch "for all sprites"
    // variable, or one a user wrote as `$name` directly in Ruby -- the
    // converter puts that on the Stage, not the sprite). RubyGenerator.
    // variableName() already has a fallback for this (ruby-generator/
    // index.js); findVariableReferences must resolve the same way, or a
    // shared global variable becomes invisible to promotion/hoisting and
    // build-task-files.js silently produces an empty init.rb.
    const makeSpriteWithStageVariable = (blocksById, scriptIds, stageVariableIds) => {
        const stageTarget = {
            isStage: true,
            variables: Object.fromEntries(
                stageVariableIds.map(id => [id, { id, name: id, type: '' }])
            )
        };
        return {
            isStage: false,
            comments: {},
            variables: {}, // sprite owns none of its own
            runtime: { getTargetForStage: () => stageTarget },
            blocks: {
                getScripts: () => scriptIds,
                getBlock: id => blocksById[id]
            }
        };
    };

    test('finds a variable set inside a script even though it only exists on the Stage', () => {
        const sprite = makeSpriteWithStageVariable(
            { hat1: hat('hat1', 'set1'), set1: setVar('set1', 'count') },
            ['hat1'],
            ['count']
        );
        expect([...findVariableReferences(sprite, 'hat1')]).toEqual(['count']);
    });

    test('promotes a Stage-owned variable referenced by 2+ scripts', () => {
        const sprite = makeSpriteWithStageVariable(
            {
                hat1: hat('hat1', 'set1'), set1: setVar('set1', 'count'),
                hat2: hat('hat2', 'set2'), set2: setVar('set2', 'count')
            },
            ['hat1', 'hat2'],
            ['count']
        );
        const promoted = promotedVariableIds(sprite, ['hat1', 'hat2']);
        expect(promoted.has('count')).toBe(true);
    });
});

describe('promotedVariableIds', () => {
    test('only promotes variables referenced by 2+ scripts', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'set1'), set1: setVar('set1', 'count'),
                hat2: hat('hat2', 'set2'), set2: setVar('set2', 'count'),
                hat3: hat('hat3', 'set3'), set3: setVar('set3', 'onlyHere'),
            },
            ['hat1', 'hat2', 'hat3'],
            ['count', 'onlyHere']
        );
        const promoted = promotedVariableIds(target, ['hat1', 'hat2', 'hat3']);
        expect(promoted.has('count')).toBe(true);
        expect(promoted.has('onlyHere')).toBe(false);
    });
});

describe('findDeclaration', () => {
    test('finds the first unconditional set-to for a variable', () => {
        const target = makeTarget(
            { hat1: hat('hat1', 'set1'), set1: setVar('set1', 'count') },
            ['hat1'],
            ['count']
        );
        expect(findDeclaration(target, 'hat1', 'count').id).toBe('set1');
    });

    test('returns null when the set-to is inside an if block', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'if1'),
                if1: {
                    id: 'if1', opcode: 'control_if', next: null, fields: {},
                    inputs: { SUBSTACK: { name: 'SUBSTACK', block: 'set1', shadow: null } }
                },
                set1: setVar('set1', 'count')
            },
            ['hat1'],
            ['count']
        );
        expect(findDeclaration(target, 'hat1', 'count')).toBeNull();
    });

    test('walks past an earlier unrelated statement to find the set-to', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'move1'),
                move1: { id: 'move1', opcode: 'motion_movesteps', next: 'set1', fields: {}, inputs: {} },
                set1: setVar('set1', 'count')
            },
            ['hat1'],
            ['count']
        );
        expect(findDeclaration(target, 'hat1', 'count').id).toBe('set1');
    });
});
