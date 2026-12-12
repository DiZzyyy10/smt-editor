import {buildRegistry} from '../../../../src/lib/user-class/registry';
import {warningLabels} from '../../../../src/lib/user-class/model/palette';

// all the label lines of a palette as one text, so a warning cut into lines can be looked for as a whole
const labelText = registry => registry.palette.filter(e => e.type === 'label').map(e => e.text).join(' ')
    .replace(/\s+/g, ' ');

const param = (name, kind = 'req') => ({name, kind, default: null});

const counter = (extra = {}) => Object.assign({
    name: 'Counter',
    diagnostics: [],
    ctor: {params: [param('start')]},
    methods: [
        {name: 'add', params: [param('amount')], kind: 'command', static: false},
        {name: 'total', params: [], kind: 'value', static: false}
    ]
}, extra);

const used = (opcode, inputs = ['OBJ']) => ({opcode, inputs});

describe('buildRegistry', () => {
    test('every block of every class is defined by its full opcode', () => {
        const registry = buildRegistry({classes: [counter()], errors: [], usedBlocks: []});
        expect(Object.keys(registry.specs)).toEqual([
            'userclass_Counter__initialize__new',
            'userclass_Counter__add__command',
            'userclass_Counter__total__value'
        ]);
        expect(registry.ghosts).toEqual({});
        expect(registry.stale).toEqual([]);
    });

    test('the palette lists errors, then each class with its warnings and blocks', () => {
        const registry = buildRegistry({
            classes: [counter({diagnostics: ['attr_writer :w does not exist in mruby/c on the board; use attr_accessor']})],
            errors: [{line: 7, message: 'unexpected end'}],
            usedBlocks: []
        });
        const shown = registry.palette.map(e => (e.type === 'label' ? e.text : e.spec.text));
        expect(shown).toEqual([
            '⚠ line 7: unexpected end',
            'Counter',
            ...warningLabels('attr_writer :w does not exist in mruby/c on the board; use attr_accessor').map(e => e.text),
            '[OBJ] = Counter.new start [P_start]',
            '[OBJ].add amount [P_amount]',
            '[OBJ].total'
        ]);
    });

    test('only the first four errors and the first four warnings of a class are shown', () => {
        const errors = [1, 2, 3, 4, 5, 6].map(line => ({line, message: 'bad'}));
        const registry = buildRegistry({classes: [counter({diagnostics: ['a', 'b', 'c', 'd', 'e']})], errors, usedBlocks: []});
        const labels = registry.palette.filter(e => e.type === 'label').map(e => e.text);
        expect(labels.filter(t => t.startsWith('⚠ line'))).toHaveLength(4);
        expect(labels.filter(t => /^⚠ [a-e]$/.test(t))).toHaveLength(4);
    });

    describe('blocks the class text no longer defines', () => {
        test('are ghosts: defined, hidden from the palette by the extension, last in the palette', () => {
            const registry = buildRegistry({
                classes: [counter()],
                errors: [],
                usedBlocks: [used('userclass_Counter__reset__command', ['OBJ', 'P_to'])]
            });
            const ghost = registry.ghosts.userclass_Counter__reset__command;
            expect(ghost).toMatchObject({ghost: true, shape: 'command', text: '⚠ [OBJ].reset [P_to]'});
            expect(registry.palette[registry.palette.length - 1]).toEqual({type: 'block', spec: ghost});
        });

        test('a method whose shape changed leaves the old shape behind as a ghost', () => {
            // the project holds `total` as a command block; the class now says it is a value
            const registry = buildRegistry({
                classes: [counter()], errors: [], usedBlocks: [used('userclass_Counter__total__command')]
            });
            expect(registry.ghosts.userclass_Counter__total__command.shape).toBe('command');
            expect(registry.specs.userclass_Counter__total__value.shape).toBe('value');
        });

        test('use the inputs of every stored block of the same opcode', () => {
            const registry = buildRegistry({
                classes: [], errors: [], usedBlocks: [
                    used('userclass_Gone__go__command', ['OBJ', 'P_a']),
                    used('userclass_Gone__go__command', ['OBJ', 'P_a', 'P_b'])
                ]
            });
            expect(registry.ghosts.userclass_Gone__go__command.params.map(p => p.name)).toEqual(['a', 'b']);
        });

        test('an opcode that cannot be read is not turned into a ghost', () => {
            const registry = buildRegistry({classes: [], errors: [], usedBlocks: [used('userclass_Counter_add')]});
            expect(registry.ghosts).toEqual({});
        });

        test('other extensions\' blocks are ignored', () => {
            const registry = buildRegistry({classes: [], errors: [], usedBlocks: [used('unifiedapi_i2c_init')]});
            expect(registry.ghosts).toEqual({});
        });
    });

    describe('blocks whose method changed its parameters', () => {
        test('a block with an unchanged method is not reported', () => {
            const registry = buildRegistry({
                classes: [counter()], errors: [],
                usedBlocks: [used('userclass_Counter__add__command', ['OBJ', 'P_amount'])]
            });
            expect(registry.stale).toEqual([]);
        });

        test('a renamed parameter: the old value is lost and a new slot is blank', () => {
            const renamed = counter({methods: [
                {name: 'add', params: [param('n')], kind: 'command', static: false}
            ]});
            const registry = buildRegistry({
                classes: [renamed], errors: [],
                usedBlocks: [used('userclass_Counter__add__command', ['OBJ', 'P_amount'])]
            });
            expect(registry.stale).toEqual([
                {opcode: 'userclass_Counter__add__command', blocks: 1, lost: ['amount'], blank: ['n']}
            ]);
            expect(labelText(registry)).toContain('⚠ Counter.add: 1 block(s) still have the old parameters');
        });

        test('a parameter added to the method', () => {
            const more = counter({methods: [
                {name: 'add', params: [param('amount'), param('times')], kind: 'command', static: false}
            ]});
            const registry = buildRegistry({
                classes: [more], errors: [],
                usedBlocks: [
                    used('userclass_Counter__add__command', ['OBJ', 'P_amount']),
                    used('userclass_Counter__add__command', ['OBJ', 'P_amount'])
                ]
            });
            expect(registry.stale[0]).toMatchObject({blocks: 2, lost: [], blank: ['times']});
            expect(labelText(registry)).toContain('2 block(s) still have the old parameters');
        });

        test('the constructor is reported as new', () => {
            const registry = buildRegistry({
                classes: [counter()], errors: [],
                usedBlocks: [used('userclass_Counter__initialize__new', ['OBJ'])]
            });
            expect(registry.palette.some(e => e.type === 'label' && e.text.startsWith('⚠ Counter.new:'))).toBe(true);
        });
    });

    test('a long list of warnings says how many it left out', () => {
        const registry = buildRegistry({
            classes: [counter({diagnostics: ['a', 'b', 'c', 'd', 'e', 'f']})], errors: [], usedBlocks: []
        });
        const labels = registry.palette.filter(e => e.type === 'label').map(e => e.text);
        expect(labels).toContain('⚠ d');
        expect(labels).not.toContain('⚠ e');
        expect(labels).toContain('⚠ ...and 2 more');
    });

    test('the signature changes when, and only when, the palette changes', () => {
        const a = buildRegistry({classes: [counter()], errors: [], usedBlocks: []});
        const same = buildRegistry({classes: [counter()], errors: [], usedBlocks: []});
        const edited = buildRegistry({
            classes: [counter({methods: [{name: 'add', params: [], kind: 'command', static: false}]})],
            errors: [], usedBlocks: []
        });
        expect(same.signature).toBe(a.signature);
        expect(edited.signature).not.toBe(a.signature);
    });
});

describe('warningLabels', () => {
    test('a short warning is one label that starts with the warning sign', () => {
        expect(warningLabels('line 7: unexpected end')).toEqual([{type: 'label', text: '⚠ line 7: unexpected end'}]);
    });

    test('a long warning is cut into lines that fit the flyout, the later ones indented', () => {
        const text = 'line 2: @@count (class variable) is not in mruby/c; use an instance variable instead';
        const labels = warningLabels(text);
        expect(labels.length).toBeGreaterThan(1);
        labels.forEach(l => expect(l.text.length).toBeLessThanOrEqual(38));
        expect(labels[0].text.startsWith('⚠ ')).toBe(true);
        expect(labels[1].text.startsWith('  ')).toBe(true);
        expect(labels.map(l => l.text).join(' ').replace(/[⚠\s]+/g, ' ').trim()).toBe(text);
    });

    test('a word longer than a line is kept whole', () => {
        const labels = warningLabels('x ' + 'a'.repeat(50));
        expect(labels.map(l => l.text).join(' ')).toContain('a'.repeat(50));
    });
});

