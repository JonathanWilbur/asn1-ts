import type ASN1Element from "../../../asn1.mjs";
import { ASN1CharactersError } from "../../../errors.mjs";
import type { IA5String } from "../../../macros.mjs";
import isIA5String from "../../../validators/isIA5String.mjs";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export default
function decodeIA5String (bytes: Uint8Array, element?: ASN1Element): IA5String {
    let value: string;
    try {
        value = decoder.decode(bytes);
    } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        throw new ASN1CharactersError("IA5String must contain only seven-bit characters.", element);
    }
    // Valid UTF-8 decodes to seven-bit characters only if every byte is seven-bit.
    if (!isIA5String(value)) {
        throw new ASN1CharactersError("IA5String must contain only seven-bit characters.", element);
    }
    return value;
}
