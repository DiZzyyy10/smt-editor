import RubyParser from '../../../../src/lib/ruby-parser';
import {parseClassInterface} from '../../../../src/lib/user-class/parse-class-interface';
import {resolveInheritance} from '../../../../src/lib/user-class/inheritance';
import {isClassText} from '../../../../src/lib/user-class';

let prism;
beforeAll(async () => {
    prism = await RubyParser.loadPrism();
});

const parse = source => parseClassInterface(prism.parse, source);
const only = source => {
    const result = parse(source);
    expect(result.errors).toEqual([]);
    expect(result.classes).toHaveLength(1);
    return result.classes[0];
};
// the source with `@return` above every def and attribute that has no comment, for the tests about something else
const documented = source => source.split('\n').flatMap((line, i, lines) =>
    (/^\s*(?:private |public )?(?:def|attr_)/.test(line) && !/^\s*#/.test(lines[i - 1] || '') ?
        ['# @return [Integer]', line] : [line]))
    .join('\n');
const onlyDocumented = source => only(documented(source));
const kindsOf = cls => Object.fromEntries(cls.methods.map(m => [`${m.static ? 'self.' : ''}${m.name}`, m.kind]));

describe('parseClassInterface: what becomes a block', () => {
    test('a public method gets a block, the constructor is not a method', () => {
        const cls = onlyDocumented('class Counter\n  def initialize(start)\n    @n = start\n  end\n  def add(amount)\n    @n += amount\n  end\nend');
        expect(cls.name).toBe('Counter');
        expect(cls.ctor.params.map(p => p.name)).toEqual(['start']);
        expect(cls.methods.map(m => m.name)).toEqual(['add']);
    });

    test('private and protected hide the methods after them, public brings them back', () => {
        const cls = onlyDocumented('class A\n  def a; 1; end\n  private\n  def b; 1; end\n  protected\n  def c; 1; end\n  public\n  def d; 1; end\nend');
        expect(cls.methods.map(m => m.name)).toEqual(['a', 'd']);
        expect(cls.hiddenMethods).toEqual(['b', 'c']);
    });

    test('`private def x` hides that method only', () => {
        const cls = onlyDocumented('class A\n  private def hidden; 1; end\n  def shown; 1; end\nend');
        expect(cls.methods.map(m => m.name)).toEqual(['shown']);
    });

    test('attr_reader is a value block, attr_accessor adds a setter, attr_writer is flagged', () => {
        const cls = onlyDocumented('class A\n  attr_reader :r\n  attr_accessor :a\n  attr_writer :w\nend');
        expect(kindsOf(cls)).toEqual({r: 'value', a: 'value', 'a=': 'command', 'w=': 'command'});
        expect(cls.diagnostics.join(' ')).toMatch(/attr_writer :w does not exist in mruby\/c/);
    });

    test('a class method (def self.x) has no object', () => {
        const cls = onlyDocumented('class Util\n  def self.square(x)\n    x * x\n  end\nend');
        expect(cls.methods[0]).toMatchObject({name: 'square', static: true, kind: 'value'});
    });

    test('a class inside a module is namespaced', () => {
        const cls = onlyDocumented('module Shapes\n  class Square\n    def area; 1; end\n  end\nend');
        expect(cls.name).toBe('Shapes::Square');
    });

    test('parameters of every kind are read', () => {
        const cls = onlyDocumented('class A\n  def initialize(a, b = 2, *rest, c:, d: 4, **opts, &blk); end\nend');
        expect(cls.ctor.params.map(p => [p.name, p.kind])).toEqual([
            ['a', 'req'], ['b', 'opt'], ['rest', 'rest'], ['c', 'keyreq'], ['d', 'key'], ['opts', 'keyrest'], ['blk', 'block']
        ]);
        expect(cls.ctor.params.find(p => p.name === 'b').default).toBe('2');
    });

    test('Japanese method names are kept', () => {
        const cls = onlyDocumented('class Sensor\n  def よむ\n    1\n  end\nend');
        expect(cls.methods[0].name).toBe('よむ');
    });
});

