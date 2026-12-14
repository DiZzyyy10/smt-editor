import {blockSpecsFor, ghostSpecFor} from '../../../../src/lib/user-class/model/block-specs';
import {defaultObjectName, isOptionsParam, slotDefault, usableParams} from '../../../../src/lib/user-class/model/params';

const param = (name, kind = 'req', def = null) => ({name, kind, default: def});

const counter = {
    name: 'Counter',
    ctor: {params: [param('start')]},
    methods: [
        {name: 'add', params: [param('amount')], kind: 'command', static: false},
        {name: 'total', params: [], kind: 'value', static: false}
    ]
};

describe('blockSpecsFor', () => {
    test('a class gets its constructor first, then one block per method', () => {
        const specs = blockSpecsFor(counter);
        expect(specs.map(s => s.opcode)).toEqual([
            'userclass_Counter__initialize__new',
            'userclass_Counter__add__command',
            'userclass_Counter__total__value'
        ]);
        expect(specs.map(s => s.extensionOpcode)).toEqual([
            'Counter__initialize__new', 'Counter__add__command', 'Counter__total__value'
        ]);
    });

    test('labels and inputs', () => {
        const [ctor, add, total] = blockSpecsFor(counter);
        expect(ctor.text).toBe('[OBJ] = Counter.new start [P_start]');
        expect(ctor.args).toEqual({OBJ: {default: 'counter', type: 'string'}, P_start: {default: '', type: 'string'}});
        expect(add.text).toBe('[OBJ].add amount [P_amount]');
        expect(total.text).toBe('[OBJ].total');
        expect(total.args).toEqual({OBJ: {default: 'counter', type: 'string'}});
        expect(total.shape).toBe('value');
    });

    test('a @note goes in front of the normal name', () => {
        const [ctor, read, key] = blockSpecsFor({
            name: 'Imu',
            ctor: {params: [], note: '準備する'},
            methods: [{name: 'accel', params: [], kind: 'value', static: false, keys: ['x'], note: '加速度'}]
        });
        expect(ctor.text).toBe('準備する: [OBJ] = Imu.new');
        expect(read.text).toBe('加速度: [OBJ].accel');
        expect(key.text).toBe('加速度: [OBJ].accel [KEY]');
        expect(read.opcode).toBe('userclass_Imu__accel__value');
    });

    test('a @note cannot make a slot', () => {
        const text = note => blockSpecsFor({
            name: 'A', ctor: null, methods: [{name: 'b', params: [], kind: 'value', static: false, note}]
        })[1].text;
        expect(text('温度 [OBJ]')).toBe('温度 ［OBJ］: [OBJ].b');
        expect(text('50%10 %{BKY_X} 100%')).toBe('50％10 ％{BKY_X} 100%: [OBJ].b');
    });

    test('a class method has no object slot', () => {
        const cls = {name: 'Util', ctor: null, methods: [
            {name: 'square', params: [param('x')], kind: 'value', static: true}
        ]};
        const square = blockSpecsFor(cls).find(s => s.member === 'square');
        expect(square.opcode).toBe('userclass_Util__square__static_value');
        expect(square.text).toBe('Util.square x [P_x]');
        expect(square.args).toEqual({P_x: {default: '', type: 'string'}});
        expect(square.static).toBe(true);
    });

    test('a setter reads as the assignment it prints', () => {
        const cls = {name: 'Led', ctor: null, methods: [
            {name: 'level=', params: [param('value')], kind: 'command', static: false}
        ]};
        const setter = blockSpecsFor(cls).find(s => s.member === 'level=');
        expect(setter.setter).toBe(true);
        expect(setter.text).toBe('[OBJ].level = [P_value]');
    });

    test('a value method that returns a hash with known keys also gets a key block', () => {
        const cls = {name: 'Bma456', ctor: null, methods: [
            {name: 'accel', params: [], kind: 'value', static: false, keys: ['x', 'y', 'z']}
        ]};
        const key = blockSpecsFor(cls).find(s => s.role === 'key');
        expect(key.opcode).toBe('userclass_Bma456__accel__key');
        expect(key.args.KEY).toEqual({default: 'x', type: 'string', menu: 'Bma456_accel_keys'});
        expect(key.menu).toEqual({name: 'Bma456_accel_keys', items: ['x', 'y', 'z']});
        expect(key.text).toBe('[OBJ].accel [KEY]');
    });

    test('no key block for a method that is not a value, or for a class method', () => {
        const cls = {name: 'A', ctor: null, methods: [
            {name: 'a', params: [], kind: 'command', static: false, keys: ['x']},
            {name: 'b', params: [], kind: 'value', static: true, keys: ['x']}
        ]};
        expect(blockSpecsFor(cls).filter(s => s.role === 'key')).toEqual([]);
    });

    test('splat and block parameters get no slot; a parameter without a default starts empty', () => {
        const cls = {name: 'Bmp', ctor: {params: [param('i2c'), param('rest', 'rest'), param('blk', 'block')]}, methods: []};
        const [ctor] = blockSpecsFor(cls);
        expect(ctor.params.map(p => p.name)).toEqual(['i2c']);
        expect(ctor.args.P_i2c).toEqual({default: '', type: 'string'});
    });

    test('keyword parameters and defaults', () => {
        const cls = {name: 'Dev', ctor: {params: [param('i2c'), param('address', 'key', 'ADDR'), param('options', 'opt', '{}')]}, methods: []};
        const [ctor] = blockSpecsFor(cls);
        expect(ctor.text).toBe('[OBJ] = Dev.new i2c [P_i2c] address: [P_address] options [P_options]');
        expect(ctor.args.P_address).toEqual({default: 'ADDR', type: 'string'});
        expect(ctor.args.P_options).toEqual({default: '', type: 'string'});
    });

    test('a spec is plain data', () => {
        blockSpecsFor(counter).forEach(spec => {
            expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
        });
    });
});

