import * as asn1 from "../../dist/index.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

describe("Basic Encoding Rules", () => {
    /**
     * This test exists because, when decoding indefinite-length elements,
     * the length of each subelement must be known, and each subelement
     * itself may be indefinite-length encoded. This test is not necessary
     * for definite-length encoded elements.
     */
    it("throws an exception when decoding excessively nested indefinite-length elements", () => {
        let data = [];
        for (let i = 0; i < asn1.BERElement.nestingRecursionLimit + 1; i++) {
            data = data.concat([ 0x2C, 0x80 ]);
        }
        for (let i = 0; i < asn1.BERElement.nestingRecursionLimit + 1; i++) {
            data = data.concat([ 0x00, 0x00 ]);
        }
        const el = new asn1.BERElement();
        assert.throws(() => el.fromBytes(new Uint8Array(data)));
    });

    /**
     * This test uses utf8String, but just about any string type can be used.
     * The real purpose for using a string type is to pick a type that calls
     * deconstruct(), which recurses automatically, whether the subelements
     * are of definite-length or indefinite-length encoding.
     */
    it("throws an exception when decoding excessively nested definite-length elements", () => {
        let data = [ 0x0C, 0x02, "H".charCodeAt(0), "i".charCodeAt(0) ];
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit + 2); i++) {
            data = ([ 0x2C, data.length ]).concat(data);
        }
        const el = new asn1.BERElement();
        el.tagClass = asn1.ASN1TagClass.universal;
        el.construction = asn1.ASN1Construction.constructed;
        el.tagNumber = asn1.ASN1UniversalType.utf8String;
        el.value = new Uint8Array(data);
        assert.throws(() => el.utf8String);
    });

    /**
     * This should not throw, because the decoding of definite-length encoded
     * elements does not recurse automatically, unless you decode type that calls
     * deconstruct() or BIT STRING.
     */
    it("does not throw an exception when manually decoding highly nested definite-length elements", () => {
        let data = [ 0x0C, 0x02, "H".charCodeAt(0), "i".charCodeAt(0) ];
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit + 2); i++) {
            data = ([ 0x2C, data.length ]).concat(data);
        }
        const el = new asn1.BERElement();
        el.fromBytes(new Uint8Array(data));
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit + 1); i++) {
            el.fromBytes(el.value);
        }
        assert.equal(el.fromBytes(el.value), 4);
    });

    /**
     * This tests deconstruct(), which will automatically recurse whether the
     * element is indefinite-length or definite-length.
     */
    it("does not infinitely recurse when DL encodings are nested within IL encodings and vice versa", () => {
        let data = [ 0x0C, 0x02, "H".charCodeAt(0), "i".charCodeAt(0) ];
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit - 1); i++) {
            data = ([ 0x2C, 0x80 ]).concat(data);
        }
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit - 1); i++) {
            data = data.concat([ 0x00, 0x00 ]);
        }
        data = ([ 0x2C, data.length ]).concat(data);
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit - 1); i++) {
            data = ([ 0x2C, 0x80 ]).concat(data);
        }
        for (let i = 0; i < (asn1.BERElement.nestingRecursionLimit - 1); i++) {
            data = data.concat([ 0x00, 0x00 ]);
        }

        const el = new asn1.BERElement();
        el.fromBytes(new Uint8Array(data));
        assert.throws(() => el.utf8String);
    });

    describe("constructed BIT STRING", () => {
        it("concatenates primitive fragments and keeps unused bits from the last fragment", () => {
            const data = new Uint8Array([
                0x23, 0x08,
                0x03, 0x02, 0x00, 0x0F, // unused=0, bits 00001111
                0x03, 0x02, 0x05, 0xF0, // unused=5, bits 111
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                0, 0, 0, 0, 1, 1, 1, 1,
                1, 1, 1,
            ]));
        });

        it("deconstructs to a single primitive encoding whose unused-bits octet comes from the last fragment", () => {
            const data = new Uint8Array([
                0x23, 0x08,
                0x03, 0x02, 0x00, 0x0F,
                0x03, 0x02, 0x05, 0xF0,
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(
                element.deconstruct("BIT STRING", asn1.ASN1UniversalType.bitString),
                Buffer.from([ 0x05, 0x0F, 0xF0 ]),
            );
        });

        it("concatenates recursively nested constructed fragments", () => {
            const data = new Uint8Array([
                0x23, 0x0E,
                0x03, 0x02, 0x00, 0x0F,
                0x23, 0x04,
                0x03, 0x02, 0x00, 0x0F,
                0x03, 0x02, 0x05, 0xF0,
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                0, 0, 0, 0, 1, 1, 1, 1,
                0, 0, 0, 0, 1, 1, 1, 1,
                1, 1, 1,
            ]));
            assert.deepEqual(
                element.deconstruct("BIT STRING", asn1.ASN1UniversalType.bitString),
                Buffer.from([ 0x05, 0x0F, 0x0F, 0xF0 ]),
            );
        });

        it("uses unused bits from the last nested primitive when the last child is constructed", () => {
            const data = new Uint8Array([
                0x23, 0x0A,
                0x03, 0x02, 0x00, 0xAA, // 10101010
                0x23, 0x04,
                0x03, 0x02, 0x04, 0xF0, // unused=4, bits 1111
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                1, 0, 1, 0, 1, 0, 1, 0,
                1, 1, 1, 1,
            ]));
        });

        it("decodes a constructed BIT STRING with a single primitive child", () => {
            const data = new Uint8Array([
                0x23, 0x04,
                0x03, 0x02, 0x00, 0xA5,
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                1, 0, 1, 0, 0, 1, 0, 1,
            ]));
        });

        it("decodes an empty constructed BIT STRING as an empty bit string", () => {
            const data = new Uint8Array([ 0x23, 0x00 ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([]));
        });

        it("concatenates in-memory constructed fragments", () => {
            const first = new asn1.BERElement();
            first.tagNumber = asn1.ASN1UniversalType.bitString;
            first.bitString = new Uint8ClampedArray([ 1, 0, 1, 0, 1, 0, 1, 0 ]);

            const second = new asn1.BERElement();
            second.tagNumber = asn1.ASN1UniversalType.bitString;
            second.bitString = new Uint8ClampedArray([ 1, 1, 0 ]);

            const element = new asn1.BERElement();
            element.tagNumber = asn1.ASN1UniversalType.bitString;
            element.sequence = [ first, second ];

            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                1, 0, 1, 0, 1, 0, 1, 0,
                1, 1, 0,
            ]));
        });

        it("decodes an indefinite-length constructed BIT STRING", () => {
            const data = new Uint8Array([
                0x23, 0x80,
                0x03, 0x02, 0x00, 0x0F,
                0x03, 0x02, 0x05, 0xF0,
                0x00, 0x00,
            ]);
            const element = new asn1.BERElement();
            element.fromBytes(data);
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                0, 0, 0, 0, 1, 1, 1, 1,
                1, 1, 1,
            ]));
        });

        it("decodes constructed BIT STRING nested up to the recursion limit", () => {
            let data = [ 0x03, 0x02, 0x00, 0x0F ];
            for (let i = 0; i < asn1.BERElement.nestingRecursionLimit; i++) {
                data = [ 0x23, data.length ].concat(data);
            }
            const element = new asn1.BERElement();
            element.fromBytes(new Uint8Array(data));
            assert.deepEqual(element.bitString, new Uint8ClampedArray([
                0, 0, 0, 0, 1, 1, 1, 1,
            ]));
        });
    });

    it("encodes and decodes a constructed OCTET STRING correctly", () => {
        const data = new Uint8Array([
            0x24, 0x11,
            0x04, 0x04, 0x01, 0x02, 0x03, 0x04,
            0x24, 0x05,
            0x04, 0x03, 0x05, 0x06, 0x07,
            0x04, 0x02, 0x08, 0x09,
        ]);

        const element = new asn1.BERElement();
        element.fromBytes(data);
        assert.deepEqual(element.octetString, Buffer.from([
            0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
        ]));
    });

    it("encodes and decodes a constructed ObjectDescriptor correctly", () => {
        const data = new Uint8Array([
            0x27, 0x12,
            0x04, 0x04, 0x53, 0x68, 0x69, 0x61, // S h i a
            0x24, 0x04,
            0x04, 0x02, 0x4C, 0x61, // L a
            0x04, 0x04, 0x42, 0x54, 0x46, 0x4F, // B T F O
        ]);

        const element = new asn1.BERElement();
        element.fromBytes(data);
        assert.equal(element.objectDescriptor, "ShiaLaBTFO");
    });

    it("encodes and decodes a constructed NumericString correctly", () => {
        const data = new Uint8Array([
            0x32, 0x12,
            0x04, 0x04, 0x30, 0x31, 0x32, 0x33, // 0 1 2 3
            0x24, 0x04,
            0x04, 0x02, 0x34, 0x35, // 4 5
            0x04, 0x04, 0x36, 0x37, 0x38, 0x39, // 6 7 8 9
        ]);

        const element = new asn1.BERElement();
        element.fromBytes(data);
        assert.equal(element.numericString, "0123456789");
    });

    it("encodes and decodes a constructed PrintableString correctly", () => {
        const data = new Uint8Array([
            0x33, 0x12,
            0x04, 0x04, 0x30, 0x31, 0x32, 0x33, // 0 1 2 3
            0x24, 0x04,
            0x04, 0x02, 0x34, 0x35, // 4 5
            0x04, 0x04, 0x36, 0x37, 0x38, 0x39, // 6 7 8 9
        ]);

        const element = new asn1.BERElement();
        element.fromBytes(data);
        assert.equal(element.printableString, "0123456789");
    });

    it("encodes and decodes explicitly-encoded elements correctly", () => {
        const outerElement = new asn1.BERElement(
            asn1.ASN1TagClass.context,
            asn1.ASN1Construction.primitive,
            5,
        );
        const innerElement = new asn1.BERElement(
            asn1.ASN1TagClass.universal,
            asn1.ASN1Construction.primitive,
            asn1.ASN1UniversalType.objectIdentifier,
            asn1.ObjectIdentifier.fromParts([ 1, 5, 7 ]),
        );
        outerElement.inner = innerElement;
        assert.deepEqual(outerElement.inner.objectIdentifier.nodes, [ 1, 5, 7 ]);
    });

    it("decodes a high-tag-number identifier", () => {
        const data = new Uint8Array([
            0x1F, 0x1F, 0x03, 0x01, 0x02, 0x03,
        ]);

        const element = new asn1.BERElement();
        element.fromBytes(data);
        assert.equal(element.tagNumber, 31);
        assert.deepEqual(element.value, new Uint8Array([
            0x01, 0x02, 0x03,
        ]));
    });
});
