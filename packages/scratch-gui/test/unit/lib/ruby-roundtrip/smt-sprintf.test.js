// The sprintf block (unifiedapi_sprintf): each value keeps what it is, so the Ruby comes back as written.
import {makeSpriteTarget, makeConverter, setupRubyGenerator, expectRoundTrip} from '../../helpers/ruby-roundtrip-helper';
import RubyGenerator from '../../../../src/lib/ruby-generator';

describe('Ruby Roundtrip: sprintf', () => {
    let target;
    let runtime;
    let converter;

    beforeEach(() => {
        ({target, runtime} = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, {version: 2});
    });

    test.each([
        'puts(sprintf("%02d", 5))',
        'puts(sprintf("%02d:%02d:%02d", 1, 2, 3))',
        'n = 3\nputs(sprintf("%02d-%s", n + 1, "x"))',
        'puts(sprintf("%s", :a))',
        'puts(sprintf("%.1f", 1.0))',
        'puts(sprintf("a"))'
    ])('%s', async ruby => {
        await expectRoundTrip(converter, target, ruby);
    });

    // Type into the value slots of a sprintf block, as on a block from the palette, and read the Ruby.
    const typeIntoSlots = async (format, ...typed) => {
        await expectRoundTrip(converter, target, `puts(sprintf(${JSON.stringify(format)}, "a", "b", "c", "d"))`,
            `puts(sprintf(${JSON.stringify(format)}, "a", "b", "c", "d"))`);
        const blocks = target.blocks;
        const sprintf = Object.values(blocks._blocks).find(b => b.opcode === 'unifiedapi_sprintf');
        ['A1', 'A2', 'A3', 'A4'].forEach((name, index) => {
            blocks.getBlock(sprintf.inputs[name].block).fields.TEXT.value = typed[index] || '';
        });
        return RubyGenerator.targetToCode(target, {version: '2'}).trim();
    };

    test.each([
        ['%s %02d', ['ab', '5'], 'puts(sprintf("%s %02d", "ab", 5))'],
        ['%s', ['5'], 'puts(sprintf("%s", "5"))'],
        ['%% %d %.1f', ['-3', '1.50'], 'puts(sprintf("%% %d %.1f", -3, 1.50))'],
        ['%02d %d %02x', ['08', '0', '0x1A'], 'puts(sprintf("%02d %d %02x", 8, 0, 0x1A))'],
        ['%d', ['abc'], 'puts(sprintf("%d", "abc"))'],
        ['%s %d', ['', '7'], 'puts(sprintf("%s %d", "7"))']
    ])('typed into %s: %p', async (format, typed, ruby) => {
        expect(await typeIntoSlots(format, ...typed)).toBe(ruby);
    });

    test('slots that Ruby left unused take text', async () => {
        await expectRoundTrip(converter, target, 'puts(sprintf("%d %s", 1))');
        const sprintf = Object.values(target.blocks._blocks).find(b => b.opcode === 'unifiedapi_sprintf');
        ['A2', 'A3', 'A4'].forEach(name => {
            expect(target.blocks.getBlock(sprintf.inputs[name].block).opcode).toBe('text');
        });
    });

    test('more than four values, or nil, is refused', async () => {
        expect(await converter.targetCodeToBlocks(target, 'puts(sprintf("%d", 1, 2, 3, 4, 5))')).toBe(false);
        expect(await converter.targetCodeToBlocks(target, 'puts(sprintf("%d", nil))')).toBe(false);
    });
});
