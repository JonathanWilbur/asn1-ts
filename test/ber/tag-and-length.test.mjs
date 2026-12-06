import * as asn1 from "../../dist/index.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

function longOctetString(lengthOctets, contents = []) {
    return new Uint8Array([ 0x04, 0x80 | lengthOctets.length, ...lengthOctets, ...contents ]);
}

describe("BER identifier and length forms", () => {
    it("rejects high-tag-number form for tags below 31 in every class", () => {
        for (const tagClass of [
            asn1.ASN1TagClass.universal,
            asn1.ASN1TagClass.application,
            asn1.ASN1TagClass.context,
            asn1.ASN1TagClass.private,
        ]) {
            for (const tag of [ 0, 1, 2, 30 ]) {
                const bytes = new Uint8Array([ (tagClass << 6) | 0x1F, tag, 0 ]);
                assert.throws(
                    () => new asn1.BERElement().fromBytes(bytes),
                    /tag number could have been encoded in short form/,
                );
            }
        }
        // The report's example: the malformed identifier must not decode as INTEGER 1.
        assert.throws(
            () => new asn1.BERElement().fromBytes(Uint8Array.of(0x1F, 0x02, 0x01, 0x01)),
            /tag number could have been encoded in short form/,
        );
    });

    it("continues to decode valid high-tag-number forms through 16-bit tags", () => {
        for (const tagClass of [
            asn1.ASN1TagClass.universal,
            asn1.ASN1TagClass.application,
            asn1.ASN1TagClass.context,
            asn1.ASN1TagClass.private,
        ]) {
            for (const tag of [ 31, 127, 128, 16384, 65535 ]) {
                const original = new asn1.BERElement(tagClass, asn1.ASN1Construction.primitive, tag);
                const bytes = original.toBytes();
                const decoded = new asn1.BERElement();
                assert.equal(decoded.fromBytes(bytes), bytes.length);
                assert.equal(decoded.tagClass, tagClass);
                assert.equal(decoded.tagNumber, tag);
            }
        }
    });

    it("still rejects padded and truncated high-tag-number identifiers", () => {
        assert.throws(
            () => new asn1.BERElement().fromBytes(Uint8Array.of(0x1F, 0x80, 0x1F, 0x00)),
            asn1.ASN1PaddingError,
        );
        for (const bytes of [
            [ 0x1F ], [ 0x1F, 0x1F ], [ 0x9F, 0x1F ], [ 0x1F, 0x81, 0x00 ],
        ]) {
            assert.throws(() => new asn1.BERElement().fromBytes(new Uint8Array(bytes)), asn1.ASN1TruncationError);
        }
    });

    it("accepts BER long-form lengths with any permitted number of leading zeroes", () => {
        for (const count of [ 1, 2, 3, 4, 5, 6, 126 ]) {
            const length = new Array(count).fill(0);
            length[count - 1] = 1;
            const data = longOctetString(length, [ 0x41 ]);
            const decoded = new asn1.BERElement();
            assert.equal(decoded.fromBytes(data), data.length);
            assert.deepEqual(Array.from(decoded.octetString), [ 0x41 ]);
        }

        const empty = longOctetString(new Array(126).fill(0));
        const decodedEmpty = new asn1.BERElement();
        assert.equal(decodedEmpty.fromBytes(empty), empty.length);
        assert.equal(decodedEmpty.octetString.length, 0);

        // The example from the review uses five length octets for one byte.
        const example = Uint8Array.of(0x04, 0x85, 0, 0, 0, 0, 1, 0x41);
        const decoded = new asn1.BERElement();
        assert.equal(decoded.fromBytes(example), example.length);
        assert.deepEqual(Array.from(decoded.octetString), [ 0x41 ]);
    });

    it("decodes non-minimal long lengths around the short-form boundary", () => {
        for (const length of [ 0, 1, 127, 128, 255, 256 ]) {
            const lengthOctets = [ 0, 0, 0, (length >>> 8) & 0xFF, length & 0xFF ];
            const contents = new Uint8Array(length).fill(0x5A);
            const data = longOctetString(lengthOctets, contents);
            const decoded = new asn1.BERElement();
            assert.equal(decoded.fromBytes(data), data.length);
            assert.deepEqual(decoded.octetString, contents);
        }
    });

    it("preserves consumed length and zero-copy behavior for padded lengths", () => {
        const data = Uint8Array.of(0x04, 0x85, 0, 0, 0, 0, 1, 0x41, 0x05, 0);
        const view = new asn1.BERElement();
        const copy = new asn1.BERElement();
        assert.equal(view.fromBytes(data, true), 8);
        assert.equal(copy.fromBytes(data), 8);
        data[7] = 0x42;
        assert.equal(view.value[0], 0x42);
        assert.equal(copy.value[0], 0x41);
        const trailing = new asn1.BERElement();
        assert.equal(trailing.fromBytes(data.subarray(8)), 2);
        assert.equal(trailing.tagNumber, asn1.ASN1UniversalType.nill);
    });

    it("decodes nested BER elements with padded long lengths", () => {
        const bytes = Uint8Array.of(
            0x30, 0x0B,
            0x04, 0x85, 0, 0, 0, 0, 1, 0x41,
            0x02, 0x01, 0x05,
        );
        const outer = new asn1.BERElement();
        assert.equal(outer.fromBytes(bytes), bytes.length);
        assert.equal(outer.sequence.length, 2);
        assert.deepEqual(Array.from(outer.sequence[0].octetString), [ 0x41 ]);
        assert.equal(outer.sequence[1].integer, 5);
    });

    it("checks truncated headers and contents without signed 32-bit overflow", () => {
        for (const data of [
            Uint8Array.of(0x04, 0x85, 0, 0, 0, 0),
            Uint8Array.of(0x04, 0x85, 0, 0, 0, 0, 2, 0x41),
            Uint8Array.of(0x04, 0x84, 0x80, 0, 0, 0), // 2^31 bytes, not a negative length.
            Uint8Array.of(0x04, 0x87, 0x1F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF), // MAX_SAFE_INTEGER
        ]) {
            assert.throws(() => new asn1.BERElement().fromBytes(data), asn1.ASN1TruncationError);
        }
    });

    it("rejects lengths beyond the safe integer range", () => {
        for (const length of [
            [ 0x20, 0, 0, 0, 0, 0, 0 ], // 2^53
            [ 0, 0x20, 0, 0, 0, 0, 0, 0 ],
            new Array(126).fill(0xFF),
        ]) {
            assert.throws(
                () => new asn1.BERElement().fromBytes(longOctetString(length)),
                asn1.ASN1OverflowError,
            );
        }
    });

    it("preserves reserved and indefinite length handling", () => {
        assert.throws(() => new asn1.BERElement().fromBytes(Uint8Array.of(4, 0xFF)), asn1.ASN1UndefinedError);
        assert.throws(() => new asn1.BERElement().fromBytes(Uint8Array.of(4, 0x80, 0, 0)), asn1.ASN1ConstructionError);
        const constructed = new asn1.BERElement();
        assert.equal(constructed.fromBytes(Uint8Array.of(0x24, 0x80, 0, 0)), 4);
        assert.equal(constructed.octetString.length, 0);
    });

    it("does not relax CER or DER minimal-length checks", () => {
        for (const CodecElement of [ asn1.CERElement, asn1.DERElement ]) {
            for (const length of [ [ 0x7F ], [ 0, 0, 0, 0, 0x7F ] ]) {
                const data = longOctetString(length, new Uint8Array(127));
                assert.throws(() => new CodecElement().fromBytes(data), asn1.ASN1Error);
            }
        }
    });
});
