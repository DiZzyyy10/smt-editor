import RubyGenerator from '../../../../src/lib/ruby-generator';

const makeTarget = blockById => ({
    isStage: false,
    comments: {},
    variables: {},
    blocks: {
        getInputs: block => block.inputs || {},
        getBlock: id => blockById[id]
    }
});

const numLiteral = (id, value) => ({
    id,
    opcode: 'math_integer',
    fields: { NUM: { value: String(value) } },
    inputs: {},
    shadow: true
});

describe('smt_unifiedapi.js', () => {
    beforeEach(() => {
        RubyGenerator.isMultitaskExport = false;
        RubyGenerator.prepares_ = {};
    });

    describe('unifiedapi_gpio_init (parameterized key)', () => {
        const buildBlock = () => ({
            id: 'init1',
            opcode: 'unifiedapi_gpio_init',
            fields: { DIRECTION: { value: 'GPIO::OUT' } },
            inputs: { PIN: { block: 'pin5' } }
        });

        test('returns the declaration inline when isMultitaskExport is unset/false', () => {
            RubyGenerator.currentTarget = makeTarget({ pin5: numLiteral('pin5', 5) });

            const code = RubyGenerator.unifiedapi_gpio_init(buildBlock());

            expect(code).toBe('gpio5 = GPIO.new( 5, GPIO::OUT )\n');
            expect(RubyGenerator.prepares_).toEqual({});
        });

        test('sets prepares_ and returns an empty string when isMultitaskExport is true', () => {
            RubyGenerator.currentTarget = makeTarget({ pin5: numLiteral('pin5', 5) });
            RubyGenerator.isMultitaskExport = true;

            const code = RubyGenerator.unifiedapi_gpio_init(buildBlock());

            expect(code).toBe('');
            expect(RubyGenerator.prepares_.gpio5).toBe('gpio5 = GPIO.new( 5, GPIO::OUT )\n');
        });
    });

    describe('unifiedapi_pwm_init (parameterized key, multiple value inputs)', () => {
        const buildTarget = () =>
            makeTarget({
                pin12: numLiteral('pin12', 12),
                timer0: numLiteral('timer0', 0),
                freq5000: numLiteral('freq5000', 5000),
                duty50: numLiteral('duty50', 50)
            });

        const buildBlock = () => ({
            id: 'pwminit1',
            opcode: 'unifiedapi_pwm_init',
            fields: {},
            inputs: {
                PIN: { block: 'pin12' },
                TIMER: { block: 'timer0' },
                FREQ: { block: 'freq5000' },
                DUTY: { block: 'duty50' }
            }
        });

        test('returns the declaration inline when isMultitaskExport is unset/false', () => {
            RubyGenerator.currentTarget = buildTarget();

            const code = RubyGenerator.unifiedapi_pwm_init(buildBlock());

            expect(code).toBe('pwm12 = PWM.new( 12, timer:0, frequency:5000, duty:50 )\n');
            expect(RubyGenerator.prepares_).toEqual({});
        });

        test('sets prepares_ and returns an empty string when isMultitaskExport is true', () => {
            RubyGenerator.currentTarget = buildTarget();
            RubyGenerator.isMultitaskExport = true;

            const code = RubyGenerator.unifiedapi_pwm_init(buildBlock());

            expect(code).toBe('');
            expect(RubyGenerator.prepares_.pwm12).toBe('pwm12 = PWM.new( 12, timer:0, frequency:5000, duty:50 )\n');
        });
    });

    describe('unifiedapi_i2c_init (constant key, pins as arguments)', () => {
        const buildBlock = () => ({
            id: 'i2cinit1',
            opcode: 'unifiedapi_i2c_init',
            fields: {},
            inputs: { SDA: { block: 'sda21' }, SCL: { block: 'scl22' } }
        });
        const buildTarget = () => makeTarget({ sda21: numLiteral('sda21', 21), scl22: numLiteral('scl22', 22) });

        test('returns the declaration inline when isMultitaskExport is unset/false', () => {
            RubyGenerator.currentTarget = buildTarget();

            const code = RubyGenerator.unifiedapi_i2c_init(buildBlock());

            expect(code).toBe('i2c = I2C.new(sda_pin: 21, scl_pin: 22)\n');
            expect(RubyGenerator.prepares_).toEqual({});
        });

        test('sets prepares_ and returns an empty string when isMultitaskExport is true', () => {
            RubyGenerator.currentTarget = buildTarget();
            RubyGenerator.isMultitaskExport = true;

            const code = RubyGenerator.unifiedapi_i2c_init(buildBlock());

            expect(code).toBe('');
            expect(RubyGenerator.prepares_.i2c).toBe('i2c = I2C.new(sda_pin: 21, scl_pin: 22)\n');
        });
    });
});
