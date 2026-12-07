import * as errors from "../errors.mjs";
import {
    ASN1RealEncodingBase,
    ASN1RealEncodingScale,
} from "../values.mjs";
import decodeSignedBigEndianInteger from "../utils/decodeSignedBigEndianInteger.mjs";
import decodeBinaryReal from "./decodeBinaryReal.mjs";
import decodeDecimalReal from "../codecs/x690/decoders/decodeDecimalReal.mjs";
import decodeSpecialReal from "../codecs/x690/decoders/decodeSpecialReal.mjs";

/**
 * @summary Decodes an ASN.1 `REAL` value using BER rules
 * @description
 * Handles special values, base-10, and binary encodings as per ITU X.690.
 * This does not enforce the additional CER/DER canonical restrictions.
 * @param {Uint8Array} bytes - The encoded REAL value bytes.
 * @returns {number} The decoded JavaScript number.
 * @throws {ASN1Error|ASN1TruncationError|ASN1UndefinedError} If the encoding is malformed or unsupported.
 * @function
 */
export default
function decodeX690RealNumber (bytes: Uint8Array): number {
    if (bytes.length === 0) return 0.0;
    switch (bytes[0] & 0b11000000) {
    case (0b01000000): return decodeSpecialReal(bytes);
    case (0b00000000): return decodeDecimalReal(bytes);
    case (0b10000000):
    case (0b11000000): {
        const sign: number = ((bytes[0] & 0b01000000) ? -1 : 1);

        const base: number = ((flag: number): number => {
            switch (flag) {
            case (ASN1RealEncodingBase.base2):  return 2;
            case (ASN1RealEncodingBase.base8):  return 8;
            case (ASN1RealEncodingBase.base16): return 16;
            default:
                throw new errors.ASN1Error("Impossible REAL encoding base encountered.");
            }
        })(bytes[0] & 0b00110000);

        const scale: number = ((flag: number): number => {
            switch (flag) {
            case (ASN1RealEncodingScale.scale0): return 0;
            case (ASN1RealEncodingScale.scale1): return 1;
            case (ASN1RealEncodingScale.scale2): return 2;
            case (ASN1RealEncodingScale.scale3): return 3;
            default:
                throw new errors.ASN1Error("Impossible REAL encoding scale encountered.");
            }
        })(bytes[0] & 0b00001100);

        let exponent: number;
        let mantissa: Uint8Array;
        switch (bytes[0] & 0b00000011) { // Exponent encoding
        case (0b00000000): { // On the following octet
            if (bytes.length < 3) throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            exponent = decodeSignedBigEndianInteger(bytes.subarray(1, 2));
            mantissa = bytes.subarray(2);
            break;
        }
        case (0b00000001): { // On the following two octets
            if (bytes.length < 4) throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            exponent = decodeSignedBigEndianInteger(bytes.subarray(1, 3));
            mantissa = bytes.subarray(3);
            break;
        }
        case (0b00000010): { // On the following three octets
            if (bytes.length < 5) throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            exponent = decodeSignedBigEndianInteger(bytes.subarray(1, 4));
            mantissa = bytes.subarray(4);
            break;
        }
        case (0b00000011): { // Complicated.
            if (bytes.length < 3) throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            const exponentLength: number = bytes[1];
            if (exponentLength === 0) {
                throw new errors.ASN1Error("Binary-encoded REAL exponent must contain at least one octet.");
            }
            if (bytes.length < (3 + exponentLength)) {
                throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            }
            if (
                exponentLength > 1
                && ((bytes[2] === 0 && (bytes[3] & 0x80) === 0)
                    || (bytes[2] === 0xFF && (bytes[3] & 0x80) !== 0))
            ) {
                throw new errors.ASN1PaddingError("Binary-encoded REAL exponent has unnecessary padding.");
            }
            exponent = decodeSignedBigEndianInteger(bytes.subarray(2, (2 + exponentLength)));
            mantissa = bytes.subarray((2 + exponentLength));
            break;
        }
        default:
            throw new errors.ASN1Error("Impossible binary REAL exponent encoding encountered.");
        }

        if (mantissa[0] === 0 && !mantissa.some((octet) => octet !== 0)) {
            throw new errors.ASN1Error("REAL zero must use its dedicated encoding.");
        }
        return decodeBinaryReal(mantissa, exponent, base, scale, sign);
    }
    default:
        throw new errors.ASN1Error("Impossible REAL format encountered.");
    }
}
