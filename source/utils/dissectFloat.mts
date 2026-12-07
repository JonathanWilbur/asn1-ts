/**
 * @summary Dissects a JavaScript number into its IEEE 754 sign, exponent, and mantissa components
 * @description
 * Used for ASN.1 `REAL` encoding/decoding.
 * For a finite value, the magnitude is `mantissa * 2 ** exponent`.
 * @param {number} value - The number to dissect.
 * @returns {Object} The float components.
 * @function
 */
export default
function dissectFloat (value: number): { negative: boolean; exponent: number; mantissa: number } {
    const bits = new DataView(new ArrayBuffer(8));
    bits.setFloat64(0, value, false);
    const high: number = bits.getUint32(0, false);
    const low: number = bits.getUint32(4, false);
    const exponentBits: number = (high >>> 20) & 0x7FF;
    const fraction: number = ((high & 0xFFFFF) * 0x100000000) + low;
    const subnormal: boolean = exponentBits === 0;
    return {
        negative: (high >>> 31) !== 0,
        exponent: subnormal ? -1074 : exponentBits - 1075,
        mantissa: subnormal ? fraction : 0x10000000000000 + fraction,
    };
}
