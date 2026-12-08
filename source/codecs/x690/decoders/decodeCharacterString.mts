import CharacterString from "../../../types/CharacterString.mjs";
import type ASN1Element from "../../../asn1.mjs";
import { ASN1ConstructionError } from "../../../errors.mjs";

export default
function decodeCharacterString (value: Uint8Array, decodeComponents: (bytes: Uint8Array) => ASN1Element[]): CharacterString {
    const components = decodeComponents(value);
    if (components.length !== 2) {
        throw new ASN1ConstructionError(`CharacterString must contain 2 components, not ${components.length}.`);
    }
    const identification = components[0];
    const stringValue = components[1].octetString;
    return new CharacterString(identification, stringValue);
}
