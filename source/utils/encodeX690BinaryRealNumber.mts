import dissectFloat from "./dissectFloat.mjs";
import { ASN1SpecialRealValue } from "../values.mjs";
import type { SingleThreadUint8Array } from "../macros.mjs";

/**
 * @summary Encodes a JavaScript number as an ASN.1 `REAL` value using X.690 binary encoding
 * @description
 * Handles special values and normalization as per ITU X.690.
 * @param {number} value - The number to encode.
 * @returns {Uint8Array<ArrayBuffer>} The encoded REAL value bytes.
 * @function
 */
export default
function encodeX690BinaryRealNumber (value: number): SingleThreadUint8Array {
    if (value === 0.0) {
        return Object.is(value, -0)
            ? new Uint8Array([ ASN1SpecialRealValue.minusZero ])
            : new Uint8Array(0);
    } else if (Number.isNaN(value)) {
        return new Uint8Array([ ASN1SpecialRealValue.notANumber ]);
    } else if (value === Infinity) {
        return new Uint8Array([ ASN1SpecialRealValue.plusInfinity ]);
    } else if (value === -Infinity) {
        return new Uint8Array([ ASN1SpecialRealValue.minusInfinity ]);
    }
    const floatComponents = dissectFloat(value);
    // JavaScript bitwise operators convert numbers to 32-bit integers. `>>> 0`
    // shifts by zero and returns the least significant 32 bits as an unsigned
    // number (equivalent to mantissa modulo 2^32). For example, the low word
    // of 2^32 + 8 is 8. The original 53-bit mantissa remains unchanged.
    const low: number = floatComponents.mantissa >>> 0;
    // If the low word is zero, the least significant set bit is in the upper
    // bits. Otherwise it is in the low word.
    const word: number = low || Math.floor(floatComponents.mantissa / 0x100000000);
    // `word & -word` isolates that bit; clz32 gives its position. Add 32 when
    // inspecting the upper word. Dividing by 2^trailingZeroes and increasing
    // the exponent by the same amount preserves the value and makes the
    // mantissa odd, as required for canonical binary REAL encodings.
    const trailingZeroes: number = (low ? 0 : 32) + 31 - Math.clz32(word & -word);
    let mantissa: number = floatComponents.mantissa / (2 ** trailingZeroes);
    const exponent: number = floatComponents.exponent + trailingZeroes;
    const singleByteExponent: boolean = (
        (exponent <= 127)
        && (exponent >= -128)
    );
    const firstByte: number = (
        0b1000_0000
        | (floatComponents.negative ? 0b0100_0000 : 0b0000_0000)
        | (singleByteExponent ? 0b0000_0000 : 0b0000_0001)
    );
    // A finite binary64 value needs at most two exponent octets.
    const exponentLength: number = singleByteExponent ? 1 : 2;
    let mantissaLength: number = 1;
    for (let n = mantissa; n >= 256; n = Math.floor(n / 256)) {
        mantissaLength++;
    }
    const ret = new Uint8Array(1 + exponentLength + mantissaLength);
    ret[0] = firstByte;
    if (!singleByteExponent) {
        ret[1] = exponent >> 8;
    }
    ret[exponentLength] = exponent;
    for (let i = ret.length - 1; i > exponentLength; i--) {
        ret[i] = mantissa % 256;
        mantissa = Math.floor(mantissa / 256);
    }
    return ret;
}
