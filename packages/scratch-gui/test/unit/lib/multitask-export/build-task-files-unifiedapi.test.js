import { buildMultitaskFiles } from '../../../../src/lib/multitask-export/build-task-files';

// unifiedapi_* は実際に本番で使われているオペコード (packages/scratch-vm/src/extensions/
// smt_unifiedapi の palette ブロックからそのまま生成される) なので、prepares_ 系
// (build-task-files-prepares.test.js) と違いダミーオペコードは使わず、実物の
// ruby-generator/smt_unifiedapi.js をそのまま経由させて検証する。

const makeTarget = (blockById, scriptIds, variableIds, isStage = false) => ({
    isStage,
    comments: {},
    variables: Object.fromEntries(variableIds.map(id => [id, { id, name: id, type: '' }])),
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
    opcode: 'math_integer',
    fields: { NUM: { value: String(value) } },
    inputs: {},
    shadow: true
});

const gpioInit = (id, pinBlockId, direction, nextId = null, x = 0, y = 0) => ({
    id,
    opcode: 'unifiedapi_gpio_init',
    next: nextId,
    x,
    y,
    fields: { DIRECTION: { value: direction } },
    inputs: { PIN: { block: pinBlockId } }
});

const gpioWrite = (id, pinBlockId, valueBlockId, nextId = null) => ({
    id,
    opcode: 'unifiedapi_gpio_write',
    next: nextId,
    fields: {},
    inputs: { PIN: { block: pinBlockId }, VALUE: { block: valueBlockId } }
});

const spiInit = (id, nextId = null) => ({
    id,
    opcode: 'unifiedapi_spi_init',
    next: nextId,
    fields: {},
    inputs: {}
});

const spiRead = (id, nextId = null) => ({
    id,
    opcode: 'unifiedapi_spi_read',
    next: nextId,
    fields: {},
    inputs: {}
});

const setVar = (id, variableId, valueBlockId, nextId = null) => ({
    id,
    opcode: 'data_setvariableto',
    next: nextId,
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: { VALUE: { block: valueBlockId } }
});

const emptyStage = makeTarget({}, [], [], true);
const OPTIONS = { version: '2', requires: [], withSpriteNew: false };

describe('buildMultitaskFiles / unifiedapi_* (real opcodes)', () => {
    test('solo usage (init + write in the same script) stays local, no $, no init.rb entry', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'init1'),
                init1: gpioInit('init1', 'pin5', 'GPIO::OUT', 'write1'),
                pin5: numLiteral('pin5', 5),
                write1: gpioWrite('write1', 'pin5b', 'val1'),
                pin5b: numLiteral('pin5b', 5),
                val1: numLiteral('val1', 1)
            },
            ['hat1'],
            []
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect(files['init.rb']).toBeUndefined();
        expect(files['task_01.rb']).toContain('gpio5 = GPIO.new( 5, GPIO::OUT )');
        expect(files['task_01.rb']).toContain('gpio5.write( 1 )');
        expect(files['task_01.rb']).not.toContain('$gpio5');
    });

    test('a resource declared in one script and only used (write, no init) in another is $-promoted', () => {
        // This is the regression case a naive "reuse the prepares_-only touchersByKey"
        // design misses entirely: script B never calls unifiedapi_gpio_init itself,
        // it only references pin 5 via unifiedapi_gpio_write -- exactly the "declare
        // once, use from elsewhere" pattern this block family's separate init/action
        // command blocks actively invite.
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'init1', 0, 0),
                init1: gpioInit('init1', 'pin5a', 'GPIO::OUT'),
                pin5a: numLiteral('pin5a', 5),

                hat2: hat('hat2', 'write1', 0, 100),
                write1: gpioWrite('write1', 'pin5b', 'val1'),
                pin5b: numLiteral('pin5b', 5),
                val1: numLiteral('val1', 1)
            },
            ['hat1', 'hat2'],
            []
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        // script A's entire content was the (now-promoted, no-longer-local) init
        // call, so its generated code is empty -- but it's a real when_flag_clicked
        // script, so it still gets its own (empty) task file, same as any other
        // empty-bodied hat script would; only a hat-less orphan stack is omitted.
        expect(Object.keys(files).sort()).toEqual(['init.rb', 'task_01.rb', 'task_02.rb']);
        expect(files['task_01.rb']).toBe('');
        expect((files['init.rb'].match(/\$gpio5 = GPIO\.new\( 5, GPIO::OUT \)/g) || []).length).toBe(1);
        expect(files['task_02.rb']).toContain('$gpio5.write( 1 )');
        expect(files['task_02.rb']).not.toContain('gpio5 = GPIO.new');
    });

    test('a pure orphan declaration chain (no hat) produces no task file of its own, and file numbering stays gap-free', () => {
        const sprite = makeTarget(
            {
                // orphan: a top-level stack with no hat at all, e.g. from a Ruby-text
                // edit where GPIO.new(...) ended up outside any when_flag_clicked block.
                orphanInit: gpioInit('orphanInit', 'pin13a', 'GPIO::OUT', null, 0, -100),
                pin13a: numLiteral('pin13a', 13),

                hat1: hat('hat1', 'write1', 0, 0),
                write1: gpioWrite('write1', 'pin13b', 'val1'),
                pin13b: numLiteral('pin13b', 13),
                val1: numLiteral('val1', 1),

                hat2: hat('hat2', 'write2', 0, 100),
                write2: gpioWrite('write2', 'pin13c', 'val2'),
                pin13c: numLiteral('pin13c', 13),
                val2: numLiteral('val2', 0)
            },
            ['orphanInit', 'hat1', 'hat2'],
            []
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        // exactly two task files (the orphan contributes none), numbered
        // sequentially with no gap even though it sorted first by position.
        expect(Object.keys(files).sort()).toEqual(['init.rb', 'task_01.rb', 'task_02.rb']);
        expect((files['init.rb'].match(/\$gpio13 = GPIO\.new\( 13, GPIO::OUT \)/g) || []).length).toBe(1);
        expect(files['task_01.rb']).toContain('$gpio13.write( 1 )');
        expect(files['task_02.rb']).toContain('$gpio13.write( 0 )');
    });

    test('a singleton resource (spi) is promoted across two real hat scripts', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'spiinit1', 0, 0),
                spiinit1: spiInit('spiinit1'),

                hat2: hat('hat2', 'setvar1', 0, 100),
                setvar1: setVar('setvar1', 'result', 'spiread1'),
                spiread1: spiRead('spiread1')
            },
            ['hat1', 'hat2'],
            ['result']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect((files['init.rb'].match(/\$spi = SPI\.new/g) || []).length).toBe(1);
        expect(files['task_02.rb']).toContain('$spi.read( 1 )');
    });
});
