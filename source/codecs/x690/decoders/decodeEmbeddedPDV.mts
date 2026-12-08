import EmbeddedPDV from "../../../types/EmbeddedPDV.mjs";
import type ASN1Element from "../../../asn1.mjs";
import type { EMBEDDED_PDV } from "../../../macros.mjs";

export default
function decodeEmbeddedPDV (value: Uint8Array, decodeComponents: (bytes: Uint8Array) => ASN1Element[]): EMBEDDED_PDV {
    const components = decodeComponents(value);
    const identification = components[0];
    const dataValue = components[1].octetString;
    return new EmbeddedPDV(identification, dataValue);
}
