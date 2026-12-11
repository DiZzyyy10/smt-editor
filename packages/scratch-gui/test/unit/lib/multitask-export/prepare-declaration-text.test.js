import { parsePrepareIdentifiers, renameIdentifiersToGlobal } from '../../../../src/lib/multitask-export/prepare-declaration-text';

describe('parsePrepareIdentifiers', () => {
    test('extracts a single identifier from a single-line declaration', () => {
        expect(parsePrepareIdentifiers('gpio13 = GPIO.new( 13, GPIO::OUT )')).toEqual(['gpio13']);
    });

    test('extracts multiple identifiers from a multi-line declaration, in order, ignoring non-assignment lines', () => {
        const declarationText =
            'gpio5 = GPIO.new(5, GPIO::OUT)\n' +
            'gpio5.write(0)\n' +
            'uart2 = UART.new(2, baudrate:9600)\n' +
            'sleep(1) \n';

        expect(parsePrepareIdentifiers(declarationText)).toEqual(['gpio5', 'uart2']);
    });

    test('does not spuriously extract a name that is already dollar-prefixed on the right-hand side', () => {
        const declarationText = 'spi = SPI.new(miso_pin:19, mosi_pin:23, clk_pin:18)\n' + "sdspi = SDSPI.new($spi, cs_pin:2, mount_point:'/sdcard')\n";

        expect(parsePrepareIdentifiers(declarationText)).toEqual(['spi', 'sdspi']);
    });
});

describe('renameIdentifiersToGlobal', () => {
    test('renames a bare identifier everywhere it appears as a whole word', () => {
        const text = 'gpio13 = GPIO.new(13, GPIO::OUT)\ngpio13.write(1)\n';

        expect(renameIdentifiersToGlobal(text, ['gpio13'])).toBe('$gpio13 = GPIO.new(13, GPIO::OUT)\n$gpio13.write(1)\n');
    });

    test('does not corrupt an already-sigiled occurrence of the same literal name', () => {
        // A user's own Scratch variable named exactly "gpio13" renders as
        // `@gpio13` (or `$gpio13` if promoted). A plain \b regex would still
        // match inside it since `@`/`$` are non-word characters, producing
        // broken Ruby like `@$gpio13`.
        const text = '@gpio13 = 0\ngpio13 = GPIO.new(13, GPIO::OUT)\n';

        expect(renameIdentifiersToGlobal(text, ['gpio13'])).toBe('@gpio13 = 0\n$gpio13 = GPIO.new(13, GPIO::OUT)\n');
    });

    test('renames multiple identifiers independently in one call', () => {
        const text = 'gpio5 = GPIO.new(5, GPIO::OUT)\nuart2 = UART.new(2, baudrate:9600)\nuart2.puts("hi")\n';

        expect(renameIdentifiersToGlobal(text, ['gpio5', 'uart2'])).toBe(
            '$gpio5 = GPIO.new(5, GPIO::OUT)\n$uart2 = UART.new(2, baudrate:9600)\n$uart2.puts("hi")\n'
        );
    });

    test('does not partially match a name that is a substring of another identifier', () => {
        const text = 'gpio1 = GPIO.new(1, GPIO::OUT)\ngpio13 = GPIO.new(13, GPIO::OUT)\n';

        expect(renameIdentifiersToGlobal(text, ['gpio1'])).toBe('$gpio1 = GPIO.new(1, GPIO::OUT)\ngpio13 = GPIO.new(13, GPIO::OUT)\n');
    });
});
