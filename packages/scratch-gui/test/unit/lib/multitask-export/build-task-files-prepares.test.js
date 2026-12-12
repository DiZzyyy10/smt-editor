import RubyGenerator from '../../../../src/lib/ruby-generator';
import { buildMultitaskFiles } from '../../../../src/lib/multitask-export/build-task-files';

// これらのテストは実際の smt_mctboard.js 等のハードウェアオペコードには依存せず、
// 同じ「Generator.prepares_[key] = 宣言テキスト」という副作用パターンを模した
// 最小限のダミーオペコードを RubyGenerator に直接登録して検証する
// (scan-variable-usage.test.js が実ブロック形状に依存しないのと同じ方針)。
const registerTestOpcode = (opcode, fn) => {
    RubyGenerator[opcode] = fn;
};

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
    opcode: 'math_number',
    fields: { NUM: { value: String(value) } },
    inputs: {},
    shadow: true
});

const setVar = (id, variableId, valueBlockId, nextId = null) => ({
    id,
    opcode: 'data_setvariableto',
    next: nextId,
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: { VALUE: { block: valueBlockId } }
});

const stub = (id, opcode, nextId = null) => ({
    id,
    opcode,
    next: nextId,
    fields: {},
    inputs: {}
});

const ledWrite = (id, pin, onoff, nextId = null) => ({
    id,
    opcode: 'test_led_write',
    next: nextId,
    fields: { PIN: { value: String(pin) }, ONOFF: { value: String(onoff) } },
    inputs: {}
});

const swRead = (id, pin) => ({
    id,
    opcode: 'test_sw_read',
    fields: { PIN: { value: String(pin) } },
    inputs: {}
});

const dataVariable = (id, variableId) => ({
    id,
    opcode: 'data_variable',
    fields: { VARIABLE: { id: variableId, name: variableId } },
    inputs: {}
});

const ifElse = (id, conditionId, substackId, substack2Id, nextId = null) => ({
    id,
    opcode: 'control_if_else',
    next: nextId,
    fields: {},
    inputs: {
        CONDITION: { name: 'CONDITION', block: conditionId },
        SUBSTACK: { name: 'SUBSTACK', block: substackId },
        SUBSTACK2: { name: 'SUBSTACK2', block: substack2Id }
    }
});

const emptyStage = makeTarget({}, [], [], true);
const OPTIONS = { version: '2', requires: [], withSpriteNew: false };

