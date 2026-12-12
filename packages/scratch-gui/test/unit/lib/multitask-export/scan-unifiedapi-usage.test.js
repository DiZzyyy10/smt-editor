import { findUnifiedapiResourceKeys } from '../../../../src/lib/multitask-export/scan-unifiedapi-usage';

const makeTarget = (blockById, scriptIds) => ({
    isStage: false,
    comments: {},
    variables: {},
    blocks: {
        getScripts: () => scriptIds,
        getBlock: id => blockById[id],
        getInputs: block => block.inputs || {}
    }
});

const hat = (id, nextId) => ({
    id,
    opcode: 'event_whenflagclicked',
    next: nextId,
    x: 0,
    y: 0,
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

const gpioWrite = (id, pinBlockId, nextId = null) => ({
    id,
    opcode: 'unifiedapi_gpio_write',
    next: nextId,
    fields: {},
    inputs: { PIN: { block: pinBlockId } }
});

const stub = (id, opcode, nextId = null) => ({ id, opcode, next: nextId, fields: {}, inputs: {} });

describe('findUnifiedapiResourceKeys', () => {
    test('detects a resource referenced by only an action opcode, with no init call in the same script', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'write1'),
                write1: gpioWrite('write1', 'pin5'),
                pin5: numLiteral('pin5', 5)
            },
            ['hat1']
        );

        expect(findUnifiedapiResourceKeys(target, 'hat1')).toEqual(new Set(['gpio5']));
    });

    test('skips a non-literal PIN input gracefully instead of crashing or guessing', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'write1'),
                write1: gpioWrite('write1', 'var1'),
                var1: {
                    id: 'var1',
                    opcode: 'data_variable',
                    fields: { VARIABLE: { id: 'v', name: 'v' } },
                    inputs: {}
                }
            },
            ['hat1']
        );

        expect(findUnifiedapiResourceKeys(target, 'hat1')).toEqual(new Set());
    });

    test('detects constant-key singleton resources (i2c/spi) regardless of pin', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'i2cwrite1'),
                i2cwrite1: stub('i2cwrite1', 'unifiedapi_i2c_write', 'spiwrite1'),
                spiwrite1: stub('spiwrite1', 'unifiedapi_spi_write')
            },
            ['hat1']
        );

        expect(findUnifiedapiResourceKeys(target, 'hat1')).toEqual(new Set(['i2c', 'spi']));
    });

    test('detects an init opcode the same way as an action opcode', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', 'init1'),
                init1: {
                    id: 'init1',
                    opcode: 'unifiedapi_gpio_init',
                    next: null,
                    fields: { DIRECTION: { value: 'GPIO::OUT' } },
                    inputs: { PIN: { block: 'pin7' } }
                },
                pin7: numLiteral('pin7', 7)
            },
            ['hat1']
        );

        expect(findUnifiedapiResourceKeys(target, 'hat1')).toEqual(new Set(['gpio7']));
    });

    test('returns an empty set for a script that uses no unifiedapi_* opcodes', () => {
        const target = makeTarget(
            {
                hat1: hat('hat1', null)
            },
            ['hat1']
        );

        expect(findUnifiedapiResourceKeys(target, 'hat1')).toEqual(new Set());
    });
});
