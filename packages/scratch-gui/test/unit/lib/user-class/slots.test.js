// End to end: class text -> registry -> Ruby -> blocks -> Ruby, and palette blocks -> Ruby.
import {makeSpriteTarget, makeConverter, setupRubyGenerator, rubyToBlocksToRuby} from '../../helpers/ruby-roundtrip-helper';
import RubyParser from '../../../../src/lib/ruby-parser';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import {parseClassInterface} from '../../../../src/lib/user-class/parse-class-interface';
import {resolveInheritance} from '../../../../src/lib/user-class/inheritance';
import {buildRegistry} from '../../../../src/lib/user-class/registry';
import {usedBlocks} from '../../../../src/lib/user-class/project-blocks';
import {builtInClassNames, hardwareClassNames, SENSOR_CLASS_NAMES} from '../../../../src/lib/user-class/builtin-names';
import {defineUserClassGenerators} from '../../../../src/lib/ruby-generator/smt_userclass';

let prism;
beforeAll(async () => {
    prism = await RubyParser.loadPrism();
});

const DOG = `class Dog
  def initialize(name, age = 1)
    @name = name
  end
  # @return [void]
  def bark
    puts @name
  end
  # @return [Integer]
  def age
    @age
  end
end`;

const SENSOR = `class Sensor
  ADDR = 0x44
  # @param i2c [I2C] the bus
  def initialize(i2c, gain = 0x10, label = "s", address: ADDR, range: :G2)
  end
  # @return [void]
  def read
    true
  end
  # @return [void]
  # @param idate [Array<Integer>]
  def write(idate)
  end
  # @return [Float]
  attr_accessor :scale
end`;

const setup = classText => {
    const {target, stage, runtime} = makeSpriteTarget();
    runtime.targets = [stage, target];
    setupRubyGenerator();
    const result = parseClassInterface(prism.parse, classText, hardwareClassNames(RubyToBlocksConverter));
    resolveInheritance(result.classes);
    const registry = buildRegistry({classes: result.classes, errors: [], usedBlocks: usedBlocks(runtime.targets)});
    runtime.smtUserClassRegistry = registry;
    defineUserClassGenerators(RubyGenerator, registry);
    return {target, runtime, registry, diagnostics: result.classes.flatMap(c => c.diagnostics)};
};

const roundTrip = async (classText, ruby) => {
    const env = setup(classText);
    const converter = makeConverter(env.target, env.runtime, {version: 2});
    const out = await rubyToBlocksToRuby(converter, env.target, ruby);
    const blocks = Object.values(env.target.blocks._blocks);
    return {out, stray: blocks.filter(b => !b.parent && !b.topLevel).map(b => b.opcode)};
};

const firstError = async (classText, ruby) => {
    const env = setup(classText);
    const converter = makeConverter(env.target, env.runtime, {version: 2});
    expect(await converter.targetCodeToBlocks(env.target, ruby)).toBe(false);
    return converter.errors[0].text.split('\n')[0];
};

describe('slot kinds come from the class text', () => {
    test('number, symbol, text, handle, array and setter slots', () => {
        const {registry, diagnostics} = setup(SENSOR);
        expect(diagnostics).toEqual([]);
        const ctor = registry.specs.userclass_Sensor__initialize__new;
        expect(ctor.params.map(p => `${p.name}:${p.slot}`)).toEqual(
            ['i2c:handle', 'gain:number', 'label:text', 'address:text', 'range:symbol']
        );
        expect(ctor.args).toEqual({
            OBJ: {default: 'sensor', type: 'string'},
            P_i2c: {default: '', type: 'string'},
            P_gain: {default: '16', type: 'number'},
            P_label: {default: 's', type: 'string'},
            P_address: {default: 'ADDR', type: 'string'},
            P_range: {default: ':G2', type: 'string'}
        });
        expect(registry.specs.userclass_Sensor__write__command.params[0].slot).toBe('array');
        expect(registry.specs['userclass_Sensor__scale=__command'].params[0].slot).toBe('number');
    });

    test('types that cannot be one slot are reported, and the first is used', () => {
        const {registry, diagnostics} = setup('class A\n  # @param n [Integer, Float]\n  # @param x [Integer, String]\n  # @param y [Float]\n' +
            '  # @return [void]\n  def go(n, x)\n  end\n  # @return [Float, String]\n  attr_accessor :v\nend');
        expect(registry.specs.userclass_A__go__command.params.map(p => p.slot)).toEqual(['number', 'number']);
        expect(diagnostics).toEqual([
            'line 3: @param x [Integer, String] cannot be one slot; write one type',
            'line 4: @param y is not a parameter of go',
            'line 9: @return [Float, String] cannot be one slot; write one type'
        ]);
    });
});

