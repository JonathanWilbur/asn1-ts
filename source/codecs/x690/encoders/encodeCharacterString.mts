import type CharacterString from "../../../types/CharacterString.mjs";
import type ASN1Element from "../../../asn1.mjs";
import { ASN1UniversalType } from "../../../values.mjs";
import encodeSequence from "./encodeSequence.mjs";
import type { SingleThreadUint8Array } from "../../../macros.mjs";

export default
function encodeCharacterString (value: CharacterString, Element: new () => ASN1Element): SingleThreadUint8Array {
    const encoding = new Element();
    encoding.tagNumber = ASN1UniversalType.octetString;
    encoding.octetString = value.stringValue;
    return encodeSequence([
        value.identification,
        encoding,
    ]);
}
