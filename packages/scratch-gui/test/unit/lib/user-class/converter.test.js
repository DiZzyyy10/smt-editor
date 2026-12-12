import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import {buildRegistry} from '../../../../src/lib/user-class/registry';

const param = (name, kind = 'req', def = null) => ({name, kind, default: def});
const method = (name, kind, params = [], extra = {}) => Object.assign({
    name, params, kind, static: false
}, extra);

const classes = [
    {
        name: 'Counter', diagnostics: [], ctor: {params: [param('start')]},
        methods: [
            method('add', 'command', [param('amount')]),
            method('total', 'value'),
            method('ready', 'boolean'),
            method('size', 'value')
        ]
    },
    {
        name: 'Util', diagnostics: [], ctor: null,
        methods: [method('square', 'value', [param('x')], {static: true})]
    },
    {
        name: 'Bma', diagnostics: [], ctor: {params: []},
        methods: [method('accel', 'value', [], {keys: ['x', 'y', 'z']})]
    }
];

const converterWith = registry => new RubyToBlocksConverter({runtime: {smtUserClassRegistry: registry, targets: []}}, {version: '2'});
const withClasses = () => converterWith(buildRegistry({classes, errors: [], usedBlocks: []}));

const convert = async (converter, code) => {
    await converter.targetCodeToBlocks(null, code);
    return Object.values(converter.blocks).map(b => b.opcode).filter(op => op.startsWith('userclass_'));
};

describe('Ruby converter: pasted classes', () => {
    test('a constructor, a command and a value become the blocks of their kinds', async () => {
        const converter = withClasses();
        const opcodes = await convert(converter, 'c = Counter.new(5)\nc.add(3)\nputs(c.total)');
        expect(converter.errors).toEqual([]);
        expect(opcodes.sort()).toEqual([
            'userclass_Counter__add__command',
            'userclass_Counter__initialize__new',
            'userclass_Counter__total__value'
        ]);
    });

    test('a class method has no object', async () => {
        const converter = withClasses();
        const opcodes = await convert(converter, 'puts(Util.square(3))');
        expect(converter.errors).toEqual([]);
        expect(opcodes).toEqual(['userclass_Util__square__static_value']);
    });

    test('a key of the hash a method returns becomes the key block', async () => {
        const converter = withClasses();
        const opcodes = await convert(converter, 'b = Bma.new\nputs(b.accel[:x])');
        expect(converter.errors).toEqual([]);
        expect(opcodes).toContain('userclass_Bma__accel__key');
        expect(opcodes).not.toContain('userclass_Bma__accel__value');
    });

    test('a key the method does not return is an error', async () => {
        const converter = withClasses();
        await convert(converter, 'b = Bma.new\nputs(b.accel[:w])');
        expect(converter.errors[0].text).toMatch(/accel has no key :w\.\nIts keys are: x, y, z/);
    });

    test('a method without a block says so, and lists the ones it has', async () => {
        const converter = withClasses();
        await convert(converter, 'c = Counter.new(1)\nc.nothing');
        expect(converter.errors[0].text).toMatch(/Counter has no block for nothing/);
        expect(converter.errors[0].text).toMatch(/add, total, ready, size/);
    });

    test('a method of the class wins over a generic Ruby method of the same name', async () => {
        const converter = withClasses();
        const opcodes = await convert(converter, 'c = Counter.new(1)\nputs(c.size)');
        expect(converter.errors).toEqual([]);
        expect(opcodes).toContain('userclass_Counter__size__value');
    });

    test('an object of another class does not get the method', async () => {
        const converter = withClasses();
        await convert(converter, 'b = Bma.new\nb.add(1)');
        expect(converter.errors).toHaveLength(1);
    });

    test('without any pasted class, the call is the usual "wrong instruction"', async () => {
        const converter = converterWith(buildRegistry({classes: [], errors: [], usedBlocks: []}));
        await convert(converter, 'c = Counter.new(5)');
        expect(converter.errors[0].text).toMatch(/is the wrong instruction/);
    });

    test('a project from before the registry existed converts as before', async () => {
        const converter = new RubyToBlocksConverter(null, {version: '2'});
        await converter.targetCodeToBlocks(null, 'move(10)');
        expect(converter.errors).toEqual([]);
    });
});

describe('converter order', () => {
    test('a pasted class wins over the built-in class of the same name', async () => {
        const reg = buildRegistry({
            classes: [{name: 'SHT30', diagnostics: [], ctor: {params: []}, methods: [method('read', 'command')]}],
            errors: [], usedBlocks: []
        });
        const converter = converterWith(reg);
        const opcodes = await convert(converter, 's = SHT30.new\ns.read');
        expect(converter.errors).toEqual([]);
        expect(opcodes).toContain('userclass_SHT30__read__command');
    });
});
