import type { BIT_STRING, EXTERNAL, SingleThreadUint8Array } from "../../../macros.mjs";
import type ASN1Element from "../../../asn1.mjs";
import { ASN1Construction, ASN1TagClass, ASN1UniversalType } from "../../../values.mjs";
import encodeSequence from "./encodeSequence.mjs";

export default
function encodeExternal (value: EXTERNAL, Element: new () => ASN1Element): SingleThreadUint8Array {
    const components: ASN1Element[] = [];
    if (value.directReference) {
        const directReferenceElement = new Element();
        directReferenceElement.tagNumber = ASN1UniversalType.objectIdentifier;
        directReferenceElement.objectIdentifier = value.directReference;
        components.push(directReferenceElement);
    }

    if (value.indirectReference !== undefined) {
        const indirectReferenceElement = new Element();
        indirectReferenceElement.tagNumber = ASN1UniversalType.integer;
        indirectReferenceElement.integer = value.indirectReference;
        components.push(indirectReferenceElement);
    }

    if (value.dataValueDescriptor !== undefined) {
        const dataValueDescriptorElement = new Element();
        dataValueDescriptorElement.tagNumber = ASN1UniversalType.objectDescriptor;
        dataValueDescriptorElement.objectDescriptor = value.dataValueDescriptor;
        components.push(dataValueDescriptorElement);
    }

    const encodingElement = new Element();
    encodingElement.tagClass = ASN1TagClass.context;
    if (value.encoding instanceof Uint8Array) {
        encodingElement.tagNumber = 1;
        encodingElement.octetString = value.encoding;
    } else if (value.encoding instanceof Uint8ClampedArray) {
        encodingElement.tagNumber = 2;
        encodingElement.bitString = value.encoding as BIT_STRING;
    } else {
        encodingElement.tagNumber = 0;
        encodingElement.construction = ASN1Construction.constructed;
        encodingElement.construct([ value.encoding as ASN1Element ]);
    }
    components.push(encodingElement);
    return encodeSequence(components);
}