describe('parseClassInterface: YARD decides which methods get a block', () => {
    const kinds = body => kindsOf(only(`class A\n${body}\nend`));
    const notes = body => only(`class A\n${body}\nend`).diagnostics;

    test('@return gives the shape, one block per method', () => {
        expect(kinds('  # @return [void]\n  def tare; 1; end\n  # @return [Boolean]\n  def read; 1; end\n  # @return [Float]\n  def temp; end'))
            .toEqual({tare: 'command', read: 'boolean', temp: 'value'});
    });

    test('a method without @return gets no block, whatever its name or body', () => {
        const cls = only('class A\n  def ready?; true; end\n  def temp; @temp; end\n  # Adds.\n  def add(n); n + 1; end\nend');
        expect(cls.methods).toEqual([]);
        expect(cls.diagnostics).toEqual([]);
    });

    test('initialize always gives the new block', () => {
        expect(only('class A\n  # @api private\n  def initialize(a); end\nend').ctor.params).toHaveLength(1);
    });

    test('@api private and @private hide a method or an attribute that has @return', () => {
        expect(kinds('  # @api private\n  # @return [Integer]\n  def raw; 1; end')).toEqual({});
        expect(kinds('  # @private\n  # @return [Integer]\n  attr_reader :raw')).toEqual({});
    });

    test('attributes: one comment covers every name on the line', () => {
        expect(kinds('  # @return [Float]\n  attr_reader :t, :h\n  attr_reader :none')).toEqual({t: 'value', h: 'value'});
        expect(kinds('  # @return [Boolean]\n  attr_accessor :on')).toEqual({'on': 'boolean', 'on=': 'command'});
    });

    test('@return without a type gives no block, and says so', () => {
        expect(kinds('  # @return the weight\n  def read; 1; end')).toEqual({});
        expect(notes('  # @return the weight\n  def read; 1; end')).toEqual(['line 2: @return above read needs a type, such as [Float]']);
    });
});

describe('parseClassInterface: keys of a returned hash', () => {
    test('the keys of @name = { ... } in initialize', () => {
        const cls = only('class A\n  def initialize\n    @accel = {x: 0, y: 0, z: 0}\n  end\n  # @return [Hash]\n  attr_reader :accel\nend');
        expect(cls.methods[0].keys).toEqual(['x', 'y', 'z']);
    });

    test('@return [Hash{...}] names them, and wins over the ones in initialize', () => {
        const cls = only('class A\n  def initialize\n    @c = {x: 0}\n  end\n  # @return [Hash{:r, :g, :b => Integer}]\n  def c; @c; end\nend');
        expect(cls.methods[0].keys).toEqual(['r', 'g', 'b']);
    });
});

describe('parseClassInterface: errors and several classes', () => {
    test('a syntax error comes back with its line and no classes', () => {
        const result = parse('class A\n  def a(\nend');
        expect(result.classes).toEqual([]);
        expect(result.errors[0].line).toBeGreaterThan(0);
    });

    test('several classes in one text', () => {
        const result = parse('class A\nend\nclass B\nend');
        expect(result.classes.map(c => c.name)).toEqual(['A', 'B']);
    });
});

describe('resolveInheritance', () => {
    const classes = source => {
        const list = parse(documented(source)).classes;
        resolveInheritance(list);
        return list;
    };

    test('a subclass gets the methods and the constructor of its superclass', () => {
        const [animal, dog] = classes('class Animal\n  def initialize(name); @name = name; end\n  def speak; 1; end\nend\nclass Dog < Animal\n  def fetch; 1; end\nend');
        expect(animal.methods.map(m => m.name)).toEqual(['speak']);
        expect(dog.methods.map(m => m.name).sort()).toEqual(['fetch', 'speak']);
        expect(dog.ctor.params.map(p => p.name)).toEqual(['name']);
    });

    test('a method the subclass defines again replaces the inherited one', () => {
        const [, dog] = classes('class Animal\n  def speak; 1; end\nend\nclass Dog < Animal\n  def speak(loud); 2; end\nend');
        expect(dog.methods.filter(m => m.name === 'speak')).toHaveLength(1);
        expect(dog.methods.find(m => m.name === 'speak').params).toHaveLength(1);
    });

    test('a method the subclass hides is not inherited', () => {
        const [, dog] = classes('class Animal\n  def speak; 1; end\nend\nclass Dog < Animal\n  private\n  def speak; 2; end\nend');
        expect(dog.methods).toEqual([]);
    });

    test('an unknown superclass, a cycle and a subclass above its superclass are reported', () => {
        expect(classes('class Dog < Animal\nend')[0].diagnostics.join(' ')).toMatch(/superclass Animal is not among the pasted classes/);
        expect(classes('class A < B\nend\nclass B < A\nend').map(c => c.diagnostics.join(' ')).join(' ')).toMatch(/inherits from itself/);
        expect(classes('class Dog < Animal\nend\nclass Animal\nend')[0].diagnostics.join(' ')).toMatch(/must come before/);
    });
});

