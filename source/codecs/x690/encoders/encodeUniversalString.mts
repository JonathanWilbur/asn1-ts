import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError } from "../../../errors.mjs";
import type { SingleThreadUint8Array, UniversalString } from "../../../macros.mjs";

export default
function encodeUniversalString (value: UniversalString, element?: ASN1Element): SingleThreadUint8Array {
    let count = 0;
    for (let i = 0; i < value.length; i++) {
        const codePoint = value.codePointAt(i)!;
        if (codePoint >= 0xD800 && codePoint <= 0xDFFF) {
            throw new ASN1CharactersError("UniversalString contains an unpaired surrogate.", element);
        }
        if (codePoint > 0xFFFF) {
            i++;
        }
        count++;
    }

    const bytes = new Uint8Array(count * 4);
    let offset = 0;
    for (let i = 0; i < value.length; i++) {
        const codePoint = value.codePointAt(i)!;
        if (codePoint > 0xFFFF) {
            i++;
        }
        bytes[offset++] = codePoint >>> 24;
        bytes[offset++] = codePoint >>> 16;
        bytes[offset++] = codePoint >>> 8;
        bytes[offset++] = codePoint;
    }
    return bytes;
}
