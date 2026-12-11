import { buildMultitaskFiles } from '../../../../src/lib/multitask-export/build-task-files';

const makeTarget = (blockById, scriptIds, variableIds, isStage = false) => ({
    isStage,
    comments: {},
    variables: Object.fromEntries(
        variableIds.map(id => [id, { id, name: id, type: '' }])
    ),
    blocks: {
        getScripts: () => scriptIds,
        getBlock: id => blockById[id],
        getInputs: block => block.inputs || {}
    }
});

const hat = (id, nextId, x = 0, y = 0) => ({
    id,
    opcode: 'event_whenflagclicked',
    next: nextId,
    x,
    y,
    fields: {},
    inputs: {}
});

const numLiteral = (id, value) => ({
    id,
    opcode: 'math_number',
    fields: { NUM: { value: String(value) } },
    inputs: {},
    shadow: true
});

const setVar = (id, variableId, valueBlockId, nextId = null) => ({
    id,
    opcode: 'data_setvariableto',
    next: nextId,
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: { VALUE: { block: valueBlockId } }
});

const changeVar = (id, variableId, valueBlockId, nextId = null) => ({
    id,
    opcode: 'data_changevariableby',
    next: nextId,
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: { VALUE: { block: valueBlockId } }
});

const emptyStage = makeTarget({}, [], [], true);
const OPTIONS = { version: '2', requires: [], withSpriteNew: false };

describe('buildMultitaskFiles', () => {
    test('two scripts declaring the same value hoist to init.rb exactly once, no conflict', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'count', 'num1'),
                num1: numLiteral('num1', 0),

                hat2: hat('hat2', 'set2', 0, 100),
                set2: setVar('set2', 'count', 'num2'),
                num2: numLiteral('num2', 0)
            },
            ['hat1', 'hat2'],
            ['count']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect(files['init.rb']).toContain('$count = 0');

        // exactly once, not once per script
        expect((files['init.rb'].match(/\$count = 0/g) || []).length).toBe(1);
        expect(files['task_01.rb']).not.toContain('$count = 0');
        expect(files['task_02.rb']).not.toContain('$count = 0');

        // The flag-clicked hat itself is stripped from every task file --
        // each file is its own independently-executing mruby/c Task
        // (started by the board's `execute` command, no physical flag
        // exists), so the hat wrapper is redundant bookkeeping once the
        // file split has already happened, and dropping it means the board
        // never needs when_flag_clicked/self.when to exist at all.
        expect(files['task_01.rb']).not.toContain('when_flag_clicked');
        expect(files['task_01.rb']).not.toContain('self.when(');
        expect(files['task_02.rb']).not.toContain('when_flag_clicked');
        expect(files['task_02.rb']).not.toContain('self.when(');
    });

    test('two scripts declaring different values produce a conflict and are left in place', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'count', 'num1'),
                num1: numLiteral('num1', 0),

                hat2: hat('hat2', 'set2', 0, 100),
                set2: setVar('set2', 'count', 'num2'),
                num2: numLiteral('num2', 5)
            },
            ['hat1', 'hat2'],
            ['count']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toHaveLength(1);
        expect(conflicts[0].variableId).toBe('count');
        expect(files['init.rb']).toBeUndefined();

        expect(files['task_01.rb']).toContain('$count = 0');
        expect(files['task_02.rb']).toContain('$count = 5');
    });

    test('a variable declared in one script and only changed in another is promoted but not hoisted', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'count', 'num1'),
                num1: numLiteral('num1', 0),

                hat2: hat('hat2', 'change1', 0, 100),
                change1: changeVar('change1', 'count', 'num2'),
                num2: numLiteral('num2', 1)
            },
            ['hat1', 'hat2'],
            ['count']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect(files['init.rb']).toBeUndefined();

        expect(files['task_01.rb']).toContain('$count = 0');
        expect(files['task_01.rb']).not.toContain('@count');
        expect(files['task_02.rb']).toContain('$count += 1');
        expect(files['task_02.rb']).not.toContain('@count');
    });

    test('a variable used in only one script is left alone entirely', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'solo', 'num1'),
                num1: numLiteral('num1', 7)
            },
            ['hat1'],
            ['solo']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        // nothing to hoist -- init.rb is omitted entirely (see next test)
        expect(files['init.rb']).toBeUndefined();
        expect(files['task_01.rb']).toContain('@solo = 7');
        expect(files['task_01.rb']).not.toContain('$solo');
    });

    test('a task file is exactly the hat body, with no when_flag_clicked wrapper at all', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'solo', 'num1'),
                num1: numLiteral('num1', 7)
            },
            ['hat1'],
            ['solo']
        );

        const { files } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(files['task_01.rb']).toBe('@solo = 7\n');
    });

    test('a project with nothing to hoist omits init.rb entirely rather than sending an empty file', () => {
        // No shared variables, no stage code, no hardware requires -- the
        // most common case (a simple single-script project). The real
        // compile server rejects an empty file outright ("no source code
        // found"), so init.rb must not appear in `files` at all here.
        const sprite = makeTarget(
            { hat1: hat('hat1', null, 0, 0) },
            ['hat1'],
            []
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect(Object.prototype.hasOwnProperty.call(files, 'init.rb')).toBe(false);
        expect(Object.keys(files)).toEqual(['task_01.rb']);
    });
});
