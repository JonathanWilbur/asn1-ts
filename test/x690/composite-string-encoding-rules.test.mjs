import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [
    [ asn1.BERElement, functional.BER ],
    [ asn1.CERElement, functional.CER ],
    [ asn1.DERElement, functional.DER ],
];
const types = [
    {
        name: "EMBEDDED PDV",
        property: "embeddedPDV",
        dataProperty: "dataValue",
        tag: 0x2B,
        create: (identification, bytes) => new asn1.EmbeddedPDV(identification, bytes),
        encode: functional._encodeEmbeddedPDV,
        decode: functional._decodeEmbeddedPDV,
    },
    {
        name: "CHARACTER STRING",
        property: "characterString",
        dataProperty: "stringValue",
        tag: 0x3D,
        create: (identification, bytes) => new asn1.CharacterString(identification, bytes),
        encode: functional._encodeUnrestrictedCharacterString,
        decode: functional._decodeUnrestrictedCharacterString,
    },
];

function identification(CodecElement) {
    const el = new CodecElement();
    el.tagClass = asn1.ASN1TagClass.context;
    el.tagNumber = 1;
    el.objectIdentifier = asn1.ObjectIdentifier.fromParts([ 2, 5 ]);
    return el;
}

function parse(CodecElement, bytes) {
    const el = new CodecElement();
    assert.equal(el.fromBytes(bytes), bytes.length);
    return el;
}

