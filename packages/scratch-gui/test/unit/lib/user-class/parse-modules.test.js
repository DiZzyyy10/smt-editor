import RubyParser from '../../../../src/lib/ruby-parser';
import {makeSource} from '../../../../src/lib/user-class/parse/source';
import {readCommentLines} from '../../../../src/lib/user-class/parse/comments';
import {hasUnslottedParams, paramsOf} from '../../../../src/lib/user-class/parse/params';
import {hashKeysInInitialize} from '../../../../src/lib/user-class/parse/keys';
import {bodyStatements, statementsOf} from '../../../../src/lib/user-class/parse/nodes';

let prism;
beforeAll(async () => {
    prism = await RubyParser.loadPrism();
});

const parsed = source => {
    const res = prism.parse(source);
    const src = makeSource(source);
    return {res, src, commentLines: readCommentLines(res, source, src), statements: res.value.statements.body};
};

describe('makeSource', () => {
    test('lines and text are right when the source has Japanese in it (prism counts bytes)', () => {
        const source = '# 再現性設定\nclass A\n  def よむ; end\nend';
        const {res, src} = parsed(source);
        const cls = res.value.statements.body[0];
        expect(src.lineOf(cls.location.startOffset)).toBe(2);
        expect(src.slice(cls.constantPath.location)).toBe('A');
        const def = cls.body.body[0];
        expect(src.slice(def.location)).toBe('def よむ; end');
        expect(src.lineOf(def.location.startOffset)).toBe(3);
    });
});

describe('comment lines', () => {
    test('only lines that hold nothing but a comment are comment lines', () => {
        const {commentLines} = parsed('# one\nx = 1 # not this\n  # two\n');
        expect([...commentLines.entries()]).toEqual([[1, '# one'], [3, '# two']]);
    });
});

describe('parameters and hash keys', () => {
    const def = source => parsed(source).statements[0];

    test('paramsOf reads every kind in the order written, defaults as text', () => {
        const {src, statements} = parsed('def m(a, b = 2 + 1, *r, c:, d: :x, **o, &blk); end');
        expect(paramsOf(statements[0], src).map(p => [p.name, p.kind, p.default])).toEqual([
            ['a', 'req', null], ['b', 'opt', '2 + 1'], ['r', 'rest', null], ['c', 'keyreq', null],
            ['d', 'key', ':x'], ['o', 'keyrest', null], ['blk', 'block', null]
        ]);
        expect(paramsOf(def('def m; end'), src)).toEqual([]);
    });

    test('splat, double splat and block parameters have no slot', () => {
        expect(hasUnslottedParams([{kind: 'req'}, {kind: 'key'}])).toBe(false);
        expect(hasUnslottedParams([{kind: 'req'}, {kind: 'rest'}])).toBe(true);
        expect(hasUnslottedParams([{kind: 'block'}])).toBe(true);
    });

    test('hashKeysInInitialize reads symbol keys, and skips every other hash', () => {
        const keys = source => hashKeysInInitialize(def(source));
        expect(keys('def initialize; @a = {x: 1, y: 2}; @b = {"s" => 1}; @c = {}; @d = {x: 1, **o}; end'))
            .toEqual({'@a': ['x', 'y']});
    });
});

describe('statementsOf and bodyStatements', () => {
    test('a body with rescue is read through its BeginNode', () => {
        const [def] = parsed('def a\n  x = 1\nrescue\n  y = 2\nend').statements;
        expect(statementsOf(def)).toHaveLength(1);
        expect(bodyStatements(null)).toEqual([]);
        expect(statementsOf(parsed('def a; end').statements[0])).toEqual([]);
    });
});
