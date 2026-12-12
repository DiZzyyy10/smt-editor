# Pasted classes (user class blocks)

> **🆕 Smalruby 独自** — upstream has nothing like it. The class text of a teacher's driver (or a student's own class) is
> pasted into a comment on the Stage, and its methods become blocks in a "Classes" palette category. So a new sensor can be used
> without re-flashing the board with firmware that has its class.

## How it works

1. Write or paste a Ruby class into a **comment on the Stage** (right-click the Stage workspace, Add comment). Several
   comments, and several classes per comment, are fine. A comment only counts when one of its lines is a class header
   (`class Name`, `class Name < Base`); a note that merely contains the word "class" is ignored.
2. The class text is parsed with `@ruby/prism` (`src/lib/user-class/parse-class-interface.js`). **Method bodies are never
   interpreted**; only the public interface and the [YARD](https://yardoc.org/) comments above it are read.
3. The interfaces are turned into block descriptions (`model/block-specs.js`) and published, with everything else the editor
   knows about the classes, as one registry on the runtime. The `userclass` VM extension only draws what the registry lists;
   it knows nothing about Ruby. In the Ruby tab, `Name.new(...)` and `obj.method(...)` convert to those blocks and back. No
   marker is written into the Ruby text: the class text in the Stage comment is the single source.
4. The multitask export (`init.rb`) carries the comment text unchanged, so the class exists on the board before any task
   runs. The blocks themselves do nothing in the editor; they only generate Ruby.

The class text is saved with the project (it is an ordinary Stage comment). The palette is rebuilt about 500 ms after the
comment changes and once when a project finishes loading.

## Annotating a class

Standard YARD tags say which blocks a class gets. A minimal sensor:

```ruby
class Thermo
  # @param i2c [I2C] the bus
  # @param address [Integer]
  def initialize(i2c, address: 0x44)
    @i2c = i2c
    @address = address
  end

  # @return [void]
  def reset
    @i2c.write(@address, 0x06)
  end

  # @return [Float] degrees Celsius
  def temperature
    @i2c.read(@address, 1).getbyte(0) * 0.5
  end
end
```

This gives `[thermo] = Thermo.new`, the command `reset` and the value `temperature`. The full guide, and a prompt that lets an AI
annotate a class, are in the annotated Grove repository:
[docs/yard-annotation](https://github.com/DiZzyyy10/mrubyc-gem-grove-annotated/tree/main/docs/yard-annotation).

## What becomes a block

Nothing is guessed from the code: **a method without `@return` gets no block**. Tags are read from the comment lines directly
above the `def` or `attr_*` (`parse/yard.js`) and followed as written.

| In the class | Block |
| --- | --- |
| `initialize(...)` | always `[obj] = Name.new ...` (positional, optional and keyword parameters; `options = {}` is one free-text slot) |
| `@return [void]` or `[nil]` | **command** (stack block) |
| `@return [Boolean]`, `[true, false]`, `[TrueClass, FalseClass]` | **boolean** (hexagonal; the only shape `if` accepts) |
| `@return` with any other type | **value** (round reporter) |
| `@return [Type]` above `attr_reader` | a block `[obj].x` for every name on the line |
| `@return [Type]` above `attr_accessor` | also a command block `[obj].x = [value]`, printed as `obj.x = value` |
| `@return [Hash{:x, :y => Float}]` | also `[obj].accel [x▾]`, printed as `obj.accel[:x]`; a hash type without keys takes those of `@accel = { x: 0.0, ... }` in `initialize` |
| `def self.name` | block without an object slot: `Name.name ...` |
| `class Dog < Animal` (Animal pasted too) | Dog gets Animal's blocks and, without its own `initialize`, Animal's constructor; a method Dog defines again replaces the inherited one (and needs its own `@return`) |
| `module Shapes` around classes | the class is `Shapes::Square`, called as `Shapes::Square.new` |
| `@api private`, `@private`, `private` / `protected` methods | no block |

A `nil` beside other types is ignored. A `@return` without a type counts as none and is a palette warning.

A value or boolean block cannot stand on a line of its own, so a method students call for its effect needs `@return [void]`, even
if Ruby returns something.

### Slots

How a slot prints is decided by the slot, which comes from the class text, never by what is typed into it
(`model/params.js`, `slotKind`). This follows Smalruby's own blocks: a text slot is a string, a number slot is a number, and
an object is a variable block.

| Parameter in the class | Slot | Prints |
| --- | --- | --- |
| `@param n [Integer]`, `[Float]`, `[Numeric]`, `[Number]`, or the default is a number (`age = 1`, `gain = 0x10`) | number slot (a hex default is shown in decimal) | the number |
| `@param range [Symbol]`, or the default is a symbol (`range: :G2`) | text slot | `:G2` (`G2` and `:G2` both print `:G2`) |
| `@param i2c [I2C]`, or another hardware class (`hardwareClassNames` in `builtin-names.js`) | text slot | the bare name (`i2c`, `gpio13`): a hardware handle SmT's own blocks create, which has no block to drop in |
| `@param idate [Array<Integer>]`, or the default is an array (`list = [1, 2]`) | text slot holding the items (`26, 11, 17`) | the items in brackets: `[26, 11, 17]` |
| `options = {}` | text slot | the keyword text as it is (`osr_t: :x1, osr_p: :x4`) |
| `@param s [String]`, or anything else (no default, a string default, a constant, `nil`) | text slot | a quoted string |

A `@param` type wins over the default. `[Integer, Float]` is one kind of slot and fine; `[Integer, String]` is a palette warning and
the first type is used. So is a `@param` whose name is not a parameter. The `@return` type above an `attr_accessor` also gives the
slot of its setter.

* **The object slot** holds a name or a variable block. A name typed into it (`dog`, which a fresh slot shows as the class
  name written as a variable: `bmp280` for BMP280) prints as a global, `$dog`: the same Ruby a Stage variable `dog` dropped
  into the slot prints, so it converts back to that variable, it works from any script, and the multitask export shares it
  between tasks with no rule of its own. A variable block dropped in prints as the variable (`@dog` for a sprite variable,
  `dog` for a Ruby local). Text that is not a name (`my dog`) prints as a string, so the mistake shows in the Ruby tab.
  Ruby -> blocks always gives a variable block.
* **A block dropped into any slot** (a variable, an operator) prints as itself.
* **Empty and default slots.** An empty slot is "not given". A slot that still shows a constant default (`address: ADDR`) is
  not given either (printed as text it would be the string `"ADDR"`); any other default the slot shows is printed, so the Ruby
  shows what the block shows. A keyword not given is left out; a positional one is left out unless a later argument is given,
  then its default is passed (`Name::CONST` for a constant, else the literal, else `nil`). A required parameter not given prints
  `nil` (`name: nil` for a keyword), so the call keeps its shape.

**Ruby to blocks keeps what each value is**, so the Ruby comes back exactly: a literal of the slot's kind fills the slot; a
number for a text parameter gets a number field, and a string for a number parameter a text field; a symbol outside a symbol
slot becomes Smalruby's symbol block; `nil` for a required parameter is an empty slot; an array of literals for an array slot
fills it with the items as written (`1.0`, `"x"`, `:y` stay as they are). What a slot cannot hold exactly is refused with an
error naming the parameter (an array outside an array slot or with a variable in it, `nil` for an optional parameter, a string
in a symbol or handle slot, an argument the converter has no block for, such as a string with `#{...}`), instead of being
changed or dropped. A bare call of a value method (`d.age` on its own line) is refused too, with Smalruby's own "include not
statement blocks" error: when the conversion is done, its block is attached to nothing (`rejectUnusedValue`).

In the multitask export, objects are Scratch variables, so the exporter's usual rule applies (a variable used by two tasks
becomes `$`). A handle passed to a class (a variable `i2c`, or `i2c` typed into a handle slot) counts as a use of that
handle, so `I2C: set up` may sit in another script.

## Objects whose class the converter cannot see

`x.bark` converts to Dog's block when `x` was assigned `Dog.new(...)` in the converted text, or when the project has a
`[x] = Dog.new` block with a variable in its object slot. Otherwise (a parameter of a `def`, the variable of a `do |x|` block)
it converts to Dog's block only if Dog is the **only** pasted class with a method `bark`; with several, the call stays
unconverted. This fallback runs after every other converter, so a call another converter handles (`list.size`) is never taken.
`Dog.new("Rex").bark` (no variable) and `c.count += 1` are not converted.

## Names that are already taken

The names come from SmT's own converters, not from a list kept by hand (`src/lib/user-class/builtin-names.js`):

* **Sensors and displays with a block of their own** (the `I2C_SENSORS` lists exported by `smt_i2c_sensors.js` and
  `smt_i2c_lcd.js`: `SHT30`, `BMP280`, ..., `AQM0802A`): the pasted class replaces the built-in one in the Ruby tab, as the
  Grove drivers need. The palette says so, and the error for a missing method says so too.
* **Other classes whose `Name.new` has a block** (read from a fresh converter: `GPIO`, `PWM`, `ADC`, `I2C`, `SPI`, `UART`,
  `WLAN`, `SDSPI`): a pasted class with one of these names is refused (a palette warning shows its line). It would take over
  `GPIO.new` for the whole project, and on the board it would reopen the firmware class.
* **Classes SmT only has other calls for** (`Time`, `HTTP`, `File`, `Pen`, `Math`, `Mouse`, `Timer`, `Keyboard`): allowed, with a
  palette note. A call to a method the pasted class defines becomes its block; `Time.now` and the other built-in calls keep
  working.

## When the class text changes under existing blocks

A block already in a script keeps the opcode it was made with, and the opcode carries the shape of the block (see
[Opcodes](#opcodes)). So a change in the class text never redraws a block in a shape its script cannot hold:

* **A method is renamed or deleted, a class is removed, a method loses its `@return`, or a method changes kind** (`@return [void]` -> `[Float]`): the
  blocks of the project that the class text no longer defines stay defined, hidden from the palette and marked with a warning
  sign, and keep printing the call with `# SmT: Name.method no longer has a block` above it (a method that is still
  there as another kind says so). Without this the editor drops the block and **the rest of its script** (workspace and Ruby
  tab) when a project is opened. Only the block's inputs are known, so keyword arguments print positionally. The new kind
  of the method is a new block in the palette.
* **A method gets other parameters**: the block keeps the inputs it has. A value that sat in a parameter the method no longer
  has is not passed on, and the Ruby says so (`# SmT: Counter.add no longer has the parameter "amount"; its value "3" is not
  used`); a new required parameter prints `nil`. The palette shows `Counter.add: 1 block(s) still have the old parameters` until
  the blocks are fixed or the class text is put back.
* Putting the method back removes the entry; the registry is rebuilt from the class text and the project every time.

## Not supported

The text of a class always goes to the board unchanged. A warning in the palette (a `⚠` line, at most four per class and
then "...and N more") says either that a construct **gets no block**, or that **the board will refuse it**. What the board
lacks was read from the vendored mruby/c 3.4.0 source: class variables (`@@x`) and `class << self` are not implemented, and
there is no `Struct`, `Comparable`, `Enumerable`, `define_method`, `alias_method`, `module_function` or `private_class_method`.

| In the pasted text | What happens |
| --- | --- |
| a superclass that is not among the pasted classes, a cycle, a subclass pasted above its superclass | reported (the board reads `init.rb` from the top) |
| `class Pt < Struct.new(...)`, `Point = Struct.new(...)` | reported: not in mruby/c; the members get no blocks, the class's own methods do |
| `class << self` | reported: does not work on the board; use `def self.name` |
| `def obj.name` | reported, no block |
| `alias b a`, `alias_method` | reported: `alias` gets no block (use `def`); `alias_method` is not in mruby/c |
| `define_method`, `module_function`, `private_class_method` | reported: not in mruby/c |
| `include X`, `extend X` | reported: the methods of a module get no blocks; `Comparable` and `Enumerable` are not in mruby/c |
| `@@count` | reported: class variables are not in mruby/c |
| a class inside a class | reported, no blocks for the inner class |
| `*args`, `**opts`, `&block` parameters | reported: the parameter gets no slot, the method keeps its block |
| a class name with `__` in it or ending in `_` | refused: the opcode needs `__` to tell the class from the method |
| `attr_writer` | block made and flagged: mruby/c has `attr_accessor` and `attr_reader` only |
| a class typed directly in the **Ruby tab** | there `class` defines a sprite (Smalruby's own syntax); write your class in a Stage comment |

A class defined twice in the pasted text is not merged: each definition lists its own blocks and the palette shows the class
twice. Hash lookup with a string key or on a method's result other than the key block (`obj.stats["a"]`), and assignment into
a returned hash, are not converted. Class methods (`def self.x`) and modules are untested on the board.

## Where the feature plugs in

Everything class-specific is in files of its own. Outside them:

| File | Why |
| --- | --- |
| `scratch-gui/src/containers/blocks.jsx` | starts the class sync when the VM is attached, and tells it when the language changes (marked) |
| `scratch-gui/src/lib/ruby-to-blocks-converter/register-converters.js` | the class converter is registered **first** (handlers are asked in the order they are registered, so a pasted class wins over the generic converters and over a built-in sensor of the same name) and the fallback **last** |
| `scratch-gui/src/lib/ruby-to-blocks-converter/index.js`, `ast-handlers/core.js` | a value block attached to nothing is an error; `core.js` exports the message (marked) |
| `scratch-gui/src/lib/ruby-to-blocks-converter/ast-handlers/expressions.js` | "Dog has no block for fly. It has blocks for: ..." instead of the generic "wrong instruction" (marked) |
| `scratch-gui/src/lib/ruby-to-blocks-converter/converter-errors.js`, `src/locales/ja.js`, `ja-Hira.js` | the messages |
| `scratch-gui/src/lib/multitask-export/scan-unifiedapi-usage.js` | a handle passed to a class counts as a use of it (marked) |
| `smt_i2c_sensors.js`, `smt_i2c_lcd.js` | export their sensor names |
| `scratch-vm/src/extension-support/extension-manager.js` | the `userclass` builtin entry; `BlockType.LABEL` (marked) |
| `scratch-vm/src/extension-support/block-type.js`, `src/engine/runtime.js` | `BlockType.LABEL`: the class names and warnings in the palette (marked) |

The Ruby generator needs no hook: the class sync gives it one function per class block (`defineUserClassGenerators`), as
every other block has.

## Main files

The model is the only place that knows what the blocks of a class are and what they are called; everything else reads it.

| File | Role |
| --- | --- |
| `packages/scratch-gui/src/lib/user-class/parse-class-interface.js` | class text to interface (methods, kinds, keys): finds the classes and modules, hands each class to `ClassReader` |
| `packages/scratch-gui/src/lib/user-class/parse/class-reader.js` | reads one class: constructor, defs, attributes, visibility; collects entries and turns the visible ones into methods |
| `packages/scratch-gui/src/lib/user-class/parse/yard.js` | reads the YARD tags; types to block shapes, slots and keys |
| `packages/scratch-gui/src/lib/user-class/parse/comments.js` | finds the comment lines |
| `packages/scratch-gui/src/lib/user-class/parse/visibility.js` | `private` / `protected` / `public` as a region, with names, or with a def |
| `packages/scratch-gui/src/lib/user-class/parse/unsupported.js` | what a class body or the text around it contains that gets no block or has no board (see "Not supported") |
| `packages/scratch-gui/src/lib/user-class/parse/{params,keys,nodes,source}.js` | parameters of a def, keys of a returned hash, helpers for prism nodes, byte offsets to text and lines |
| `packages/scratch-gui/src/lib/user-class/inheritance.js` | a subclass gets the blocks of its superclass |
| `packages/scratch-gui/src/lib/user-class/model/opcode.js` | the opcode scheme, `parseOpcode` is its inverse |
| `packages/scratch-gui/src/lib/user-class/model/params.js` | which parameters get a slot, the slot kinds (`slotKind`), defaults, labels, setter and options rules |
| `packages/scratch-gui/src/lib/user-class/model/block-specs.js` | interface to `BlockSpec`s (one per block, plain data); the spec of a ghost block |
| `packages/scratch-gui/src/lib/user-class/model/palette.js` | the "Classes" category as a list of labels and blocks |
| `packages/scratch-gui/src/lib/user-class/registry.js` | classes + errors + the blocks the project uses -> specs, ghosts, stale blocks, palette |
| `packages/scratch-gui/src/lib/user-class/project-blocks.js` | reads the pasted-class blocks of all targets (used blocks, which variable holds which class) |
| `packages/scratch-gui/src/lib/user-class/index.js` | reads the Stage comments, builds the registry, defines the generator functions, keeps the extension in step |
| `packages/scratch-gui/src/lib/user-class/messages.js` | the texts of the palette and of the `# SmT:` comments; the Japanese ones are in `src/locales/ja.js` and `ja-Hira.js` (a test checks that none is missing) |
| `packages/scratch-gui/src/lib/user-class/registry-store.js` | the one place that reads and writes the registry on the runtime, and lists who reads it |
| `packages/scratch-vm/src/extensions/smt_userclass/index.js` | draws the palette entries of the registry as blocks |
| `packages/scratch-gui/src/lib/ruby-generator/smt_userclass.js` | blocks to Ruby: slot printing by kind; `defineUserClassGenerators` |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/smt_userclass.js` | Ruby to blocks: the class converter (first) and the fallback (last); arguments into slots by kind |
| `packages/scratch-gui/src/lib/user-class/builtin-names.js` | built-in class names, read from the converters |

The registry is kept on the VM runtime (the VM extension draws the palette from it) and only `registry-store.js` reads or
writes it. It is replaced as a whole, never edited, and holds plain data only.

### Opcodes

    userclass_<Class>__<member>__<suffix>

`<Class>` is the class name (`Shapes::Square` inside a module; it cannot contain `__` or end with `_`), `<member>` the method
name (`initialize` for the constructor block), and the suffix is always last and says what the block is:

| Suffix | Block |
| --- | --- |
| `new` | `[obj] = Name.new ...` |
| `command`, `value`, `boolean` | a method call, as a stack block, a round reporter or a hexagonal reporter |
| `static_command`, `static_value`, `static_boolean` | the same for a class method (`def self.name`): no object slot |
| `key` | `[obj].method [key]`, printed `obj.method[:key]` |

`parseOpcode` reads an opcode back without guessing: the class ends at
the first `__`, the suffix starts after the last one.

## Not verified

Nothing here has been run on a board. In particular `def self.x` (mruby/c's `OP_SCLASS` is a no-op, so it should land in
the class's shared method table), setters, `super`, and the Grove drivers' calls to firmware C functions.
