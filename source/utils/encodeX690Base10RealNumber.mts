import type { SingleThreadUint8Array } from "../macros.mjs";
import { ASN1SpecialRealValue } from "../values.mjs";
import convertTextToBytes from "./convertTextToBytes.mjs";

/**
 * @summary Encodes a JavaScript number as ASN.1 base-10 `REAL` contents.
 * @description
 * By default, formats JavaScript's shortest round-trippable decimal spelling
 * as canonical NR3. The BER option uses plain NR1 or NR2 when possible, and
 * canonical NR3 for numbers spelled in scientific notation. The decimal value
 * may differ from the exact binary64 value; use the binary REAL encoder when
 * exact mathematical preservation is required.
 * @param {number} value - The number to encode.
 * @param {object} [options] - Set format to "ber" for human-readable BER.
 * @returns {Uint8Array<ArrayBuffer>} The encoded REAL value bytes.
 * @function
 */
export default
function encodeX690Base10RealNumber (
    value: number,
    options?: { format?: "canonical" | "ber" },
): SingleThreadUint8Array {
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
    const text: string = value.toString();
    if (options?.format === "ber" && !text.includes("e")) {
        const format: number = text.includes(".") ? 0x02 : 0x01;
        return convertTextToBytes(String.fromCharCode(format) + text);
    }
    const negative: boolean = text[0] === "-";
    const exponentIndex: number = text.indexOf("e");
    let significand: string = text.slice(negative ? 1 : 0, exponentIndex < 0 ? text.length : exponentIndex);
    let decimalExponent: number = exponentIndex < 0 ? 0 : Number(text.slice(exponentIndex + 1));

    // NR3 places the decimal point after the significand's last digit.
    const decimalPoint: number = significand.indexOf(".");
    if (decimalPoint >= 0) {
        decimalExponent -= significand.length - decimalPoint - 1;
        significand = significand.slice(0, decimalPoint) + significand.slice(decimalPoint + 1);
    }
    // CER/DER prohibit leading and trailing zeroes in the significand.
    let first: number = 0;
    while (significand.charCodeAt(first) === 0x30) first++;
    let end: number = significand.length;
    while (significand.charCodeAt(end - 1) === 0x30) {
        end--;
        decimalExponent++;
    }
    significand = significand.slice(first, end);
    const exponent: string = decimalExponent === 0 ? "+0" : String(decimalExponent);
    const sign: string = negative ? "-" : "";
    const valueString: string = String.fromCharCode(0b00000011) + sign + significand + ".E" + exponent;
    return convertTextToBytes(valueString);
}
