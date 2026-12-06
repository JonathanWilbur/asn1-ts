import type ASN1Element from "../asn1.mjs";

/**
 * Sort SET components in place by tag class and tag number for DER/CER.
 *
 * CER untagged CHOICE components require schema-specific ordering information
 * that cannot be inferred from the selected element alone.
 */
export default
function sortSetComponentsCanonically (elements: ASN1Element[]): ASN1Element[] {
    return elements.sort((a, b) => (a.tagClass - b.tagClass) || (a.tagNumber - b.tagNumber));
}
