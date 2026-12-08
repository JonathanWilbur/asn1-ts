import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError } from "../../../errors.mjs";
import type { UTF8String } from "../../../macros.mjs";

// Keep an initial U+FEFF as content, matching the byte-oriented Node decoder.
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export default
function decodeUTF8String (bytes: Uint8Array, element?: ASN1Element): UTF8String {
    try {
        return decoder.decode(bytes);
    } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        throw new ASN1CharactersError("UTF8String contains invalid UTF-8.", element);
    }
}
