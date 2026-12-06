import * as asn1 from "../../dist/index.mjs";
import { CER, _encodeBitString, _encodeOctetString, _encodeUTF8String } from "../../dist/functional.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { Buffer } from "node:buffer";

function primitive(tag, contents) {
    const n = contents.length;
    const length = n <= 127 ? [ n ] : (n <= 255 ? [ 0x81, n ] : [ 0x82, n >>> 8, n & 0xFF ]);
    return Uint8Array.from([ tag, ...length, ...contents ]);
}

function constructed(tag, fragments) {
    return Uint8Array.from([ tag | 0x20, 0x80, ...fragments.flatMap((fragment) => Array.from(fragment)), 0, 0 ]);
}

function read(CodecElement, bytes) {
    const el = new CodecElement();
    assert.equal(el.fromBytes(bytes), bytes.length);
    return el;
}

describe("CER constructed length forms", () => {
    it("rejects definite lengths for all constructed tag classes", () => {
        const contents = new Uint8Array(128);
        for (let i = 0; i < contents.length; i += 2) {
            contents[i] = 0x05; // 64 primitive NULL elements.
        }
        for (const tag of [ 0x30, 0x60, 0xA0, 0xE0 ]) {
            for (const bytes of [
                Uint8Array.of(tag, 0),
                Uint8Array.of(tag, 3, 2, 1, 5),
                Uint8Array.from([ tag, 0x81, 0x80, ...contents ]),
            ]) {
                assert.throws(() => new asn1.CERElement().fromBytes(bytes), asn1.ASN1ConstructionError);
                assert.equal(new asn1.BERElement().fromBytes(bytes), bytes.length);
            }
            const indefinite = Uint8Array.of(tag, 0x80, 2, 1, 5, 0, 0);
            assert.equal(read(asn1.CERElement, indefinite).sequence[0].integer, 5);
        }
    });

    it("rejects definite constructed children within an indefinite parent", () => {
        const bytes = Uint8Array.of(0x30, 0x80, 0x30, 0, 0, 0);
        assert.throws(() => new asn1.CERElement().fromBytes(bytes), asn1.ASN1ConstructionError);
        assert.equal(read(asn1.BERElement, bytes).sequence.length, 1);
    });

    it("continues accepting primitive definite lengths, including large non-string values", () => {
        assert.equal(read(asn1.CERElement, Uint8Array.of(2, 1, 5)).integer, 5);
        const integerContents = new Uint8Array(1001);
        integerContents[0] = 1;
        const integer = read(asn1.CERElement, primitive(2, integerContents));
        assert.equal(integer.value.length, 1001);
    });
});

