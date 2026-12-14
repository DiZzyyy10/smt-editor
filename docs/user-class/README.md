# 貼り付けたクラスのブロック

> **🆕 Smalruby 独自** — upstream に存在しない、SmT のために追加した機能。センサーのドライバーなどの Ruby のクラスを
> ステージのコメントに貼り付けると、そのメソッドが「クラス」カテゴリのブロックになる。クラスを組み込んだファームウェアを
> 書き込み直さなくても、新しいセンサーを使える。

## しくみ

1. **ステージのコメント**に Ruby のクラスを書く、または貼り付ける。コメントは複数でもよく、1 つのコメントに複数のクラスを
   書いてもよい。`class Name` や `class Name < Base` の行があるコメントだけを読むので、ただのメモは対象にならない。
2. クラスの定義を `@ruby/prism` で解析する（`src/lib/user-class/parse-class-interface.js`）。読むのは公開メソッドと、その上の
   [YARD](https://yardoc.org/) コメントだけで、**メソッドの中の処理は解釈しない**。
3. 読み取った内容からブロックの定義を作り（`model/block-specs.js`）、レジストリとして runtime に置く。VM の拡張機能
   `userclass` はレジストリの内容を表示するだけで、Ruby のことは何も知らない。Ruby タブでは `Name.new(...)` や
   `obj.method(...)` とブロックを相互に変換する。
4. マルチタスクの書き出しでは、コメントのクラスをそのまま `init.rb` に入れる。そのため、どのタスクが動くよりも先に
   ボードでクラスが定義される。ブロックはエディタ上では何もせず、Ruby を生成するだけである。

クラスはステージのコメントとしてプロジェクトに保存される。パレットは、コメントを変更した約 500 ミリ秒後と、プロジェクトを
読み込んだ後に作り直す。

## クラスへの書き方

どのブロックを作るかは、標準の YARD タグで決める。小さなセンサーの例:

```ruby
class Thermo
  # @param i2c [I2C] 使用する I2C
  # @param address [Integer]
  def initialize(i2c, address: 0x44)
    @i2c = i2c
    @address = address
  end

  # @return [void]
  def reset
    @i2c.write(@address, 0x06)
  end

  # @return [Float] 温度（℃）
  def temperature
    @i2c.read(@address, 1).getbyte(0) * 0.5
  end
end
```

この例では、`[thermo] = Thermo.new`、命令ブロックの `reset`、値ブロックの `temperature` ができる。詳しい書き方と、AI に
タグを付けてもらうためのプロンプトは、Grove ドライバーのリポジトリの
[docs/yard-annotation](https://github.com/DiZzyyy10/mrubyc-gem-grove-annotated/tree/main/docs/yard-annotation) にある。

## ブロックになるもの

コードから推測はしない。**`@return` のないメソッドはブロックにならない**。タグは `def` や `attr_*` のすぐ上のコメントから読み
（`parse/yard.js`）、書かれたとおりに使う。

| クラスの書き方 | ブロック |
| --- | --- |
| `initialize(...)` | 必ず `[obj] = Name.new ...` になる（位置引数、省略可能な引数、キーワード引数に対応。`options = {}` は自由入力の欄 1 つ） |
| `@return [void]`、`[nil]` | **命令**ブロック |
| `@return [Boolean]`、`[true, false]`、`[TrueClass, FalseClass]` | **真偽**ブロック（六角形。`もし` に入れられる唯一の形） |
| `@return` にそれ以外の型 | **値**ブロック（丸形） |
| `attr_reader` の上の `@return [Type]` | その行の名前ごとに `[obj].x` |
| `attr_accessor` の上の `@return [Type]` | `[obj].x` に加えて、`obj.x = value` を出力する命令ブロック `[obj].x = [value]` |
| `@return [Hash{:x, :y => Float}]` | `[obj].accel` に加えて、`obj.accel[:x]` を出力する `[obj].accel [x▾]`。型にキーがなければ、`initialize` の `@accel = { x: 0.0, ... }` のキーを使う |
| `def self.name` | オブジェクトの入力欄がないブロック `Name.name ...` |
| `class Dog < Animal`（Animal も貼り付けた場合） | Dog は Animal のブロックも持つ。Dog に `initialize` がなければ Animal のものを使う。Dog で定義し直したメソッドは置き換わる（`@return` も改めて必要） |
| クラスを囲む `module Shapes` | クラス名は `Shapes::Square` になり、`Shapes::Square.new` で作る |
| `@note 温度を読む` | ブロック名の前にその文を付ける（`温度を読む: [obj].temperature`） |
| `@api private`、`@private`、`private` / `protected` のメソッド | ブロックにならない |

ほかの型と並んだ `nil` は無視する。型のない `@return` は、ないものとして扱い、パレットに警告を出す。

値ブロックと真偽ブロックは、それだけで 1 行に置けない。動作のために呼ぶメソッドには、Ruby が値を返す場合でも
`@return [void]` と書く。

### ブロックに付ける文（`@note`）

メソッドの上に `@note` を書くと、その文がいつものブロック名の前に表示される。生成される Ruby は変わらない。

```ruby
# 温度と湿度を読み取り、CRC を確認する。
# @note センサから値を読み取る
# @return [void]
def read
```

この例のブロックは `センサから値を読み取る: [sht30].read` になる。

* 使うのは**最初の `@note` だけ**で、2 つ目以降は無視する。ブロックに出したくない説明は、普通のコメントか 2 つ目以降の
  `@note` に書く。
* 文は、どの表示言語でも書かれたとおりに表示する。ただし `[ ]` と、数字や `{` の前の `%` は、ブロックの入力欄として
  読まれてしまうので全角にする。
* `@note` がないか空のときは、いつものブロック名だけになる。
* `@note` だけではブロックにならない。`@return` も必要である（`initialize` を除く）。
* `attr_accessor` では、値のブロックと代入のブロックの両方に同じ文が付く。

### 入力欄

値の出力のしかたは、入力された文字列ではなく入力欄の種類で決まる（`model/params.js` の `slotKind`）。

| 引数の書き方 | 入力欄 | 出力 |
| --- | --- | --- |
| `@param n [Integer]`、`[Float]`、`[Numeric]`、`[Number]`、または初期値が数（`age = 1`、`gain = 0x10`） | 数（16 進数の初期値は 10 進数で表示） | 数 |
| `@param range [Symbol]`、または初期値がシンボル（`range: :G2`） | 文字 | `:G2`（`G2` と `:G2` のどちらを入力しても同じ） |
| `@param i2c [I2C]` などハードウェアのクラス（`builtin-names.js` の `hardwareClassNames`） | 文字 | `i2c`、`gpio13` などの名前をそのまま |
| `@param idate [Array<Integer>]`、または初期値が配列（`list = [1, 2]`） | 要素を並べた文字（`26, 11, 17`） | `[26, 11, 17]` |
| `options = {}` | 文字 | 入力されたキーワード引数をそのまま（`osr_t: :x1, osr_p: :x4`） |
| `@param s [String]`、またはそれ以外（初期値がない、文字列、定数、`nil`） | 文字 | 引用符で囲んだ文字列 |

`@param` の型は初期値より優先する。`[Integer, Float]` は同じ種類の入力欄なので問題ない。`[Integer, String]` は警告を出し、最初の
型を使う。`@param` の名前が引数にない場合も警告を出す。`attr_accessor` の代入ブロックの入力欄は、`@return` の型で決まる。

* **オブジェクトの入力欄**には、名前を書くか変数ブロックを入れる。最初は、クラス名を変数名の形にした名前（BMP280 なら
  `bmp280`）を表示する。書いた名前 `dog` はグローバル変数 `$dog` になる。これはステージの変数 `dog` と同じ Ruby なので、
  その変数のブロックに戻せて、どのスクリプトやタスクからも使える。変数ブロックを入れると、変数として出力する
  （スプライトの変数は `@dog`、ローカル変数は `dog`）。名前にならない文字（`my dog`）は文字列として出力するので、
  Ruby タブで間違いに気づける。Ruby からブロックに変換すると、必ず変数ブロックになる。
* **入力欄に入れたブロック**（変数や計算）は、そのまま出力する。
* **空欄と初期値**: 空欄は「指定なし」とする。定数の初期値（`address: ADDR`）を表示したままの欄も「指定なし」とする。
  それ以外の初期値は、表示のとおりに出力する。指定のないキーワード引数は省略する。位置引数も省略するが、後ろの引数が
  指定されていれば初期値を渡す（定数は `Name::CONST`、値はそのまま、それ以外は `nil`）。必須の引数が空欄なら `nil` を渡す。

**Ruby からブロックへの変換では、値の種類を変えない**ので、元の Ruby にそのまま戻せる。

* 数を文字の引数に渡すと数の欄に、文字列を数の引数に渡すと文字の欄になる。
* シンボル以外の欄に渡したシンボルは、Smalruby のシンボルブロックになる。
* 必須の引数に渡した `nil` は空欄になる。
* 配列の欄に渡した配列は、要素を書かれたとおりに入れる（`1.0`、`"x"`、`:y`）。

元に戻せない値は、変えたり消したりせず、引数名を示すエラーにする。配列以外の欄への配列、変数を含む配列、省略可能な引数への
`nil`、シンボルやハードウェアの欄への文字列、`#{...}` を含む文字列などである。値を返すメソッドだけの行（`d.age`）も、
どこにもつながらないブロックになるのでエラーにする（`rejectUnusedValue`）。

マルチタスクの書き出しでは、オブジェクトも普通の変数と同じ規則に従う（2 つのタスクで使う変数は `$` になる）。クラスに渡した
ハンドル（変数 `i2c`、または欄に書いた `i2c`）も使用箇所として数えるので、I2C の初期化は別のスクリプトにあってもよい。

## クラスが分からないオブジェクト

`x.bark` が Dog のブロックになるのは、変換する Ruby で `x` に `Dog.new(...)` を代入している場合か、プロジェクトに変数 `x` を入れた
`[x] = Dog.new` のブロックがある場合である。それ以外（`def` の引数や `do |x|` の変数）では、`bark` を持つクラスが Dog **だけ**の
ときに Dog のブロックにする。複数あるときは変換しない。この処理はほかのコンバーターの後に行うので、`list.size` などの変換には
影響しない。変数に入れない `Dog.new("Rex").bark` と、`c.count += 1` は変換できない。

## すでにある名前

最初からあるクラス名は、SmT のコンバーターから読み取る（`src/lib/user-class/builtin-names.js`）。

* **専用ブロックのあるセンサーと LCD**（`SHT30`、`BMP280`、`AQM0802A` など、`smt_i2c_sensors.js` と `smt_i2c_lcd.js` の一覧）:
  Ruby タブでは、貼り付けたクラスが最初からあるものの代わりになる。パレットと、メソッドがないときのエラーでも知らせる。
* **`Name.new` のブロックがあるほかのクラス**（`GPIO`、`PWM`、`ADC`、`I2C`、`SPI`、`UART`、`WLAN`、`SDSPI`）: 使えない。
  プロジェクト全体の `GPIO.new` を奪い、ボードではファームウェアのクラスを書き換えてしまうため、行番号を示して警告する。
* **それ以外の呼び出しだけがあるクラス**（`Time`、`HTTP`、`File`、`Pen`、`Math`、`Mouse`、`Timer`、`Keyboard`）: 使える。
  パレットに注意を出す。貼り付けたクラスのメソッドはそのブロックになり、`Time.now` などは今までどおり動く。

## クラスを変更したときの既存のブロック

配置済みのブロックは、作ったときの opcode を持ち続ける。opcode にはブロックの形も含まれるので（[opcode](#opcode) を参照）、
クラスを変更しても、スクリプトに合わない形に描き直されることはない。

* **メソッドの名前を変えた、消した、クラスを消した、`@return` を消した、形を変えた**（`@return [void]` → `[Float]`）場合:
  使われているブロックは、警告の印を付けたゴーストブロックとして残し、パレットには出さない。Ruby には、呼び出しの上に
  「`# SmT: Name.method のブロックはなくなりました`」と出力する（別の形になった場合はそのことを書く）。残さないと、
  プロジェクトを開いたときにブロックと**それより下のスクリプト**が消えてしまう。入力名しか分からないので、キーワード引数は
  位置引数として出力する。
* **引数を変えた**場合: ブロックは元の入力欄を保つ。なくなった引数の値は渡さず、そのことを Ruby の `# SmT:` コメントで知らせる。
  増えた必須の引数には `nil` を渡す。ブロックを直すかクラスを元に戻すまで、パレットに古いブロックの数を表示する。
* メソッドを元に戻せば、警告は消える。

## 対応していないもの

クラスの定義は、いつもそのままボードに送る。パレットの `⚠` の警告（クラスごとに 4 件まで、残りは件数を表示）は、**ブロックに
できない**か、**ボードで動かない**ことを示す。ボードで使えないものは mruby/c 3.4.0 のソースで確認した。

| 書き方 | 結果 |
| --- | --- |
| 貼り付けていない親クラス、循環した継承、親クラスより前に書いた子クラス | 警告（ボードは `init.rb` を上から読む） |
| `class Pt < Struct.new(...)`、`Point = Struct.new(...)` | 警告: mruby/c にない。メンバーはブロックにならないが、クラス自身のメソッドはなる |
| `class << self` | 警告: ボードで動かない。`def self.name` を使う |
| `def obj.name` | 警告: ブロックにならない |
| `alias b a`、`alias_method` | 警告: `alias` はブロックにならない（`def` を使う）。`alias_method` は mruby/c にない |
| `define_method`、`module_function`、`private_class_method` | 警告: mruby/c にない |
| `include X`、`extend X` | 警告: モジュールのメソッドはブロックにならない。`Comparable` と `Enumerable` は mruby/c にない |
| `@@count` | 警告: クラス変数は mruby/c にない |
| クラスの中のクラス | 警告: 内側のクラスはブロックにならない |
| `*args`、`**opts`、`&block` | 警告: 引数の入力欄はできないが、メソッドのブロックはできる |
| `__` を含む、または `_` で終わるクラス名 | 使えない: opcode でクラス名とメソッド名を分けられない |
| `attr_writer` | ブロックはできるが警告: mruby/c には `attr_accessor` と `attr_reader` しかない |
| **Ruby タブ**に直接書いたクラス | Smalruby ではスプライトの定義になる。クラスはステージのコメントに書く |

同じクラスを 2 回定義しても 1 つにまとめず、パレットに 2 つ表示する。文字列のキーによる参照（`obj.stats["a"]`）、キーを選ぶ
ブロック以外でのハッシュの参照、返されたハッシュへの代入は変換できない。

## ほかのファイルとのつながり

この機能のコードは専用のファイルにまとめてある。それ以外で変更したのは次のファイルである。変更箇所は `SmT:` マーカーで囲んである
（「マーカーなし」と書いたものを除く）。

| ファイル | 理由 |
| --- | --- |
| `scratch-gui/src/containers/blocks.jsx` | VM の準備ができたら同期を始め、表示言語の変更を伝える |
| `scratch-gui/src/lib/ruby-to-blocks-converter/register-converters.js` | クラスのコンバーターを**最初**に、フォールバックを**最後**に登録する（登録順に試されるため） |
| `scratch-gui/src/lib/ruby-to-blocks-converter/index.js`、`ast-handlers/core.js` | どこにもつながっていない値ブロックをエラーにする。`core.js` はメッセージを export するだけ |
| `scratch-gui/src/lib/ruby-to-blocks-converter/ast-handlers/expressions.js` | クラスにないメソッドを呼んだとき、使えるメソッドを示すエラーにする |
| `scratch-gui/src/lib/ruby-to-blocks-converter/converter-errors.js`、`src/locales/ja.js`、`ja-Hira.js` | メッセージ（マーカーなし） |
| `scratch-gui/src/lib/multitask-export/scan-unifiedapi-usage.js` | クラスに渡したハンドルを使用箇所として数える |
| `smt_i2c_sensors.js`、`smt_i2c_lcd.js` | センサーと LCD の名前を export する（マーカーなし） |
| `scratch-vm/src/extension-support/extension-manager.js` | 拡張機能 `userclass` の登録（`Smalruby:` マーカー内）と `BlockType.LABEL` |
| `scratch-vm/src/extension-support/block-type.js`、`src/engine/runtime.js` | パレットにクラス名と警告を表示する `BlockType.LABEL` |

Ruby の生成側に変更はいらない。クラスを同期するときに、ブロックごとの生成関数を登録する（`defineUserClassGenerators`）。

## 主要ファイル

ブロックの種類と名前を決めるのは `model/` だけで、ほかのファイルはそれを読む。

| ファイル | 役割 |
| --- | --- |
| `packages/scratch-gui/src/lib/user-class/index.js` | ステージのコメントを読み、レジストリ、生成関数、拡張機能を更新する |
| `packages/scratch-gui/src/lib/user-class/parse-class-interface.js` | クラスとモジュールを見つけ、`ClassReader` に渡す |
| `packages/scratch-gui/src/lib/user-class/parse/class-reader.js` | 1 つのクラスのコンストラクタ、メソッド、属性を読み取る |
| `packages/scratch-gui/src/lib/user-class/parse/yard.js` | YARD タグを読み、ブロックの形、入力欄、キーを決める |
| `packages/scratch-gui/src/lib/user-class/parse/comments.js` | コメント行を集める |
| `packages/scratch-gui/src/lib/user-class/parse/visibility.js` | `private` / `protected` / `public` を読み取る |
| `packages/scratch-gui/src/lib/user-class/parse/unsupported.js` | 「対応していないもの」を見つける |
| `packages/scratch-gui/src/lib/user-class/parse/{params,keys,nodes,source}.js` | 引数、ハッシュのキー、Prism のノードと位置を読む補助関数 |
| `packages/scratch-gui/src/lib/user-class/inheritance.js` | 親クラスのブロックを子クラスに引き継ぐ |
| `packages/scratch-gui/src/lib/user-class/model/opcode.js` | opcode を作る・読み取る |
| `packages/scratch-gui/src/lib/user-class/model/params.js` | 入力欄の種類、初期値、ラベルを決める |
| `packages/scratch-gui/src/lib/user-class/model/block-specs.js` | ブロックの定義（`BlockSpec`）とゴーストブロックを作る |
| `packages/scratch-gui/src/lib/user-class/model/palette.js` | 「クラス」カテゴリの見出しとブロックを並べる |
| `packages/scratch-gui/src/lib/user-class/registry.js` | クラス、エラー、使用中のブロックからレジストリを作る |
| `packages/scratch-gui/src/lib/user-class/registry-store.js` | レジストリを runtime に保存し、取得する |
| `packages/scratch-gui/src/lib/user-class/project-blocks.js` | 使用中のブロックと、変数に入っているクラスを調べる |
| `packages/scratch-gui/src/lib/user-class/builtin-names.js` | 最初からあるクラス名を調べる |
| `packages/scratch-gui/src/lib/user-class/messages.js` | パレットと `# SmT:` コメントのメッセージ。日本語は `src/locales/ja.js` と `ja-Hira.js`（不足はテストで分かる） |
| `packages/scratch-gui/src/lib/ruby-generator/smt_userclass.js` | ブロックから Ruby を生成する |
| `packages/scratch-gui/src/lib/ruby-to-blocks-converter/smt_userclass.js` | Ruby をブロックに変換する（コンバーターとフォールバック） |
| `packages/scratch-vm/src/extensions/smt_userclass/index.js` | レジストリの内容をブロックとして表示する |

レジストリは単純なデータだけを持ち、変更のたびに丸ごと置き換える。scratch-gui での読み書きは `registry-store.js` を通して行い、
VM の拡張機能は runtime から直接読む。

### opcode

    userclass_<クラス>__<メソッド>__<種類>

`<クラス>` はクラス名（モジュールの中なら `Shapes::Square`）、`<メソッド>` はメソッド名（コンストラクタは `initialize`）、`<種類>` は
次のいずれかである。

| 種類 | ブロック |
| --- | --- |
| `new` | `[obj] = Name.new ...` |
| `command`、`value`、`boolean` | メソッドの呼び出し（命令、値、真偽） |
| `static_command`、`static_value`、`static_boolean` | クラスメソッド（`def self.name`）の呼び出し。オブジェクトの入力欄はない |
| `key` | `obj.method[:key]` を出力する `[obj].method [key]` |

最初の `__` より前がクラス名、最後の `__` より後が種類なので、`parseOpcode` で正確に読み戻せる。

## 未確認

実際のボードではまだ動かしていない。特に、クラスメソッド（`def self.x`）、モジュール、セッター、`super`、Grove ドライバーからの
ファームウェアの C 関数の呼び出しは確認が必要である。