describe('parseClassInterface: visibility', () => {
    const shown = body => onlyDocumented(`class A\n${body}\nend`).methods.map(m => m.name);
    const hidden = body => onlyDocumented(`class A\n${body}\nend`).hiddenMethods;

    test('`private :name` hides a method that is already defined', () => {
        expect(shown('  def a; 1; end\n  def helper; 2; end\n  private :helper')).toEqual(['a']);
        expect(hidden('  def a; 1; end\n  def helper; 2; end\n  private :helper')).toEqual(['helper']);
    });

    test('`private def x` hides that method and is remembered as hidden', () => {
        expect(shown('  private def x; 1; end\n  def y; 1; end')).toEqual(['y']);
        expect(hidden('  private def x; 1; end\n  def y; 1; end')).toEqual(['x']);
    });

    test('`public def x` shows a method inside a private region', () => {
        expect(shown('  private\n  def a; 1; end\n  public def b; 1; end')).toEqual(['b']);
    });

    test('`public :name` shows a method that private hid', () => {
        expect(shown('  private\n  def a; 1; end\n  public :a')).toEqual(['a']);
    });

    test('an attribute in a private region is hidden and remembered as hidden', () => {
        expect(shown('  private\n  attr_reader :secret')).toEqual([]);
        expect(hidden('  private\n  attr_reader :secret')).toEqual(['secret']);
    });
});

describe('parseClassInterface: what gets no block is said so', () => {
    const notes = body => only(`class A\n${body}\nend`).diagnostics;
    const has = (list, pattern) => expect(list.join('\n')).toMatch(pattern);

    test('class << self', () => {
        has(notes('  class << self\n    def build; 1; end\n  end'), /line 2: class << self does not work on the board/);
    });

    test('alias and alias_method', () => {
        has(notes('  def a; 1; end\n  alias b a'), /line 3: alias b gets no block/);
        has(notes('  def a; 1; end\n  alias_method :c, :a'), /line 3: alias_method is not in mruby\/c/);
    });

    test('define_method, module_function and private_class_method', () => {
        has(notes('  define_method(:d) { 1 }'), /define_method is not in mruby\/c/);
        has(notes('  module_function'), /module_function is not in mruby\/c/);
        has(notes('  private_class_method :new'), /private_class_method is not in mruby\/c/);
    });

    test('include and extend: a module of the project gets no blocks, a built-in one is not on the board', () => {
        has(notes('  include Walkable'), /include Walkable: its methods get no blocks/);
        has(notes('  extend Walkable'), /extend Walkable: its methods get no blocks/);
        has(notes('  include Comparable'), /include Comparable is not in mruby\/c/);
    });

    test('class variables', () => {
        has(notes('  @@count = 0'), /line 2: @@count \(class variable\) is not in mruby\/c/);
        has(notes('  @@count ||= 0'), /@@count \(class variable\) is not in mruby\/c/);
    });

    test('a class inside a class', () => {
        has(notes('  class Inner\n    def deep; 1; end\n  end'), /line 2: class Inner inside A gets no blocks/);
    });

    test('splat and block parameters, in a method and in the constructor', () => {
        has(notes('  def many(*xs); 1; end'), /many: splat and block parameters get no slot/);
        has(notes('  def initialize(&blk); end'), /initialize: splat and block parameters get no slot/);
    });

    test('def obj.name', () => {
        has(notes('  def other.name; 1; end'), /line 2: def other.name is not supported/);
    });

    test('a class made from Struct is reported and has no superclass to look for', () => {
        const cls = only('class Pt < Struct.new(:x, :y)\n  # @return [Integer]\n  def len; x; end\nend');
        has(cls.diagnostics, /line 1: Struct.new is not in mruby\/c; its members get no blocks/);
        expect(cls.superclass).toBeUndefined();
        expect(cls.methods.map(m => m.name)).toEqual(['len']);
    });

    test('a superclass that is another kind of expression', () => {
        has(only('class A < make_base(1)\nend').diagnostics, /superclass make_base\(1\) is not a class name/);
    });

    test('Point = Struct.new(...) outside a class', () => {
        const result = parse('Point = Struct.new(:x, :y)\nclass A\nend');
        expect(result.warnings).toEqual([{line: 1, message: 'Point = Struct.new is not in mruby/c; no blocks'}]);
        expect(result.classes.map(c => c.name)).toEqual(['A']);
    });

    test('a class that uses none of these has nothing to report', () => {
        const cls = only('class Sensor\n  ADDR = 0x44\n  attr_reader :level\n  def initialize(i2c, address: ADDR); @i2c = i2c; end\n  # @return [void]\n  def read; 1; end\n  private\n  def helper; 2; end\nend');
        expect(cls.diagnostics).toEqual([]);
    });
});

describe('isClassText', () => {
    test('a class header, with or without a superclass or an expression after it', () => {
        expect(isClassText('class Dog')).toBe(true);
        expect(isClassText('class Dog < Animal')).toBe(true);
        expect(isClassText('class Pt < Struct.new(:x, :y)')).toBe(true);
        expect(isClassText('# notes\nclass Dog # the dog\nend')).toBe(true);
    });

    test('a note that only mentions a class is not one', () => {
        expect(isClassText('class Notes for the teacher:')).toBe(false);
        expect(isClassText('in this class Students will')).toBe(false);
    });
});
