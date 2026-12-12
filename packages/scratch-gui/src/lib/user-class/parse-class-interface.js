// === Smalruby: This file is Smalruby-specific (reads the public interface of a pasted Ruby class) ===
import {ClassNode, ModuleNode} from '@ruby/prism/src/nodes.js';
import PrismErrorTranslator from '../ruby-to-blocks-converter/prism-error-translator.js';
import {translate} from './messages.js';
import {makeSource} from './parse/source.js';
import {readCommentLines} from './parse/comments.js';
import {bodyStatements} from './parse/nodes.js';
import {ClassReader} from './parse/class-reader.js';
import {describeTopLevelStatement} from './parse/unsupported.js';

/**
 * Read the interface of every class in the source: constructor parameters and the public methods that become blocks.
 * Method bodies are not interpreted. A public method gets a block when the YARD comment directly above it has `@return`,
 * which also says the shape of the block; `private` and `@api private` hide it.
 *
 * What each part of the reading does lives in `parse/`: class-reader.js reads one class, yard.js the YARD tags,
 * visibility.js and unsupported.js recognise what the class body may contain.
 * @param {Function} parse - Prism parse(source).
 * @param {string} source - Ruby source (the text of one Stage comment).
 * @param {string[]} hardware - The classes of the hardware handles (see hardwareClassNames in builtin-names.js).
 * @returns {{classes: object[], errors: object[], warnings: object[]}} Interfaces; syntax errors (then classes is empty);
 *     and warnings `{line, message}` about statements outside any class that make something class-like.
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
    // `module Shapes` around classes is a namespace: the class is Shapes::Square, called as Shapes::Square.new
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
