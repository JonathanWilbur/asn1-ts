import * as asn1 from "../../dist/index.mjs";
import {
    BER, CER, DER, _decodeUniversalString, _encodeUniversalString,
} from "../../dist/functional.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const vectors = [
    [ "", [] ],
    [ "\u0000A\uD7FF\uE000\uFFFF", [
        0, 0, 0, 0, 0, 0, 0, 0x41, 0, 0, 0xD7, 0xFF,
        0, 0, 0xE0, 0, 0, 0, 0xFF, 0xFF,
    ] ],
    [ "\u{10000}\u{1F600}\u{10FFFF}", [
        0, 1, 0, 0, 0, 1, 0xF6, 0, 0, 0x10, 0xFF, 0xFF,
    ] ],
    [ "A\u{1F600}Z", [ 0, 0, 0, 0x41, 0, 1, 0xF6, 0, 0, 0, 0, 0x5A ] ],
];

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, BER ],
    [ asn1.DERElement, DER ],
    [ asn1.CERElement, CER ],
]) {
    describe(`${CodecElement.name} UniversalString`, () => {
        it("encodes each Unicode scalar value as four big-endian octets", () => {
            for (const [ text, bytes ] of vectors) {
                const el = new CodecElement();
                el.universalString = text;
                assert.deepEqual(Array.from(el.value), bytes);
            }
            const el = _encodeUniversalString("\u{1F600}", factory);
            assert.deepEqual(Array.from(el.toBytes()), [ 0x1C, 4, 0, 1, 0xF6, 0 ]);
        });

        it("decodes independently supplied four-octet Unicode scalar values", () => {
            for (const [ text, bytes ] of vectors) {
                const el = new CodecElement();
                el.value = new Uint8Array(bytes);
                assert.equal(el.universalString, text);
            }
            const el = new CodecElement();
            el.fromBytes(new Uint8Array([ 0x1C, 4, 0, 1, 0xF6, 0 ]));
            assert.equal(_decodeUniversalString(el), "\u{1F600}");
        });

        it("rejects isolated UTF-16 surrogates when encoding", () => {
            for (const text of [
                "\uD800", "\uDBFF", "\uDC00", "\uDFFF",
                "A\uD800B", "A\uDC00B", "\uD800\uD800", "\uDC00\uD800",
                "\u{1F600}\uDFFF",
            ]) {
                const el = new CodecElement();
                el.universalString = "A";
                assert.throws(() => { el.universalString = text; }, asn1.ASN1CharactersError);
                assert.equal(el.universalString, "A");
            }
        });

        it("rejects surrogate values, out-of-range values and incomplete code points", () => {
            for (const bytes of [
                [ 0, 0, 0xD8, 0 ], [ 0, 0, 0xDF, 0xFF ],
                [ 0, 0x11, 0, 0 ], [ 0x80, 0, 0, 0 ], [ 0xFF, 0xFF, 0xFF, 0xFF ],
                [ 0, 0, 0xD8, 0x3D, 0, 0, 0xDE, 0 ],
            ]) {
                const el = new CodecElement();
                el.value = new Uint8Array(bytes);
                assert.throws(() => el.universalString, asn1.ASN1CharactersError);
            }
            for (const bytes of [ [ 0 ], [ 0, 0 ], [ 0, 0, 0 ], [ 0, 0, 0, 0x41, 0 ] ]) {
                const el = new CodecElement();
                el.value = new Uint8Array(bytes);
                assert.throws(() => el.universalString, asn1.ASN1Error);
            }
        });

        it("counts supplementary characters once in size constraints", () => {
            const el = new CodecElement();
            el.universalString = "A\u{1F600}Z";
            assert.equal(el.sizeConstrainedUniversalString(3, 3), "A\u{1F600}Z");
            assert.throws(() => el.sizeConstrainedUniversalString(0, 2), asn1.ASN1SizeError);
            assert.throws(() => el.sizeConstrainedUniversalString(4, 5), asn1.ASN1SizeError);
        });
    });
}

describe("constructed UniversalString", () => {
    it("decodes constructed BER contents containing supplementary characters", () => {
        const child = new asn1.BERElement();
        child.tagNumber = asn1.ASN1UniversalType.octetString;
        child.value = new Uint8Array([ 0, 1, 0xF6, 0 ]);
        const el = new asn1.BERElement();
        el.sequence = [ child ];
        assert.equal(el.universalString, "\u{1F600}");
        child.value = new Uint8Array([ 0, 0, 0xD8, 0 ]);
        assert.throws(() => el.universalString, asn1.ASN1CharactersError);
    });

    it("preserves four-octet characters across the CER fragmentation boundary", () => {
        const expectedCharacter = [ 0, 1, 0xF6, 0 ];
        for (const count of [ 250, 251 ]) {
            const text = "\u{1F600}".repeat(count);
            const el = _encodeUniversalString(text, CER);
            assert.equal(el.construction, count === 250
                ? asn1.ASN1Construction.primitive
                : asn1.ASN1Construction.constructed);
            assert.deepEqual(Array.from(el.deconstruct("UniversalString")), Array(count).fill(expectedCharacter).flat());
            const decoded = new asn1.CERElement();
            decoded.fromBytes(el.toBytes());
            assert.equal(decoded.universalString, text);
        }
    });
});