describe('Ruby -> blocks -> Ruby keeps every argument as written', () => {
    test.each([
        'd = Dog.new("18")\nd.bark',
        'd = Dog.new(":x")\nd.bark',
        'd = Dog.new("nil")\nd.bark',
        'd = Dog.new("i2c")\nd.bark',
        'd = Dog.new(18)\nd.bark',
        'd = Dog.new(:x)\nd.bark',
        'd = Dog.new(nil)\nd.bark',
        'd = Dog.new("Rex", 3)\nd.bark',
        'd = Dog.new("Rex", "3")\nd.bark',
        'n = 2\nd = Dog.new("Rex", n + 1)\nd.bark',
        '@d = Dog.new("Rex")\n@d.bark',
        '$d = Dog.new("Rex")\n$d.bark',
        'when_flag_clicked do\n  @dog = Dog.new("Rex")\nend\n\nwhen_flag_clicked do\n  @dog.bark\nend'
    ])('%s', async ruby => {
        const {out, stray} = await roundTrip(DOG, ruby);
        expect(out).toBe(ruby);
        expect(stray).toEqual([]);
    });

    test.each([
        'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c)\ns.read',
        'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c, 5, "x", range: :G4)\ns.read',
        'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c, address: 69)\ns.read',
        'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c)\ns.write([26, 11, 17, 1.0, "x", :y])',
        'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c)\ns.scale = 2'
    ])('%s', async ruby => {
        const {out, stray} = await roundTrip(SENSOR, ruby);
        expect(out).toBe(ruby);
        expect(stray).toEqual([]);
    });

    test.each([
        [DOG, 'd = Dog.new([1, 2])', '"[1, 2]" cannot be put into the block: name takes a text.'],
        [DOG, 'd = Dog.new("Rex", nil)', '"nil" cannot be put into the block: age takes a number.'],
        [SENSOR, 'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c, range: "G4")',
            '""G4"" cannot be put into the block: range takes a symbol.'],
        [SENSOR, 'i2c = I2C.new(sda_pin: 21, scl_pin: 22)\ns = Sensor.new(i2c)\nn = 1\ns.write([n, 2])',
            '"[n, 2]" cannot be put into the block: idate takes an array of numbers, strings or symbols.'],
        [DOG, 'dogs = [Dog.new("A")]', '"Dog.new("A")" — Dog.new has a block only when it is put into a variable.']
    ])('refused: %#', async (cls, ruby, message) => {
        expect(await firstError(cls, ruby)).toBe(message);
    });
});

describe('a value has to be used', () => {
    test.each([
        ['on a line of its own', 'd.age'],
        ['in an event', 'when_flag_clicked do\n  $a = 1\n  d.age\n  $b = 2\nend'],
        ['first in a loop', 'loop do\n  d.age\n  d.bark\nend'],
        ['later in a loop', 'loop do\n  d.bark\n  d.age\n  d.bark\nend']
    ])('a bare call is refused: %s', async (name, ruby) => {
        expect(await firstError(DOG, `d = Dog.new("Rex")\n${ruby}`)).toBe('include not statement blocks.');
    });

    test.each([
        ['in parentheses', 'puts((d.age))', 'puts(d.age)'],
        ['as the result of a method', 'def years\n  $d.age\nend', 'def years\n  $d.age\nend']
    ])('a value that is used is not: %s', async (name, ruby, printed) => {
        const {out} = await roundTrip(DOG, `d = Dog.new("Rex")\n${ruby}`);
        expect(out).toContain(printed);
    });
});