describe("CER OCTET STRING and restricted character string forms", () => {
    it("decodes an independently constructed 1001-octet value", () => {
        const first = new Uint8Array(1000).fill(0x41);
        const bytes = constructed(0x04, [ primitive(0x04, first), primitive(0x04, [ 0x42 ]) ]);
        const el = read(asn1.CERElement, bytes);
        assert.deepEqual(Buffer.from(el.octetString), Buffer.concat([ Buffer.from(first), Buffer.from([ 0x42 ]) ]));
    });

    it("uses the primitive form through 1000 contents octets and fragments larger values", () => {
        for (const length of [ 0, 999, 1000, 1001, 2000, 2001 ]) {
            const value = new Uint8Array(length).fill(0x5A);
            const el = _encodeOctetString(value, CER);
            const encoded = el.toBytes();
            assert.equal(encoded[0], length <= 1000 ? 0x04 : 0x24);
            if (length > 1000) {
                assert.equal(encoded[1], 0x80);
            }
            const decoded = read(asn1.CERElement, encoded);
            assert.deepEqual(Buffer.from(decoded.octetString), Buffer.from(value));
            if (length > 1000) {
                const fragments = decoded.sequence;
                assert.ok(fragments.every((fragment) => fragment.tagNumber === asn1.ASN1UniversalType.octetString));
                assert.ok(fragments.every((fragment) => fragment.construction === asn1.ASN1Construction.primitive));
                assert.ok(fragments.slice(0, -1).every((fragment) => fragment.value.length === 1000));
                assert.ok(fragments.at(-1).value.length >= 1 && fragments.at(-1).value.length <= 1000);
            }
        }
    });

    it("rejects oversized primitive strings but leaves BER behavior unchanged", () => {
        for (const [ tag, length, getter ] of [
            [ 0x04, 1001, "octetString" ],
            [ 0x0C, 1001, "utf8String" ],
            [ 0x1C, 1004, "universalString" ],
            [ 0x1E, 1002, "bmpString" ],
        ]) {
            const bytes = primitive(tag, new Uint8Array(length));
            const cer = read(asn1.CERElement, bytes);
            assert.throws(() => cer[getter], asn1.ASN1ConstructionError);
            const ber = read(asn1.BERElement, bytes);
            assert.doesNotThrow(() => ber[getter]);
        }
    });

    it("rejects constructed values that should have been primitive", () => {
        for (const fragments of [
            [],
            [ primitive(0x04, []) ],
            [ primitive(0x04, [ 0x41 ]) ],
            [ primitive(0x04, new Uint8Array(1000)) ],
        ]) {
            const bytes = constructed(0x04, fragments);
            assert.throws(() => read(asn1.CERElement, bytes).octetString, asn1.ASN1Error);
            assert.doesNotThrow(() => read(asn1.BERElement, bytes).octetString);
        }
    });

    it("requires 1000-octet non-final fragments and a 1–1000-octet final fragment", () => {
        const filled = (n) => primitive(0x04, new Uint8Array(n).fill(0x41));
        for (const fragments of [
            [ filled(999), filled(2) ], // Total is 1001 but the first fragment is short.
            [ filled(1001), filled(1) ],
            [ filled(1000), filled(0) ],
            [ filled(1000), filled(1001) ],
            [ filled(999), filled(1000), filled(1) ],
        ]) {
            const bytes = constructed(0x04, fragments);
            assert.throws(() => read(asn1.CERElement, bytes).octetString, asn1.ASN1Error);
            assert.doesNotThrow(() => read(asn1.BERElement, bytes).octetString);
        }
        const valid = constructed(0x04, [ filled(1000), filled(1000), filled(1) ]);
        assert.equal(read(asn1.CERElement, valid).octetString.length, 2001);
    });

    it("requires primitive, universally tagged OCTET STRING fragments", () => {
        const nested = constructed(0x04, [ primitive(0x04, [ 0x41 ]) ]);
        for (const fragments of [
            [ nested ],
            [ primitive(0x84, [ 0x41 ]) ], // context-specific tag 4
            [ primitive(0x03, [ 0, 0x41 ]) ], // universal BIT STRING
        ]) {
            assert.throws(
                () => read(asn1.CERElement, constructed(0x04, fragments)).octetString,
                asn1.ASN1ConstructionError,
            );
        }
    });

    it("enforces the same size rule through UTF8String accessors", () => {
        for (const length of [ 1000, 1001 ]) {
            const text = "a".repeat(length);
            const encoded = _encodeUTF8String(text, CER).toBytes();
            assert.equal(encoded[0], length === 1000 ? 0x0C : 0x2C);
            assert.equal(read(asn1.CERElement, encoded).utf8String, text);
        }
        const shortConstructed = constructed(0x0C, [ primitive(0x04, [ 0x61 ]) ]);
        assert.throws(() => read(asn1.CERElement, shortConstructed).utf8String, asn1.ASN1ConstructionError);
    });

    it("reassembles a UTF-8 character split across fragment boundaries", () => {
        const text = "a".repeat(999) + "\u{1F600}";
        const el = _encodeUTF8String(text, CER);
        const decoded = read(asn1.CERElement, el.toBytes());
        assert.equal(decoded.sequence[0].value.length, 1000);
        assert.equal(decoded.sequence[0].value[999], 0xF0);
        assert.equal(decoded.utf8String, text);
    });

    it("applies the same rules to implicitly tagged string values", () => {
        const first = primitive(0x04, new Uint8Array(1000));
        const last = primitive(0x04, [ 0x41 ]);
        const valid = constructed(0x80, [ first, last ]); // [0] IMPLICIT OCTET STRING
        const decoded = read(asn1.CERElement, valid);
        assert.equal(decoded.tagClass, asn1.ASN1TagClass.context);
        assert.equal(decoded.octetString.length, 1001);
        const invalid = primitive(0x80, new Uint8Array(1001));
        assert.throws(() => read(asn1.CERElement, invalid).octetString, asn1.ASN1ConstructionError);
    });

    it("validates fragments supplied as in-memory elements too", () => {
        const fragment = new asn1.CERElement();
        fragment.tagNumber = asn1.ASN1UniversalType.octetString;
        fragment.octetString = new Uint8Array(1);
        const outer = new asn1.CERElement(
            asn1.ASN1TagClass.universal,
            asn1.ASN1Construction.constructed,
            asn1.ASN1UniversalType.octetString,
        );
        outer.construct([ fragment ]);
        assert.throws(() => outer.octetString, asn1.ASN1ConstructionError);
    });
});

describe("CER BIT STRING forms", () => {
    it("enforces the primitive/constructed boundary including the unused-bits octet", () => {
        for (const [ bits, expectedTag ] of [ [ 7992, 0x03 ], [ 7993, 0x23 ], [ 8000, 0x23 ] ]) {
            const value = new Uint8ClampedArray(bits).fill(1);
            const encoded = _encodeBitString(value, CER).toBytes();
            assert.equal(encoded[0], expectedTag);
            assert.deepEqual(read(asn1.CERElement, encoded).bitString, value);
        }
        const oversized = new Uint8Array(1001);
        assert.throws(() => read(asn1.CERElement, primitive(0x03, oversized)).bitString, asn1.ASN1ConstructionError);
        assert.equal(read(asn1.BERElement, primitive(0x03, oversized)).bitString.length, 8000);
    });

    it("counts the unused-bits octet once when deciding whether construction is required", () => {
        const full = new Uint8Array(1000); // unused count + 999 data octets
        for (const fragments of [
            [ primitive(0x03, [ 0, 0x80 ]) ],
            [ primitive(0x03, full) ],
            [ primitive(0x03, full), primitive(0x03, [ 0 ]) ],
        ]) {
            assert.throws(
                () => read(asn1.CERElement, constructed(0x03, fragments)).bitString,
                asn1.ASN1ConstructionError,
            );
        }
        const valid = constructed(0x03, [ primitive(0x03, full), primitive(0x03, [ 0, 0x80 ]) ]);
        assert.equal(read(asn1.CERElement, valid).bitString.length, 8000);
    });

    it("rejects invalid fragment sizes and invalid final unused-bits counts", () => {
        const full = new Uint8Array(1000);
        for (const fragments of [
            [ primitive(0x03, new Uint8Array(999)), primitive(0x03, [ 0, 0x80 ]) ],
            [ primitive(0x03, full), primitive(0x03, []) ],
            [ primitive(0x03, full), primitive(0x03, new Uint8Array(1001)) ],
            [ primitive(0x03, full), primitive(0x03, full), primitive(0x03, [ 1 ]) ],
            [ primitive(0x03, full), primitive(0x03, [ 8, 0 ]) ],
        ]) {
            assert.throws(() => read(asn1.CERElement, constructed(0x03, fragments)).bitString, asn1.ASN1Error);
        }
    });
});
