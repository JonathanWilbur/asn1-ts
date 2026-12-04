import * as asn1 from "../../dist/index.mjs";
import { BER, CER, DER, _encodeObjectIdentifier } from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const vectors = [
    [ 9007199254740910, "8fffffffffffff7e" ],
    [ 9007199254740911, "8fffffffffffff7f" ], // Combined value is MAX_SAFE_INTEGER.
    [ 9007199254740912, "9080808080808000" ], // Combined value is MAX_SAFE_INTEGER + 1.
    [ 9007199254740988, "908080808080804c" ],
    [ 9007199254740989, "908080808080804d" ],
    [ 9007199254740990, "908080808080804e" ],
    [ 9007199254740991, "908080808080804f" ],
];

describe("OBJECT IDENTIFIER combined first subidentifier", () => {
    it("encodes safe second arcs exactly on both sides of the precision boundary", () => {
        for (const [ second, hex ] of vectors) {
            const text = `2.${second}`;
            const constructors = [
                () => asn1.ObjectIdentifier.fromParts([ 2, second ]),
                () => asn1.ObjectIdentifier.fromParts([ second ], 2),
                () => asn1.ObjectIdentifier.fromString(text),
                () => asn1.ObjectIdentifier.fromStringWithBigArcs(text),
            ];
            for (const construct of constructors) {
                const oid = construct();
                assert.equal(oid.toBytes().toString("hex"), hex, text);
                assert.deepEqual(oid.nodesBigAndSmall, [ 2, second ]);
                assert.equal(oid.toString(), text);
                assert.deepEqual(asn1.ObjectIdentifier.fromBytes(oid.toBytes()).nodesBigAndSmall, [ 2, second ]);
            }
        }
    });

    it("does not alias distinct OIDs near MAX_SAFE_INTEGER", () => {
        const first = asn1.ObjectIdentifier.fromStringWithBigArcs("2.9007199254740988");
        const second = asn1.ObjectIdentifier.fromStringWithBigArcs("2.9007199254740989");
        assert.notDeepEqual(first.toBytes(), second.toBytes());
        assert.equal(asn1.ObjectIdentifier.compare(first, second), false);

        const safe = asn1.ObjectIdentifier.fromStringWithBigArcs("2.9007199254740991");
        const big = asn1.ObjectIdentifier.fromStringWithBigArcs("2.9007199254740992");
        assert.equal(safe.toBytes().toString("hex"), "908080808080804f");
        assert.equal(big.toBytes().toString("hex"), "9080808080808050");
        assert.equal(asn1.ObjectIdentifier.compare(safe, big), false);
        assert.deepEqual(big.nodesBigAndSmall, [ 2, 9007199254740992n ]);
    });

    it("handles exactly representable large numeric arcs without rounding the sum", () => {
        const second = (2 ** 56) - 96;
        const oid = asn1.ObjectIdentifier.fromParts([ 2, second ]);
        assert.equal(oid.toBytes().toString("hex"), "ffffffffffffff70");
        assert.deepEqual(oid.nodesBigAndSmall, [ 2, BigInt(second) ]);
        assert.equal(oid.toString(), `2.${BigInt(second)}`);
        // The number-based encoder retains its existing eight-octet limit.
        assert.throws(
            () => asn1.ObjectIdentifier.fromParts([ 2, (2 ** 56) - 80 ]),
            asn1.ASN1OverflowError,
        );
    });

    it("retains subsequent arcs and works with both prefix forms", () => {
        const second = Number.MAX_SAFE_INTEGER;
        const expected = "908080808080804f007f8100";
        const prefix = asn1.ObjectIdentifier.fromParts([ 2, second ]);
        for (const oid of [
            asn1.ObjectIdentifier.fromParts([ 2, second, 0, 127, 128 ]),
            asn1.ObjectIdentifier.fromParts([ second, 0, 127, 128 ], 2),
            asn1.ObjectIdentifier.fromParts([ 0, 127, 128 ], prefix),
            asn1.ObjectIdentifier.fromStringWithBigArcs(`2.${second}.0.127.128`),
        ]) {
            assert.equal(oid.toBytes().toString("hex"), expected);
            assert.deepEqual(oid.nodesBigAndSmall, [ 2, second, 0, 127, 128 ]);
        }

        // An oversized later arc takes the big-arc encoder path.
        const huge = 1n << 70n;
        const oid = asn1.ObjectIdentifier.fromStringWithBigArcs(`2.${second}.${huge}`);
        assert.equal(oid.toBytes().subarray(0, 8).toString("hex"), "908080808080804f");
        assert.deepEqual(oid.nodesBigAndSmall, [ 2, second, huge ]);
    });

    it("encodes the exact bytes through BER, CER and DER element APIs", () => {
        const oid = asn1.ObjectIdentifier.fromParts([ 2, Number.MAX_SAFE_INTEGER ]);
        const expected = Buffer.from("0608908080808080804f", "hex");
        for (const [ factory, CodecElement ] of [
            [ BER, asn1.BERElement ], [ CER, asn1.CERElement ], [ DER, asn1.DERElement ],
        ]) {
            const el = _encodeObjectIdentifier(oid, factory);
            assert.deepEqual(el.toBytes(), expected);
            const decoded = new CodecElement();
            decoded.fromBytes(expected);
            assert.deepEqual(decoded.objectIdentifier.nodesBigAndSmall, [ 2, Number.MAX_SAFE_INTEGER ]);
        }
    });
});
