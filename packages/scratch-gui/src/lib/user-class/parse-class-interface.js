// === SmT: 貼り付けた Ruby のクラス定義を読み取る ===
import {ClassNode, ModuleNode} from '@ruby/prism/src/nodes.js';
import PrismErrorTranslator from '../ruby-to-blocks-converter/prism-error-translator.js';
import {translate} from './messages.js';
import {makeSource} from './parse/source.js';
import {readCommentLines} from './parse/comments.js';
import {bodyStatements} from './parse/nodes.js';
import {ClassReader} from './parse/class-reader.js';
import {describeTopLevelStatement} from './parse/unsupported.js';

/**
 * クラス定義から、ブロックにするコンストラクタとメソッドを読み取る。
 * @param {Function} parse - Prism の parse(source)。
 * @param {string} source - Ruby のソース。
 * @param {string[]} hardware - ハードウェアのクラス名。
 * @returns {{classes: object[], errors: object[], warnings: object[]}} クラスの情報、構文エラー、警告。
 */
export const parseClassInterface = (parse, source, hardware = []) => {
    const src = makeSource(source);
    const res = parse(source);
    if (res.errors.length > 0) {
        const syntax = new PrismErrorTranslator(translate);
        return {
            classes: [],
            errors: res.errors.map(e => ({message: syntax.translate(e.message), line: src.lineOf(e.location.startOffset)})),
            warnings: []
        };
    }

    const context = {src, commentLines: readCommentLines(res, source, src), hardware};
    const classes = [];
    const warnings = [];
    // `module Shapes` の中のクラスは Shapes::Square になる
    const visit = (node, prefix) => {
        if (node instanceof ModuleNode) {
            const namespace = `${prefix}${src.slice(node.constantPath.location)}::`;
            bodyStatements(node.body).forEach(child => visit(child, namespace));
        } else if (node instanceof ClassNode) {
            classes.push(new ClassReader(node, prefix, context).read());
        } else {
            const text = describeTopLevelStatement(node, src.slice);
            if (text) warnings.push({line: src.lineOf(node.location.startOffset), message: text});
        }
    };
    res.value.statements.body.forEach(node => visit(node, ''));
    return {classes, errors: [], warnings};
};
