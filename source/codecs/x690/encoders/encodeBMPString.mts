import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError } from "../../../errors.mjs";
import type { BMPString, SingleThreadUint8Array } from "../../../macros.mjs";

export default
function encodeBMPString (value: BMPString, element?: ASN1Element): SingleThreadUint8Array {
    const bytes = new Uint8Array(value.length * 2);
    for (let i = 0; i < value.length; i++) {
        const codeUnit = value.charCodeAt(i);
        if (codeUnit >= 0xD800 && codeUnit <= 0xDFFF) {
            throw new ASN1CharactersError("BMPString cannot contain surrogate code units.", element);
        }
        bytes[i * 2] = codeUnit >>> 8;
        bytes[i * 2 + 1] = codeUnit;
    }
    return bytes;
}
