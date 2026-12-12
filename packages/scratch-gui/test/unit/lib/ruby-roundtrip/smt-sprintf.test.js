// The sprintf block (unifiedapi_sprintf): each value keeps what it is, so the Ruby comes back as written.
import {makeSpriteTarget, makeConverter, setupRubyGenerator, expectRoundTrip} from '../../helpers/ruby-roundtrip-helper';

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

    test('more than four values, or nil, is refused', async () => {
        expect(await converter.targetCodeToBlocks(target, 'puts(sprintf("%d", 1, 2, 3, 4, 5))')).toBe(false);
        expect(await converter.targetCodeToBlocks(target, 'puts(sprintf("%d", nil))')).toBe(false);
    });
});
