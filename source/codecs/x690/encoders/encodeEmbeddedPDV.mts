import type { EMBEDDED_PDV, SingleThreadUint8Array } from "../../../macros.mjs";
import type ASN1Element from "../../../asn1.mjs";
import { ASN1UniversalType } from "../../../values.mjs";
import encodeSequence from "./encodeSequence.mjs";

// `EmbeddedPDV ::= [UNIVERSAL 11] IMPLICIT SEQUENCE {
//     identification CHOICE {
//         syntaxes SEQUENCE {
//             abstract OBJECT IDENTIFIER,
//             transfer OBJECT IDENTIFIER },
//         syntax OBJECT IDENTIFIER,
//         presentation-context-id INTEGER,
//         context-negotiation SEQUENCE {
//             presentation-context-id INTEGER,
//             transfer-syntax OBJECT IDENTIFIER },
//         transfer-syntax OBJECT IDENTIFIER,
//         fixed NULL },
//     data-value-descriptor ObjectDescriptor OPTIONAL,
//     data-value OCTET STRING }
// (WITH COMPONENTS { ... , data-value-descriptor ABSENT })`
export default
function encodeEmbeddedPDV (value: EMBEDDED_PDV, Element: new () => ASN1Element): SingleThreadUint8Array {
    const encoding = new Element();
    encoding.tagNumber = ASN1UniversalType.octetString;
    encoding.octetString = value.dataValue;
    return encodeSequence([
        value.identification,
        encoding,
    ]);
}