describe('ghostSpecFor', () => {
    test('a method call keeps the inputs the stored block has', () => {
        const ghost = ghostSpecFor('userclass_Counter__add__command', ['OBJ', 'P_amount']);
        expect(ghost).toMatchObject({ghost: true, className: 'Counter', member: 'add', shape: 'command', role: 'call'});
        expect(ghost.text).toBe('⚠ [OBJ].add [P_amount]');
        expect(ghost.args).toEqual({OBJ: {default: '', type: 'string'}, P_amount: {default: '', type: 'string'}});
        expect(ghost.extensionOpcode).toBe('Counter__add__command');
    });

    test('a constructor, a class method and a key block', () => {
        expect(ghostSpecFor('userclass_Counter__initialize__new', ['OBJ', 'P_start']).text)
            .toBe('⚠ [OBJ] = Counter.new [P_start]');
        const klass = ghostSpecFor('userclass_Util__square__static_value', ['P_x']);
        expect(klass.text).toBe('⚠ Util.square [P_x]');
        expect(klass.args).toEqual({P_x: {default: '', type: 'string'}});
        const key = ghostSpecFor('userclass_Bma456__accel__key', ['OBJ', 'KEY']);
        expect(key.text).toBe('⚠ [OBJ].accel [KEY]');
        expect(key.args.KEY).toEqual({default: '', type: 'string'});
    });

    test('the shape comes from the opcode', () => {
        expect(ghostSpecFor('userclass_A__ok__boolean', ['OBJ']).shape).toBe('boolean');
        expect(ghostSpecFor('userclass_A__get__value', ['OBJ']).shape).toBe('value');
    });

    test('anything that is not a pasted-class opcode has no ghost', () => {
        expect(ghostSpecFor('unifiedapi_i2c_init', [])).toBeNull();
        expect(ghostSpecFor('userclass_Counter_add', ['OBJ'])).toBeNull();
    });
});

describe('params', () => {
    test('usableParams drops splat and block parameters', () => {
        expect(usableParams([param('a'), param('b', 'rest'), param('c', 'key'), param('d', 'block'), param('e', 'keyrest')])
            .map(p => p.name)).toEqual(['a', 'c']);
    });

    test('options = {} is recognised', () => {
        expect(isOptionsParam(param('o', 'opt', '{}'))).toBe(true);
        expect(isOptionsParam(param('o', 'opt', '{ }'))).toBe(false);
        expect(isOptionsParam(param('o', 'key', '{}'))).toBe(false);
        expect(slotDefault(param('o', 'opt', '{}'))).toBe('');
    });

    test('the object starts with the class name written as a variable', () => {
        expect(defaultObjectName('BMP280')).toBe('bmp280');
        expect(defaultObjectName('MathUtil')).toBe('math_util');
        expect(defaultObjectName('AQM0802A')).toBe('aqm0802a');
        expect(defaultObjectName('IMU9DOF')).toBe('imu9dof');
        expect(defaultObjectName('Shapes::Square')).toBe('square');
    });
});
