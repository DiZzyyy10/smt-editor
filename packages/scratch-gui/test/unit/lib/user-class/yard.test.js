import {hashKeysOf, readYard, shapeOfReturn, slotsOfTypes, splitTypes} from '../../../../src/lib/user-class/parse/yard';

// 10 行目の上にあるコメント行
const above = (...lines) => new Map(lines.map((text, i) => [10 - lines.length + i, text]));
const read = (...lines) => readYard(above(...lines), 10);

describe('readYard', () => {
    test('no comment, or a comment without tags', () => {
        expect(readYard(new Map(), 10)).toMatchObject({isPrivate: false, returns: null});
        expect(read('# Reads the sensor.')).toMatchObject({isPrivate: false, returns: null});
    });

    test('the types of @return, with a description around them', () => {
        expect(read('# Reads.', '# @return [Float, nil] degrees [C]').returns).toEqual(['Float', 'nil']);
        expect(read('#@return [Array<Integer>]').returns).toEqual(['Array<Integer>']);
    });

    test('several @return tags add up', () => {
        expect(read('# @return [Integer] the level', '# @return [nil] when off').returns).toEqual(['Integer', 'nil']);
    });

    test('the text of the first @note is the label; later ones are ignored', () => {
        expect(read('# Reads.', '# @note センサから値を読み取る', '# @note wait 15 ms', '# @return [Float]').note).toBe('センサから値を読み取る');
        expect(read('# @note 温度を', '#   読む').note).toBe('温度を 読む');
        expect(read('# @note "quoted"').note).toBe('"quoted"');
        expect(read('# @note', '# @note second').note).toBe('');
        expect(read('# @return [Float]').note).toBe('');
    });

    test('a @return without a type is not a @return, and its line is known', () => {
        expect(read('# @return the weight')).toMatchObject({returns: null, untypedReturn: 9});
        expect(read('# @return []')).toMatchObject({returns: null, untypedReturn: 9});
    });

    test('a tag goes on in the lines that are indented more', () => {
        expect(read('# @return [Hash{:x => Float,', '#   :y => Float}]', '# text').returns).toEqual(['Hash{:x => Float, :y => Float}']);
        expect(read('# @overload read(n)', '#   @return [Float]').returns).toBeNull();
    });

    test('@api private and @private', () => {
        expect(read('# @api private').isPrivate).toBe(true);
        expect(read('# @private').isPrivate).toBe(true);
        expect(read('# @api public').isPrivate).toBe(false);
    });

    test('@param, with the name or the type first', () => {
        const {params} = read('# @param i2c [I2C] the bus', '# @param [Integer, nil] n how often', '# @param *rest [String]', '# @param mode the [old] one');
        expect(params.map(p => [p.name, p.types, p.line])).toEqual([
            ['i2c', ['I2C'], 6], ['n', ['Integer', 'nil'], 7], ['rest', ['String'], 8], ['mode', [], 9]
        ]);
    });

    test('only the comment directly above counts', () => {
        expect(readYard(new Map([[7, '# @return [Float]'], [9, '# text']]), 10).returns).toBeNull();
    });
});

describe('types', () => {
    test('splitTypes keeps what is inside brackets together', () => {
        expect(splitTypes('Integer, Array<String, Symbol>, nil')).toEqual(['Integer', 'Array<String, Symbol>', 'nil']);
        expect(splitTypes('Hash{:x, :y => Float}, nil')).toEqual(['Hash{:x, :y => Float}', 'nil']);
    });

    test.each([
        ['command', ['void']], ['command', ['nil']],
        ['boolean', ['Boolean']], ['boolean', ['true', 'false']], ['boolean', ['TrueClass', 'FalseClass']],
        ['boolean', ['Boolean', 'nil']],
        ['value', ['Float']], ['value', ['Integer', 'nil']], ['value', ['self']], ['value', ['Boolean', 'Integer']]
    ])('%s for %j', (shape, types) => {
        expect(shapeOfReturn(types)).toBe(shape);
    });

    test.each([
        [['number'], ['Integer']], [['number'], ['Integer', 'Float']], [['number'], ['Numeric', 'nil']],
        [['text'], ['String']], [['symbol'], ['Symbol']], [['symbol'], [':fast', ':slow']],
        [['array'], ['Array']], [['array'], ['Array<Integer>']], [['handle'], ['I2C']],
        [[null], ['Hash']], [['number', 'text'], ['Integer', 'String']], [[], []]
    ])('slots %j for %j', (slots, types) => {
        expect(slotsOfTypes(types, ['I2C', 'GPIO'])).toEqual(slots);
    });

    test('the keys of a hash type', () => {
        expect(hashKeysOf(['Hash{:x, :y, :z => Float}'])).toEqual(['x', 'y', 'z']);
        expect(hashKeysOf(['Hash{:x => Float, :n => Integer}', 'nil'])).toEqual(['x', 'n']);
        expect(hashKeysOf(['Hash{:x => Float; :n => Integer}'])).toEqual(['x', 'n']);
        expect(hashKeysOf(['Hash{Symbol => Float}'])).toBeNull();
        expect(hashKeysOf(['Float'])).toBeNull();
    });
});
