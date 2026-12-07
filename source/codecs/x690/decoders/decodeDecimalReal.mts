import * as errors from "../../../errors.mjs";
import { canonicalNR3Regex, nr1Regex, nr2Regex, nr3Regex } from "../../../values.mjs";
import convertBytesToText from "../../../utils/convertBytesToText.mjs";
import type { REAL } from "../../../macros.mjs";

/** Decode ISO 6093 decimal REAL contents; `canonical` enforces CER/DER NR3. */
export default
function decodeDecimalReal (value: Uint8Array, canonical: boolean = false): REAL {
    const format: number = value[0] & 0b00111111;
    const realString: string = convertBytesToText(value.subarray(1));
    let pattern: RegExp;
    switch (format) {
    case 1:
        if (canonical) throw new errors.ASN1Error("CER/DER prohibit NR1 Base-10 REAL.");
        pattern = nr1Regex;
        break;
    case 2:
        if (canonical) throw new errors.ASN1Error("CER/DER prohibit NR2 Base-10 REAL.");
        pattern = nr2Regex;
        break;
    case 3:
        pattern = canonical ? canonicalNR3Regex : nr3Regex;
        break;
    default:
        throw new errors.ASN1UndefinedError("Undefined Base-10 REAL encoding.");
    }
    if (!pattern.test(realString)) {
        throw new errors.ASN1Error(`Malformed ${canonical ? "canonical " : ""}NR${format} Base-10 REAL.`);
    }
    if (canonical) {
        // The canonical pattern already requires a nonzero significand and a dot.
        return Number.parseFloat(realString);
    }
    let nonzero: boolean = false;
    for (let i = 0; i < realString.length; i++) {
        const c = realString.charCodeAt(i);
        if (format === 3 && (c === 0x45 || c === 0x65)) break; // E/e
        if (c >= 0x31 && c <= 0x39) {
            nonzero = true;
            break;
        }
    }
    if (!nonzero) throw new errors.ASN1Error("REAL zero must use its dedicated encoding.");
    return Number.parseFloat(format === 1 ? realString : realString.replace(",", "."));
}