describe('a call on an object whose class the converter cannot see', () => {
    test('a def parameter: the only class with the method', async () => {
        const ruby = 'def hello(x)\n  x.bark\nend\n\nd = Dog.new("Rex")\nhello(d)';
        const {out} = await roundTrip(DOG, ruby);
        expect(out).toBe(ruby);
    });

    test('two classes with the method: nothing is guessed', async () => {
        const cat = 'class Cat\n  # @return [void]\n  def bark\n    puts "meow"\n  end\nend';
        expect(await firstError(`${DOG}\n${cat}`, 'def hello(x)\n  x.bark\nend')).toBe(
            '"x.bark" is the wrong instruction.'
        );
    });
});

// palette blocks: a block whose slots hold their own fields
const shadowOf = (id, opcode, value) => ({
    id, opcode, shadow: true, parent: 'b', inputs: {}, next: null, topLevel: false,
    fields: opcode === 'text' ? {TEXT: {name: 'TEXT', value}} : {NUM: {name: 'NUM', value}}
});

const generateBlock = (classText, opcode, slots, fields = {}) => {
    const env = setup(classText);
    const block = {id: 'b', opcode, inputs: {}, fields, next: null, parent: null, topLevel: true, shadow: false};
    env.target.blocks._blocks.b = block;
    Object.entries(slots).forEach(([name, [kind, value]]) => {
        const child = shadowOf(`b_${name}`, kind, value);
        env.target.blocks._blocks[child.id] = child;
        block.inputs[name] = {name, block: child.id, shadow: child.id};
    });
    RubyGenerator.currentTarget = env.target;
    return RubyGenerator.blockToCode(block);
};

describe('palette blocks print what their slots are, never what the text looks like', () => {
    test('a name typed into the object slot is a global; "18" in a text slot is a string', () => {
        expect(generateBlock(DOG, 'userclass_Dog__initialize__new', {
            OBJ: ['text', 'dog'], P_name: ['text', '18'], P_age: ['math_number', '1']
        })).toBe('$dog = Dog.new("18", 1)\n');
    });

    test('text in the object slot that is not a name prints as a string', () => {
        expect(generateBlock(DOG, 'userclass_Dog__bark__command', {OBJ: ['text', 'my dog']})).toBe('"my dog".bark\n');
    });

    test('number, symbol, handle slots; a constant default still shown is left out', () => {
        expect(generateBlock(SENSOR, 'userclass_Sensor__initialize__new', {
            OBJ: ['text', 's'], P_i2c: ['text', 'i2c'], P_gain: ['math_number', '7'], P_label: ['text', ''],
            P_address: ['text', 'ADDR'], P_range: ['text', 'G4']
        })).toBe('$s = Sensor.new(i2c, 7, range: :G4)\n');
    });

    test('an emptied optional slot before a given one passes the class default', () => {
        expect(generateBlock(SENSOR, 'userclass_Sensor__initialize__new', {
            OBJ: ['text', 's'], P_i2c: ['text', 'i2c'], P_gain: ['math_number', ''], P_label: ['text', 'x'],
            P_address: ['text', ''], P_range: ['text', '']
        })).toBe('$s = Sensor.new(i2c, 0x10, "x")\n');
    });

    test('an array slot prints its items in brackets', () => {
        expect(generateBlock(SENSOR, 'userclass_Sensor__write__command', {
            OBJ: ['text', 's'], P_idate: ['text', '26, 11, 17']
        })).toBe('$s.write([26, 11, 17])\n');
        expect(generateBlock(SENSOR, 'userclass_Sensor__write__command', {
            OBJ: ['text', 's'], P_idate: ['text', '[1, 2]']
        })).toBe('$s.write([1, 2])\n');
    });
});

describe('built-in class names come from the converters', () => {
    test('the classes whose Name.new has a block, and the others', () => {
        const {constructed, other} = builtInClassNames(RubyToBlocksConverter);
        expect(constructed.filter(name => !SENSOR_CLASS_NAMES.includes(name)).sort()).toEqual(
            ['ADC', 'GPIO', 'I2C', 'PWM', 'SDSPI', 'SPI', 'UART', 'WLAN']
        );
        expect(SENSOR_CLASS_NAMES.every(name => constructed.includes(name))).toBe(true);
        expect(other).toEqual(expect.arrayContaining(['Time', 'HTTP', 'File']));
    });

    test('a pasted Time keeps Time.now working', async () => {
        const {out} = await roundTrip('class Time\n  def tick\n    1\n  end\nend', 'time = Time.now\nputs(1)');
        expect(out).toBe('time = Time.now\nputs(1)');
    });
});