for (const type of types) {
    describe(`${type.name} encoding rules`, () => {
        it("uses each codec for primitive OCTET STRING values", () => {
            for (const [ CodecElement, factory ] of codecs) {
                const value = type.create(identification(CodecElement), Uint8Array.of(0x41));
                const el = type.encode(value, factory);
                const expected = CodecElement === asn1.CERElement
                    ? [ type.tag, 0x80, 0x81, 1, 0x55, 0x04, 1, 0x41, 0, 0 ]
                    : [ type.tag, 6, 0x81, 1, 0x55, 0x04, 1, 0x41 ];
                assert.deepEqual(Array.from(el.toBytes()), expected);
                const decoded = type.decode(parse(CodecElement, Uint8Array.from(expected)));
                assert.ok(decoded.identification instanceof CodecElement);
                assert.equal(decoded.identification.objectIdentifier.toString(), "2.5");
                assert.deepEqual(Buffer.from(decoded[type.dataProperty]), Buffer.from([ 0x41 ]));
            }
        });

        it("fragments CER OCTET STRING values at 1000 octets", () => {
            for (const length of [ 0, 999, 1000, 1001, 2000, 2001 ]) {
                const data = Uint8Array.from({ length }, (_, i) => i & 0xFF);
                const value = type.create(identification(asn1.CERElement), data);
                const el = type.encode(value, functional.CER);
                const decodedElement = parse(asn1.CERElement, el.toBytes());
                const component = decodedElement.sequence[1];
                assert.equal(component.tagNumber, asn1.ASN1UniversalType.octetString);
                assert.equal(component.construction, length <= 1000
                    ? asn1.ASN1Construction.primitive
                    : asn1.ASN1Construction.constructed);
                if (length > 1000) {
                    const fragments = component.sequence;
                    assert.ok(fragments.every((fragment) => fragment.tagNumber === asn1.ASN1UniversalType.octetString));
                    assert.ok(fragments.slice(0, -1).every((fragment) => fragment.value.length === 1000));
                    assert.equal(fragments.at(-1).value.length, length % 1000 || 1000);
                }
                assert.deepEqual(Buffer.from(type.decode(decodedElement)[type.dataProperty]), Buffer.from(data));
            }
        });

        it("keeps BER and DER OCTET STRING values primitive", () => {
            const data = Uint8Array.from({ length: 1001 }, (_, i) => i & 0xFF);
            for (const [ CodecElement, factory ] of [ codecs[0], codecs[2] ]) {
                const value = type.create(identification(CodecElement), data);
                const el = parse(CodecElement, type.encode(value, factory).toBytes());
                assert.equal(el.sequence[1].construction, asn1.ASN1Construction.primitive);
                assert.deepEqual(Buffer.from(type.decode(el)[type.dataProperty]), Buffer.from(data));
            }
        });

        it("decodes independently encoded constructed BER OCTET STRINGs", () => {
            const wire = Buffer.concat([
                Buffer.from([ type.tag, 0x80 ]),
                Buffer.from("81015524800402abcd0401ef00000000", "hex"),
            ]);
            const el = parse(asn1.BERElement, wire);
            const decoded = type.decode(el);
            assert.ok(decoded.identification instanceof asn1.BERElement);
            assert.deepEqual(Buffer.from(decoded[type.dataProperty]), Buffer.from("abcdef", "hex"));
        });

        it("decodes independently encoded constructed CER OCTET STRINGs", () => {
            const first = Buffer.alloc(1000, 0x41);
            const wire = Buffer.concat([
                Buffer.from([ type.tag, 0x80 ]),
                Buffer.from("8101552480048203e8", "hex"),
                first,
                Buffer.from("04014200000000", "hex"),
            ]);
            const el = parse(asn1.CERElement, wire);
            const decoded = type.decode(el);
            assert.deepEqual(Buffer.from(decoded[type.dataProperty]), Buffer.concat([ first, Buffer.of(0x42) ]));
        });

        it("decodes BER and CER constructed identification with the active codec", () => {
            const wire = Buffer.concat([
                Buffer.from([ type.tag, 0x80 ]),
                Buffer.from("a08006012a06015500000401410000", "hex"),
            ]);
            for (const CodecElement of [ asn1.BERElement, asn1.CERElement ]) {
                const decoded = type.decode(parse(CodecElement, wire));
                const id = decoded.identification;
                assert.ok(id instanceof CodecElement);
                assert.equal(id.tagClass, asn1.ASN1TagClass.context);
                assert.equal(id.tagNumber, 0);
                assert.deepEqual(id.sequence.map((el) => el.objectIdentifier.toString()), [ "1.2", "2.5" ]);
                assert.deepEqual(Buffer.from(decoded[type.dataProperty]), Buffer.from([ 0x41 ]));
            }
        });

        it("preserves the caller's supplied identification encoding", () => {
            const first = new asn1.DERElement();
            first.tagNumber = asn1.ASN1UniversalType.objectIdentifier;
            first.objectIdentifier = asn1.ObjectIdentifier.fromParts([ 1, 2 ]);
            const second = new asn1.DERElement();
            second.tagNumber = asn1.ASN1UniversalType.objectIdentifier;
            second.objectIdentifier = asn1.ObjectIdentifier.fromParts([ 2, 5 ]);
            const id = new asn1.DERElement();
            id.tagClass = asn1.ASN1TagClass.context;
            id.tagNumber = 0;
            id.sequence = [ first, second ];
            const before = id.toBytes();
            const el = type.encode(type.create(id, Uint8Array.of(0x41)), functional.CER);
            const expected = Buffer.concat([
                Buffer.from([ type.tag, 0x80 ]),
                before,
                Buffer.from("0401410000", "hex"),
            ]);
            assert.deepEqual(el.toBytes(), expected);
            assert.deepEqual(id.toBytes(), before);
        });

        it("applies the active codec's construction rules during decoding", () => {
            const indefiniteId = Buffer.from("a08006012a0601550000040141", "hex");
            const der = new asn1.DERElement();
            der.construction = asn1.ASN1Construction.constructed;
            der.value = indefiniteId;
            assert.throws(() => type.decode(der), asn1.ASN1Error);

            const cer = new asn1.CERElement();
            cer.construction = asn1.ASN1Construction.constructed;
            cer.value = Buffer.from("a00606012a060155040141", "hex");
            assert.throws(() => type.decode(cer), asn1.ASN1ConstructionError);

            for (const [ CodecElement ] of codecs) {
                const el = new CodecElement();
                el.value = Buffer.from("810155040141", "hex");
                assert.throws(() => type.decode(el), asn1.ASN1ConstructionError);
            }
        });
    });
}
