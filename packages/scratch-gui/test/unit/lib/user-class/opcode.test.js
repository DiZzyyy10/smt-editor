import {
    CONSTRUCTOR,
    PREFIX,
    SUFFIXES,
    buildOpcode,
    classNameProblem,
    extensionOpcode,
    isUserClassOpcode,
    parseOpcode,
    suffixFor
} from '../../../../src/lib/user-class/model/opcode';

describe('user-class opcode', () => {
    test('every suffix is read back as what it was built from', () => {
        Object.keys(SUFFIXES).forEach(suffix => {
            const parsed = parseOpcode(buildOpcode('Counter', 'add', suffix));
            expect(parsed).toMatchObject(Object.assign({className: 'Counter', member: 'add', suffix}, SUFFIXES[suffix]));
        });
    });

    test('the opcode starts with the extension id so the extension can be found from it', () => {
        expect(PREFIX).toBe('userclass_');
        expect(buildOpcode('Counter', 'add', 'command').split('_')[0]).toBe('userclass');
    });

    test('a class inside a module keeps its namespace', () => {
        expect(parseOpcode(buildOpcode('Shapes::Square', 'area', 'value'))).toMatchObject({
            className: 'Shapes::Square', member: 'area', suffix: 'value'
        });
    });

    test('a method name that looks like part of the scheme is read back whole', () => {
        const opcode = buildOpcode('Sensor', 'read__value', 'command');
        expect(parseOpcode(opcode)).toMatchObject({className: 'Sensor', member: 'read__value', suffix: 'command'});
    });

    test('names that used to run together give different opcodes', () => {
        const a = buildOpcode('My_Class', 'go_now', 'command');
        const b = buildOpcode('My', 'Class_go_now', 'command');
        expect(a).not.toBe(b);
        expect(parseOpcode(a)).toMatchObject({className: 'My_Class', member: 'go_now'});
        expect(parseOpcode(b)).toMatchObject({className: 'My', member: 'Class_go_now'});
    });

    test('an instance method called self_check and a class method called check are different blocks', () => {
        const instance = buildOpcode('T', 'self_check', suffixFor('call', 'command', false));
        const klass = buildOpcode('T', 'check', suffixFor('call', 'command', true));
        expect(instance).not.toBe(klass);
        expect(parseOpcode(instance).static).toBe(false);
        expect(parseOpcode(klass).static).toBe(true);
    });

    test('suffixFor', () => {
        expect(suffixFor('new', 'command')).toBe('new');
        expect(suffixFor('key', 'value')).toBe('key');
        expect(suffixFor('call', 'boolean')).toBe('boolean');
        expect(suffixFor('call', 'value', true)).toBe('static_value');
    });

    test('the shape of a block is part of its opcode', () => {
        expect(buildOpcode('C', 'read', suffixFor('call', 'command'))).not.toBe(
            buildOpcode('C', 'read', suffixFor('call', 'value'))
        );
    });

    test('opcodes of other blocks, and opcodes from an older scheme, are not read', () => {
        expect(parseOpcode('unifiedapi_i2c_init')).toBeNull();
        expect(parseOpcode('userclass_Counter_add')).toBeNull();
        expect(parseOpcode('userclass_Counter__add')).toBeNull();
        expect(parseOpcode(undefined)).toBeNull();
        expect(parseOpcode(null)).toBeNull();
    });

    test('isUserClassOpcode accepts any opcode of the family', () => {
        expect(isUserClassOpcode('userclass_Counter__add__command')).toBe(true);
        expect(isUserClassOpcode('userclass_Counter_add')).toBe(true);
        expect(isUserClassOpcode('unifiedapi_gpio_init')).toBe(false);
        expect(isUserClassOpcode(undefined)).toBe(false);
    });

    test('extensionOpcode drops the extension id', () => {
        expect(extensionOpcode(buildOpcode('Counter', CONSTRUCTOR, 'new'))).toBe('Counter__initialize__new');
    });

    test('classNameProblem names the two shapes the scheme cannot carry', () => {
        expect(classNameProblem('Counter')).toBeNull();
        expect(classNameProblem('My_Class')).toBeNull();
        expect(classNameProblem('Shapes::Square')).toBeNull();
        expect(classNameProblem('Foo__Bar')).toMatch(/__/);
        expect(classNameProblem('Foo_')).toMatch(/__/);
    });
});
