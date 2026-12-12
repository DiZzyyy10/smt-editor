import {messages as converterMessages} from '../../../../src/lib/ruby-to-blocks-converter/converter-errors';
import {messages, setLanguage, translate} from '../../../../src/lib/user-class/messages';
import {warningLabels} from '../../../../src/lib/user-class/model/palette';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const placeholders = text => [...new Set(text.replace(/\s/g, '').match(/\{\w+\}/g) || [])].sort();
const all = Object.values(messages).concat(
    Object.keys(converterMessages).filter(key => key.startsWith('userClass'))
        .map(key => converterMessages[key])
);

describe('the texts of the pasted-class feature', () => {
    afterEach(() => setLanguage(null));

    test.each([['ja', ja], ['ja-Hira', jaHira]])('every text has a translation with the same values: %s', (name, locale) => {
        all.forEach(({id, defaultMessage}) => {
            expect([id, placeholders(locale[id] || '')]).toEqual([id, placeholders(defaultMessage)]);
            expect(locale[id]).toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/);
        });
    });

    test('the language can be switched back and forth', () => {
        const text = () => translate(messages.notOnBoard, {NAME: 'Struct'});
        expect(text()).toBe('Struct is not in mruby/c');
        setLanguage(ja);
        expect(text()).toBe('Struct は mruby/c にありません');
        setLanguage({});
        expect(text()).toBe('Struct is not in mruby/c');
    });

    test('a Japanese warning is cut into lines that fit, though it has no spaces', () => {
        setLanguage(ja);
        const lines = warningLabels(translate(messages.attrWriter, {NAME: 'scale'})).map(entry => entry.text);
        expect(lines.length).toBeGreaterThan(1);
        lines.forEach(line => expect(line.length).toBeLessThan(39));
        expect(lines.join('').replace(/[⚠\s]/g, '')).toBe(
            translate(messages.attrWriter, {NAME: 'scale'}).replace(/\s/g, ''));
    });
});
