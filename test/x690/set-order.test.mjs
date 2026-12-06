import * as asn1 from "../../dist/index.mjs";
import { BER, CER, DER, _encodeSet } from "../../dist/functional.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { Buffer } from "node:buffer";
import sortSetComponentsCanonically from "../../dist/utils/sortSetComponentsCanonically.mjs";

function components(CodecElement) {
    const constructed = new CodecElement(
        asn1.ASN1TagClass.context,
        asn1.ASN1Construction.constructed,
        1,
    );
    const primitive = new CodecElement(
        asn1.ASN1TagClass.context,
        asn1.ASN1Construction.primitive,
        2,
    );
    primitive.integer = 7;
    return { constructed, primitive };
}

function assertEncoding(el, expected) {
    assert.equal(el.tlvLength(), expected.length);
    assert.deepEqual(el.toBytes(), expected);
    assert.deepEqual(Buffer.concat(el.toBuffers()), expected);
    const destination = new Uint8Array(expected.length + 4).fill(0xAA);
    assert.equal(el.encodeInto(destination, 2), expected.length + 2);
    assert.equal(destination[1], 0xAA);
    assert.equal(destination[expected.length + 2], 0xAA);
    assert.deepEqual(Buffer.from(destination.subarray(2, -2)), expected);
}

describe("SET component tag ordering", () => {
    it("orders by class and numeric tag, independently of construction and contents", () => {
        function el(tagClass, construction, tagNumber) {
            const element = new asn1.DERElement(tagClass, construction, tagNumber);
            element.toBytes = () => { throw new Error("Sorting must not serialize the element"); };
            return element;
        }
        const c = asn1.ASN1TagClass;
        const p = asn1.ASN1Construction.primitive;
        const x = asn1.ASN1Construction.constructed;
        const elements = [
            el(c.context, p, 128), el(c.private, p, 0), el(c.context, p, 2),
            el(c.application, x, 1), el(c.context, x, 31), el(c.context, p, 32),
            el(c.universal, x, 65535), el(c.context, x, 1), el(c.context, p, 65535),
        ];
        assert.equal(sortSetComponentsCanonically(elements), elements);
        assert.deepEqual(elements.map((element) => [ element.tagClass, element.tagNumber ]), [
            [ c.universal, 65535 ], [ c.application, 1 ], [ c.context, 1 ], [ c.context, 2 ],
            [ c.context, 31 ], [ c.context, 32 ], [ c.context, 128 ], [ c.context, 65535 ],
            [ c.private, 0 ],
        ]);
    });

    it("leaves equally tagged elements in their original order", () => {
        const first = new asn1.DERElement(asn1.ASN1TagClass.context, asn1.ASN1Construction.constructed, 3);
        const second = new asn1.DERElement(asn1.ASN1TagClass.context, asn1.ASN1Construction.primitive, 3);
        const elements = [ first, second ];
        sortSetComponentsCanonically(elements);
        assert.equal(elements[0], first);
        assert.equal(elements[1], second);
    });
});

describe("sortCanonically SET OF ordering", () => {
    it("continues sorting by complete encodings rather than SET tag order", () => {
        const { constructed, primitive } = components(asn1.DERElement);
        const elements = [ constructed, primitive ];
        assert.equal(asn1.sortCanonically(elements), elements);
        assert.equal(elements[0], primitive); // 82 01 07 sorts before A1 00.
        assert.equal(elements[1], constructed);
    });
});

for (const [ CodecElement, factory ] of [
    [ asn1.DERElement, DER ],
    [ asn1.CERElement, CER ],
]) {
    describe(`${CodecElement.name} SET ordering`, () => {
        it("encodes a constructed [1] before a primitive [2] through each SET API", () => {
            const expected = CodecElement === asn1.DERElement
                ? Buffer.from([ 0x31, 5, 0xA1, 0, 0x82, 1, 7 ])
                : Buffer.from([ 0x31, 0x80, 0xA1, 0x80, 0, 0, 0x82, 1, 7, 0, 0 ]);
            for (const encode of [
                (a, b) => {
                    const el = new CodecElement();
                    el.tagNumber = asn1.ASN1UniversalType.set;
                    el.set = [ b, a ];
                    return el;
                },
                (a, b) => CodecElement.fromSet([ b, null, a ]),
                (a, b) => _encodeSet([ b, a ], factory),
            ]) {
                const { constructed, primitive } = components(CodecElement);
                const el = encode(constructed, primitive);
                assertEncoding(el, expected);
                const decoded = new CodecElement();
                assert.equal(decoded.fromBytes(expected), expected.length);
                assert.deepEqual(decoded.set.map((child) => child.tagNumber), [ 1, 2 ]);
                assert.equal(decoded.set[0].construction, asn1.ASN1Construction.constructed);
                assert.equal(decoded.set[1].integer, 7);
            }
        });

        it("keeps SET OF ordering based on complete encodings", () => {
            const { constructed, primitive } = components(CodecElement);
            const el = CodecElement.fromSetOf([ constructed, primitive ]);
            const expected = CodecElement === asn1.DERElement
                ? Buffer.from([ 0x31, 5, 0x82, 1, 7, 0xA1, 0 ])
                : Buffer.from([ 0x31, 0x80, 0x82, 1, 7, 0xA1, 0x80, 0, 0, 0, 0 ]);
            assertEncoding(el, expected);
        });
    });
}

describe("BER SET ordering", () => {
    it("preserves the supplied order", () => {
        const { constructed, primitive } = components(asn1.BERElement);
        const el = _encodeSet([ primitive, constructed ], BER);
        assertEncoding(el, Buffer.from([ 0x31, 5, 0x82, 1, 7, 0xA1, 0 ]));
    });
});
