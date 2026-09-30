import RubyGenerator from "../ruby-generator";

// unifiedapi_* オペコード -> リソースキーの導出方法。
// pinInput 系は PIN/UART の入力ブロック (通常は math_integer シャドウ) の値を
// キーに使う。constantKey 系は i2c/spi のようにボードに 1 つしか無い
// シングルトンリソースで、ピン番号の概念が無い。
const RESOURCE_OPCODES = {
    unifiedapi_gpio_init: { pinInput: "PIN", prefix: "gpio" },
    unifiedapi_gpio_write: { pinInput: "PIN", prefix: "gpio" },
    unifiedapi_gpio_read: { pinInput: "PIN", prefix: "gpio" },
    unifiedapi_pwm_init: { pinInput: "PIN", prefix: "pwm" },
    unifiedapi_pwm_duty: { pinInput: "PIN", prefix: "pwm" },
    unifiedapi_pwm_frequency: { pinInput: "PIN", prefix: "pwm" },
    unifiedapi_pwm_pulse: { pinInput: "PIN", prefix: "pwm" },
    unifiedapi_adc_init: { pinInput: "PIN", prefix: "adc" },
    unifiedapi_adc_raw: { pinInput: "PIN", prefix: "adc" },
    unifiedapi_adc_volt: { pinInput: "PIN", prefix: "adc" },
    unifiedapi_uart_init: { pinInput: "UART", prefix: "uart" },
    unifiedapi_uart_puts: { pinInput: "UART", prefix: "uart" },
    unifiedapi_uart_gets: { pinInput: "UART", prefix: "uart" },
    unifiedapi_uart_clear: { pinInput: "UART", prefix: "uart" },
    unifiedapi_i2c_init: { constantKey: "i2c" },
    unifiedapi_i2c_write: { constantKey: "i2c" },
    unifiedapi_i2c_read: { constantKey: "i2c" },
    unifiedapi_spi_init: { constantKey: "spi" },
    unifiedapi_spi_write: { constantKey: "spi" },
    unifiedapi_spi_read: { constantKey: "spi" },
};

/**
 * スクリプトが参照している unifiedapi_* のリソースキー（宣言側・使用側の
 * 両方）を列挙する。smt_mctboard.js 系の prepares_ ベースの検出と違い、
 * コード生成の副作用に依存せずブロック構造だけで判定するため、
 * 「宣言 (init) は別スクリプト、使用 (write/read) はこちら」という
 * unifiedapi_* 特有の構成でも正しく検出できる。
 * @param {Target} target - 対象ターゲット。
 * @param {string} topBlockId - スクリプトのトップブロック ID。
 * @returns {Set<string>} 参照されているリソースキー。
 */
export const findUnifiedapiResourceKeys = (target, topBlockId) => {
    RubyGenerator.currentTarget = target;
    const topBlock = target.blocks.getBlock(topBlockId);
    const keys = new Set();

    RubyGenerator.getDescendants(topBlock, true).forEach((block) => {
        const spec = RESOURCE_OPCODES[block.opcode];
        if (!spec) return;

        if (spec.constantKey) {
            keys.add(spec.constantKey);
            return;
        }

        // PIN/UART は通常 math_integer のシャドウブロックとして渡ってくる
        // (Ruby -> ブロック変換側の保証)。リテラルでない場合 (変数や式が
        // 差し込まれている場合) はどのキーか静的に判定できないため諦める --
        // コード生成を実際に走らせない限り値が分からないので、無理に
        // 決め打ちしない。
        const pinBlock = RubyGenerator.getInputTargetBlock(block, spec.pinInput);
        if (!pinBlock || pinBlock.opcode !== "math_integer") return; // if there is more expressions in there, then give up

        keys.add(`${spec.prefix}${RubyGenerator.getFieldValue(pinBlock, "NUM")}`);
    });

    return keys;
};