describe('buildMultitaskFiles / hardware prepares_ promotion', () => {
    beforeEach(() => {
        registerTestOpcode('test_gpio13_write', () => {
            RubyGenerator.prepares_.led13 = 'gpio13 = GPIO.new(13, GPIO::OUT)';
            return 'gpio13.write(1)\n';
        });

        // i2c_lcd_init は自身の内部で i2c_init を呼び出し prepares_.i2c を
        // 先にセットしてから prepares_.i2c_lcd を返す (実物の
        // mctboard_i2c_lcd_init/mctboard_monitor の依存順を再現)。
        registerTestOpcode('test_i2c_init', () => 'i2c = I2C.new\n');
        registerTestOpcode('test_i2c_lcd_init', () => {
            RubyGenerator.prepares_.i2c = RubyGenerator.test_i2c_init();
            return 'aqm0802a = AQM0802A.new(i2c)\n';
        });
        registerTestOpcode('test_monitor', () => {
            RubyGenerator.prepares_.i2c_lcd = RubyGenerator.test_i2c_lcd_init();
            return 'aqm0802a.print("hi")\n';
        });

        // gps_init は 1 つの宣言で 2 つのローカル (gpio5, uart2) を宣言する
        // (実物の mctboard_gps_init を再現)。呼び出し側は uart2 のみを直接使う。
        registerTestOpcode('test_gps_init', () => 'gpio5 = GPIO.new(5, GPIO::OUT)\ngpio5.write(0)\nuart2 = UART.new(2, baudrate:9600)\nsleep(1)\n');
        registerTestOpcode('test_gps_puts', () => {
            RubyGenerator.prepares_.gps = RubyGenerator.test_gps_init();
            return 'uart2.puts("hi")\n';
        });

        // 実物の mctboard_led / mctboard_sw と同じ「PIN フィールドで分岐して
        // 自分の prepares_ キーだけを立てる」形のダミーオペコード。
        registerTestOpcode('test_led_write', block => {
            const pin = RubyGenerator.getFieldValue(block, 'PIN');
            const onoff = RubyGenerator.getFieldValue(block, 'ONOFF');
            RubyGenerator.prepares_[`led${pin}`] = `gpio${pin} = GPIO.new( ${pin}, GPIO::OUT )`;
            return `gpio${pin}.write(${onoff})\n`;
        });
        registerTestOpcode('test_sw_read', block => {
            const pin = RubyGenerator.getFieldValue(block, 'PIN');
            RubyGenerator.prepares_[`sw${pin}`] = `gpio${pin} = GPIO.new( ${pin}, GPIO::IN )`;
            return [`gpio${pin}.read == 1`, RubyGenerator.ORDER_ATOMIC];
        });
    });

    test('a prepare used by only one script stays local to that script, with no $ and no init.rb entry', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'gpiowrite1', 0, 0),
                gpiowrite1: stub('gpiowrite1', 'test_gpio13_write'),

                hat2: hat('hat2', 'set2', 0, 100),
                set2: setVar('set2', 'solo', 'num2'),
                num2: numLiteral('num2', 1)
            },
            ['hat1', 'hat2'],
            ['solo']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect(files['init.rb']).toBeUndefined();
        expect(files['task_01.rb']).toContain('gpio13 = GPIO.new(13, GPIO::OUT)');
        expect(files['task_01.rb']).toContain('gpio13.write(1)');
        expect(files['task_01.rb']).not.toContain('$gpio13');
        expect(files['task_02.rb']).not.toContain('gpio13');
    });

    test('a prepare used by two scripts is promoted to a $global and deduplicated into init.rb', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'gpiowrite1', 0, 0),
                gpiowrite1: stub('gpiowrite1', 'test_gpio13_write'),

                hat2: hat('hat2', 'gpiowrite2', 0, 100),
                gpiowrite2: stub('gpiowrite2', 'test_gpio13_write')
            },
            ['hat1', 'hat2'],
            []
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        expect((files['init.rb'].match(/\$gpio13 = GPIO\.new\(13, GPIO::OUT\)/g) || []).length).toBe(1);
        expect(files['task_01.rb']).not.toContain('gpio13 = GPIO.new');
        expect(files['task_01.rb']).toContain('$gpio13.write(1)');
        expect(files['task_02.rb']).not.toContain('gpio13 = GPIO.new');
        expect(files['task_02.rb']).toContain('$gpio13.write(1)');
    });

    test('a multi-identifier prepare shared by two scripts renames every identifier, including one never called directly', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'gpsputs1', 0, 0),
                gpsputs1: stub('gpsputs1', 'test_gps_puts'),

                hat2: hat('hat2', 'gpsputs2', 0, 100),
                gpsputs2: stub('gpsputs2', 'test_gps_puts')
            },
            ['hat1', 'hat2'],
            []
        );

        const { files } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        // declaration order preserved: gpio5 before uart2
        const initRb = files['init.rb'];
        expect(initRb.indexOf('$gpio5 = GPIO.new(5, GPIO::OUT)')).toBeGreaterThanOrEqual(0);
        expect(initRb.indexOf('$uart2 = UART.new(2, baudrate:9600)')).toBeGreaterThan(initRb.indexOf('$gpio5 = GPIO.new(5, GPIO::OUT)'));
        expect(initRb).toContain('$gpio5.write(0)');

        expect(files['task_01.rb']).toContain('$uart2.puts("hi")');
        expect(files['task_02.rb']).toContain('$uart2.puts("hi")');
        expect(files['task_01.rb']).not.toContain('gpio5');
        expect(files['task_01.rb']).not.toContain('uart2 =');
    });

    test('a user-defined Scratch variable that happens to share a prepare\'s identifier name is not corrupted', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'set1', 0, 0),
                set1: setVar('set1', 'gpio13', 'num1', 'gpiowrite1'),
                num1: numLiteral('num1', 0),
                gpiowrite1: stub('gpiowrite1', 'test_gpio13_write'),

                hat2: hat('hat2', 'gpiowrite2', 0, 100),
                gpiowrite2: stub('gpiowrite2', 'test_gpio13_write')
            },
            ['hat1', 'hat2'],
            ['gpio13']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);
        // the Scratch variable "gpio13" is only ever set in script 1, so it
        // stays local (@gpio13) -- it must NOT become @$gpio13.
        expect(files['task_01.rb']).toContain('@gpio13 = 0');
        expect(files['task_01.rb']).not.toContain('@$gpio13');
        // the hardware prepare "gpio13" is shared by both scripts, so it IS
        // promoted to a bare $gpio13.
        expect(files['task_01.rb']).toContain('$gpio13.write(1)');
        expect(files['task_02.rb']).toContain('$gpio13.write(1)');
    });

    test('two prepares set by the same dependency chain (i2c -> i2c_lcd) promote together, in order', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'monitor1', 0, 0),
                monitor1: stub('monitor1', 'test_monitor'),

                hat2: hat('hat2', 'monitor2', 0, 100),
                monitor2: stub('monitor2', 'test_monitor')
            },
            ['hat1', 'hat2'],
            []
        );

        const { files } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        const initRb = files['init.rb'];
        expect(initRb.indexOf('$i2c = I2C.new')).toBeGreaterThanOrEqual(0);
        expect(initRb.indexOf('$aqm0802a = AQM0802A.new($i2c)')).toBeGreaterThan(initRb.indexOf('$i2c = I2C.new'));

        expect(files['task_01.rb']).toContain('$aqm0802a.print("hi")');
        expect(files['task_02.rb']).toContain('$aqm0802a.print("hi")');
        expect(files['task_01.rb']).not.toContain('i2c =');
        expect(files['task_01.rb']).not.toContain('aqm0802a =');
    });

    test('nested if/else with 8 shared LED pins + 1 solo switch pin, matching a real user repro', () => {
        const sprite = makeTarget(
            {
                hat1: hat('hat1', 'ifelse1', 0, 0),
                ifelse1: ifElse('ifelse1', 'swread1', 'setadc0a', 'setadc0b'),
                swread1: swRead('swread1', 34),
                setadc0a: setVar('setadc0a', 'adc0', 'num0', 'led13w1'),
                num0: numLiteral('num0', 0),
                led13w1: ledWrite('led13w1', 13, 0, 'led12w1'),
                led12w1: ledWrite('led12w1', 12, 0, 'led14w1'),
                led14w1: ledWrite('led14w1', 14, 0, 'led27w1'),
                led27w1: ledWrite('led27w1', 27, 0, 'led26w1'),
                led26w1: ledWrite('led26w1', 26, 0, 'led25w1'),
                led25w1: ledWrite('led25w1', 25, 0, 'led33w1'),
                led33w1: ledWrite('led33w1', 33, 0, 'led32w1'),
                led32w1: ledWrite('led32w1', 32, 1, null),
                setadc0b: setVar('setadc0b', 'adc0', 'num1'),
                num1: numLiteral('num1', 1),

                hat2: hat('hat2', 'ifelse2', 0, 100),
                ifelse2: ifElse('ifelse2', 'adc0read2', 'led13w2a', 'led13w2b'),
                adc0read2: dataVariable('adc0read2', 'adc0'),
                led13w2a: ledWrite('led13w2a', 13, 0, 'led12w2a'),
                led12w2a: ledWrite('led12w2a', 12, 0, 'led14w2a'),
                led14w2a: ledWrite('led14w2a', 14, 0, 'led27w2a'),
                led27w2a: ledWrite('led27w2a', 27, 0, 'led26w2a'),
                led26w2a: ledWrite('led26w2a', 26, 0, 'led25w2a'),
                led25w2a: ledWrite('led25w2a', 25, 0, 'led33w2a'),
                led33w2a: ledWrite('led33w2a', 33, 0, 'led32w2a'),
                led32w2a: ledWrite('led32w2a', 32, 0, null),
                led13w2b: ledWrite('led13w2b', 13, 1, 'led12w2b'),
                led12w2b: ledWrite('led12w2b', 12, 1, 'led14w2b'),
                led14w2b: ledWrite('led14w2b', 14, 0, 'led27w2b'),
                led27w2b: ledWrite('led27w2b', 27, 0, 'led26w2b'),
                led26w2b: ledWrite('led26w2b', 26, 0, 'led25w2b'),
                led25w2b: ledWrite('led25w2b', 25, 0, 'led33w2b'),
                led33w2b: ledWrite('led33w2b', 33, 0, 'led32w2b'),
                led32w2b: ledWrite('led32w2b', 32, 0, null)
            },
            ['hat1', 'hat2'],
            ['adc0']
        );

        const { files, conflicts } = buildMultitaskFiles(sprite, emptyStage, OPTIONS);

        expect(conflicts).toEqual([]);

        const ledPins = [13, 12, 14, 27, 26, 25, 33, 32];
        const initRb = files['init.rb'];
        ledPins.forEach(pin => {
            expect(initRb).toContain(`$gpio${pin} = GPIO.new( ${pin}, GPIO::OUT )`);
        });
        // the switch pin is read by only one script, so it must stay local, not promoted
        expect(initRb).not.toContain('gpio34');

        const task1 = files['task_01.rb'];
        expect(task1).toContain('gpio34 = GPIO.new( 34, GPIO::IN )');
        expect(task1).toContain('if gpio34.read == 1');
        expect(task1).toContain('$adc0 = 0');
        expect(task1).toContain('$adc0 = 1');
        expect(task1).toContain('$gpio32.write(1)');
        ledPins.forEach(pin => {
            expect(task1).not.toContain(`gpio${pin} = GPIO.new`);
        });

        const task2 = files['task_02.rb'];
        expect(task2).toContain('if $adc0');
        expect(task2).toContain('$gpio13.write(1)');
        expect(task2).toContain('$gpio12.write(1)');
        ledPins.forEach(pin => {
            expect(task2).not.toContain(`gpio${pin} = GPIO.new`);
        });
    });
});
