import * as errors from "../../../errors.mjs";
import type { REAL } from "../../../macros.mjs";
import decodeSignedBigEndianInteger from "../../../utils/decodeSignedBigEndianInteger.mjs";
import decodeBinaryReal from "../../../utils/decodeBinaryReal.mjs";
import decodeDecimalReal from "../../x690/decoders/decodeDecimalReal.mjs";
import decodeSpecialReal from "../../x690/decoders/decodeSpecialReal.mjs";

export default
function decodeReal (value: Uint8Array): REAL {
    if (value.length === 0) return 0.0;
    switch (value[0] & 0b11000000) {
    case (0b01000000): return decodeSpecialReal(value);
    case (0b00000000): return decodeDecimalReal(value, true);
    case (0b10000000):
    case (0b11000000): {
        const sign: number = (value[0] & 0b01000000) ? -1 : 1;
        if (value[0] & 0b00110000) {
            throw new errors.ASN1Error("CER/DER binary REAL must use base 2.");
        }
        if (value[0] & 0b00001100) {
            throw new errors.ASN1Error("CER/DER binary REAL must use a zero scaling factor.");
        }

        const exponentForm: number = value[0] & 0b00000011;
        let exponentStart: number = 1;
        let exponentLength: number = exponentForm + 1;
        if (exponentForm === 3) {
            if (value.length < 2) throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
            exponentStart = 2;
            exponentLength = value[1];
            if (exponentLength < 4) {
                throw new errors.ASN1Error("CER/DER REAL exponent uses a non-minimal length form.");
            }
        }
        if (value.length < exponentStart + exponentLength + 1) {
            throw new errors.ASN1TruncationError("Binary-encoded REAL truncated.");
        }
        if (
            exponentLength > 1
            && ((value[exponentStart] === 0 && (value[exponentStart + 1] & 0x80) === 0)
                || (value[exponentStart] === 0xFF && (value[exponentStart + 1] & 0x80) !== 0))
        ) {
            throw new errors.ASN1PaddingError("CER/DER REAL exponent has unnecessary padding.");
        }
        const exponent: number = decodeSignedBigEndianInteger(
            value.subarray(exponentStart, exponentStart + exponentLength),
        );
        const mantissa: Uint8Array = value.subarray(exponentStart + exponentLength);
        if (mantissa[0] === 0) {
            throw new errors.ASN1PaddingError("CER/DER REAL mantissa must be nonzero and minimally encoded.");
        }
        if (!(mantissa[mantissa.length - 1] & 1)) {
            throw new errors.ASN1Error("CER/DER binary REAL must have an odd mantissa.");
        }
        return decodeBinaryReal(mantissa, exponent, 2, 0, sign);
    }
    default:
        throw new errors.ASN1Error("Impossible REAL format encountered.");
    }
}
