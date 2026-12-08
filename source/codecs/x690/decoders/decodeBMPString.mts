import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError, ASN1Error } from "../../../errors.mjs";
import type { BMPString } from "../../../macros.mjs";

// Preserve an initial U+FEFF rather than treating it as a signature.
const decoder = new TextDecoder("utf-16be", { ignoreBOM: true });

export default
function decodeBMPString (bytes: Uint8Array, element?: ASN1Element): BMPString {
    if (bytes.length % 2) {
        throw new ASN1Error("BMPString encoded on a non-multiple of two bytes.", element);
    }
    for (let i = 0; i < bytes.length; i += 2) {
        if (bytes[i] >= 0xD8 && bytes[i] <= 0xDF) {
            throw new ASN1CharactersError("BMPString cannot contain surrogate code units.", element);
        }
    }
    return decoder.decode(bytes);
}
