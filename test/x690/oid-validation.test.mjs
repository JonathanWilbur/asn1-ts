import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [ asn1.BERElement, asn1.CERElement, asn1.DERElement ];

describe("OID arc validation", () => {
    it("rejects every one-octet unterminated RELATIVE-OID subidentifier", () => {
        for (const CodecElement of codecs) {
            for (let octet = 0x81; octet <= 0xFF; octet++) {
                const el = new CodecElement();
                const wire = Buffer.from([ 0x0D, 0x01, octet ]);
                assert.equal(el.fromBytes(wire), wire.length);
                assert.throws(() => el.relativeObjectIdentifier, asn1.ASN1TruncationError);
                assert.throws(() => functional._decodeRelativeOID(el), asn1.ASN1TruncationError);
            }
            const el = new CodecElement();
            el.value = Uint8Array.of(0x80);
            assert.throws(() => el.relativeObjectIdentifier, asn1.ASN1PaddingError);
            for (const octet of [ 0, 1, 0x7F ]) {
                el.value = Uint8Array.of(octet);
                assert.deepEqual(el.relativeObjectIdentifier, [ octet ]);
            }
        }
    });

    it("rejects truncated single-octet arcs in both OID decoding paths", () => {
        for (const octet of [ 0x81, 0xFE, 0xFF ]) {
            const bytes = Uint8Array.of(octet);
            assert.throws(() => asn1.ObjectIdentifier.fromBytes(bytes), asn1.ASN1TruncationError);
            const oid = asn1.ObjectIdentifier.fromBytesUnsafe(bytes);
            assert.throws(() => oid.nodes, asn1.ASN1TruncationError);
            assert.throws(() => oid.nodesBigAndSmall, asn1.ASN1TruncationError);
            assert.throws(() => oid.toString(), asn1.ASN1TruncationError);
        }
        const padded = asn1.ObjectIdentifier.fromBytesUnsafe(Uint8Array.of(0x80));
        assert.throws(() => padded.nodes, asn1.ASN1PaddingError);
        assert.throws(() => padded.nodesBigAndSmall, asn1.ASN1PaddingError);
    });

    it("rejects invalid first, second, and suffix arcs, including both prefix forms", () => {
        const prefix = asn1.ObjectIdentifier.fromParts([ 2, 5 ]);
        for (const invalid of [ -1, -0.5, 0.5, NaN, Infinity, -Infinity, undefined, 1n ]) {
            for (const construct of [
                () => asn1.ObjectIdentifier.fromParts([ invalid, 1 ]),
                () => asn1.ObjectIdentifier.fromParts([ 2, invalid ]),
                () => asn1.ObjectIdentifier.fromParts([ 2, 5, invalid ]),
                () => asn1.ObjectIdentifier.fromParts([ invalid ], 2),
                () => asn1.ObjectIdentifier.fromParts([ 5, invalid ], 2),
                () => asn1.ObjectIdentifier.fromParts([ invalid ], prefix),
            ]) {
                assert.throws(construct, Error, String(invalid));
            }
        }
        for (const first of [ 0, 1 ]) {
            assert.throws(() => asn1.ObjectIdentifier.fromParts([ first, 40 ]));
            assert.throws(() => asn1.ObjectIdentifier.fromParts([ 40 ], first));
        }
    });

    it("validates RELATIVE-OID arcs before encoding or replacing an element's value", () => {
        for (const CodecElement of codecs) {
            const el = new CodecElement();
            el.relativeObjectIdentifier = [ 1, 2 ];
            const before = Buffer.from(el.value);
            for (const invalid of [ -1, -0.5, 0.5, NaN, Infinity, -Infinity, undefined, 1n ]) {
                for (const arcs of [ [ invalid ], [ 1, invalid ], [ invalid, 128 ] ]) {
                    assert.throws(() => { el.relativeObjectIdentifier = arcs; }, asn1.ASN1Error);
                    assert.deepEqual(Buffer.from(el.value), before);
                }
            }
            el.relativeObjectIdentifier = [ 0, 127, 128, Number.MAX_SAFE_INTEGER ];
            assert.deepEqual(el.relativeObjectIdentifier, [ 0, 127, 128, Number.MAX_SAFE_INTEGER ]);
        }
    });

    it("preserves valid large arcs and suffixes without rounding", () => {
        const exactNumber = (2 ** 56) - 96;
        const numeric = asn1.ObjectIdentifier.fromParts([ 2, exactNumber ]);
        assert.deepEqual(numeric.nodesBigAndSmall, [ 2, BigInt(exactNumber) ]);

        const huge = 9007199254740993n;
        const prefix = asn1.ObjectIdentifier.fromStringWithBigArcs(`2.${huge}.18446744073709551617`);
        const oid = asn1.ObjectIdentifier.fromParts([ 0, 127, 128 ], prefix);
        assert.deepEqual(oid.nodesBigAndSmall, [ 2, huge, 18446744073709551617n, 0, 127, 128 ]);
        assert.equal(oid.toString(), `2.${huge}.18446744073709551617.0.127.128`);
        assert.deepEqual(asn1.ObjectIdentifier.fromBytes(oid.toBytes()).nodesBigAndSmall, oid.nodesBigAndSmall);
    });
});
