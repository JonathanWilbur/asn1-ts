import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError, ASN1Error } from "../../../errors.mjs";
import type { UniversalString } from "../../../macros.mjs";

export default
function decodeUniversalString (bytes: Uint8Array, element?: ASN1Element): UniversalString {
    if (bytes.length % 4) {
        throw new ASN1Error("UniversalString encoded on a non-multiple of four bytes.", element);
    }
    let value = "";
    for (let i = 0; i < bytes.length; i += 4) {
        // Multiplication keeps the most significant octet unsigned.
        const codePoint = (bytes[i] * 0x1000000)
            + (bytes[i + 1] << 16)
            + (bytes[i + 2] << 8)
            + bytes[i + 3];
        if (codePoint > 0x10FFFF || (codePoint >= 0xD800 && codePoint <= 0xDFFF)) {
            throw new ASN1CharactersError("UniversalString contains an invalid Unicode scalar value.", element);
        }
        value += String.fromCodePoint(codePoint);
    }
    return value;
}
