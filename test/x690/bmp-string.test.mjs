import * as asn1 from "../../dist/index.mjs";
import {
    BER, CER, DER, _decodeBMPString, _encodeBMPString,
} from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const vectors = [
    [ "", [] ],
    [ "A\u00E9\u4E2D", [ 0x00, 0x41, 0x00, 0xE9, 0x4E, 0x2D ] ],
    [ "\u0000\uD7FF\uE000\uFFFF", [ 0x00, 0x00, 0xD7, 0xFF, 0xE0, 0x00, 0xFF, 0xFF ] ],
    [ "\uFEFFA", [ 0xFE, 0xFF, 0x00, 0x41 ] ],
    [ "\uFFFE\uFEFF", [ 0xFF, 0xFE, 0xFE, 0xFF ] ],
];

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, BER ],
    [ asn1.CERElement, CER ],
    [ asn1.DERElement, DER ],
]) {
    describe(`${CodecElement.name} BMPString`, () => {
        it("encodes and decodes non-surrogate BMP code units", () => {
            for (const [ text, bytes ] of vectors) {
                const el = _encodeBMPString(text, factory);
                assert.deepEqual(Array.from(el.value), bytes);
                assert.equal(_decodeBMPString(el), text);
                const independent = new CodecElement();
                independent.value = Uint8Array.from(bytes);
                assert.equal(independent.bmpString, text);
                assert.equal(asn1.canEncodeAsBMPString(text), true);
            }
        });

        it("decodes byte views and keeps a leading U+FEFF on repeated calls", () => {
            const el = new CodecElement();
            const bytes = Uint8Array.of(0xFF, 0xFE, 0xFF, 0x00, 0x41, 0xFF);
            el.value = bytes.subarray(1, 5);
            assert.equal(el.bmpString, "\uFEFFA");
            assert.equal(el.bmpString, "\uFEFFA");
            el.value = Uint8Array.of(0x00, 0x41);
            assert.equal(el.bmpString, "A");
        });

        it("rejects paired and isolated surrogates without changing the element", () => {
            const el = new CodecElement();
            el.bmpString = "A";
            for (const text of [
                "\uD800", "\uDBFF", "\uDC00", "\uDFFF",
                "A\uD800B", "A\uDC00B", "\uD800\uD800",
                "\u{10000}", "\u{1F600}", "\u{10FFFF}", "A\u{1F600}B",
            ]) {
                assert.equal(asn1.canEncodeAsBMPString(text), false);
                assert.throws(() => { el.bmpString = text; }, asn1.ASN1CharactersError);
                assert.equal(el.bmpString, "A");
                assert.throws(() => _encodeBMPString(text, factory), asn1.ASN1CharactersError);
            }
        });

        it("rejects surrogate code units and odd-length content on decode", () => {
            for (const bytes of [
                [ 0xD8, 0x00 ], [ 0xDB, 0xFF ], [ 0xDC, 0x00 ], [ 0xDF, 0xFF ],
                [ 0xD8, 0x3D, 0xDE, 0x00 ],
                [ 0x00, 0x41, 0xD8, 0x00, 0x00, 0x42 ],
            ]) {
                const el = new CodecElement();
                el.value = Uint8Array.from(bytes);
                assert.throws(() => el.bmpString, asn1.ASN1CharactersError);
                assert.throws(() => _decodeBMPString(el), asn1.ASN1CharactersError);
            }
            for (const bytes of [ [ 0x00 ], [ 0x00, 0x41, 0x00 ] ]) {
                const el = new CodecElement();
                el.value = Uint8Array.from(bytes);
                assert.throws(() => el.bmpString, asn1.ASN1Error);
            }
            const wire = Buffer.from("1e04d83dde00", "hex");
            const el = new CodecElement();
            assert.equal(el.fromBytes(wire), wire.length);
            assert.throws(() => el.bmpString, asn1.ASN1CharactersError);
        });

        it("still supports supplementary characters in UniversalString and UTF8String", () => {
            const el = new CodecElement();
            el.universalString = "A\u{1F600}B";
            assert.equal(el.universalString, "A\u{1F600}B");
            el.utf8String = "A\u{1F600}B";
            assert.equal(el.utf8String, "A\u{1F600}B");
        });
    });
}

describe("constructed BMPString", () => {
    it("joins BER fragments before checking code units", () => {
        for (const [ hex, expected ] of [
            [ "3e08040100040341e000", "A\uE000" ],
            [ "3e80040100040341e0000000", "A\uE000" ],
        ]) {
            const el = new asn1.BERElement();
            const wire = Buffer.from(hex, "hex");
            assert.equal(el.fromBytes(wire), wire.length);
            assert.equal(el.bmpString, expected);
        }
        const el = new asn1.BERElement();
        el.fromBytes(Buffer.from("3e080401d804033dde00", "hex"));
        assert.throws(() => el.bmpString, asn1.ASN1CharactersError);
    });

    it("preserves valid BMP characters across CER fragmentation", () => {
        for (const count of [ 500, 501 ]) {
            const text = "\uE000".repeat(count);
            const el = _encodeBMPString(text, CER);
            assert.equal(el.construction, count === 500
                ? asn1.ASN1Construction.primitive
                : asn1.ASN1Construction.constructed);
            const decoded = new asn1.CERElement();
            const wire = el.toBytes();
            assert.equal(decoded.fromBytes(wire), wire.length);
            assert.equal(decoded.bmpString, text);
        }
    });

    it("rejects a surrogate pair split across CER fragments", () => {
        const first = Buffer.alloc(1000);
        for (let i = 0; i < first.length; i += 2) first.writeUInt16BE(0x41, i);
        first.writeUInt16BE(0xD83D, 998);
        const wire = Buffer.concat([
            Buffer.from("3e80048203e8", "hex"),
            first,
            Buffer.from("0402de000000", "hex"),
        ]);
        const el = new asn1.CERElement();
        assert.equal(el.fromBytes(wire), wire.length);
        assert.throws(() => el.bmpString, asn1.ASN1CharactersError);
    });

    it("leaves an existing CER value unchanged after a rejected assignment", () => {
        const el = new asn1.CERElement();
        el.bmpString = "X".repeat(501);
        assert.equal(el.construction, asn1.ASN1Construction.constructed);
        assert.throws(() => { el.bmpString = "X\u{1F600}"; }, asn1.ASN1CharactersError);
        assert.equal(el.construction, asn1.ASN1Construction.constructed);
        assert.equal(el.bmpString, "X".repeat(501));
    });
});
