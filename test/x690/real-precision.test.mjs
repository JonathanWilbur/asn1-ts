import * as asn1 from "../../dist/index.mjs";
import { BER, CER, DER, _encodeReal } from "../../dist/functional.mjs";
import decodeX690RealNumber from "../../dist/utils/decodeX690RealNumber.mjs";
import dissectFloat from "../../dist/utils/dissectFloat.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

// Independent X.690 TLVs: the two-octet exponents are signed big-endian.
const golden = [
    [ 0, "0900" ],
    [ -0, "090143" ],
    [ Infinity, "090140" ],
    [ -Infinity, "090141" ],
    [ NaN, "090142" ],
    [ 1, "0903800001" ],
    [ -1, "0903c00001" ],
    [ 1 + (2 ** -32), "090780e00100000001" ],
    [ 1 + (2 ** -40), "090880d8010000000001" ],
    [ 1 + Number.EPSILON, "090980cc10000000000001" ],
    [ Number.MAX_SAFE_INTEGER, "090980001fffffffffffff" ],
    [ 2 ** 53, "0903803501" ],
    [ 2 ** -128, "0903808001" ],
    [ 2 ** -129, "090481ff7f01" ],
    [ 2 ** 127, "0903807f01" ],
    [ 2 ** 128, "090481008001" ],
    [ Number.MIN_VALUE, "090481fbce01" ],
    [ -Number.MIN_VALUE, "0904c1fbce01" ],
    [ 2 ** -1022, "090481fc0201" ],
    [ (2 ** -1022) - Number.MIN_VALUE, "090a81fbce0fffffffffffff" ],
    [ (2 ** -1022) + Number.MIN_VALUE, "090a81fbce10000000000001" ],
    [ Number.MAX_VALUE, "090a8103cb1fffffffffffff" ],
    [ -Number.MAX_VALUE, "090ac103cb1fffffffffffff" ],
];

function label(value) {
    return Object.is(value, -0) ? "-0" : String(value);
}

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, BER ],
    [ asn1.CERElement, CER ],
    [ asn1.DERElement, DER ],
]) {
    describe(`${CodecElement.name} binary REAL precision`, () => {
        it("encodes exact independent binary64 test vectors", () => {
            for (const [ value, hex ] of golden) {
                const el = _encodeReal(value, factory);
                assert.equal(el.toBytes().toString("hex"), hex, label(value));
            }
        });

        it("decodes independent binary64 test vectors exactly", () => {
            for (const [ value, hex ] of golden) {
                const bytes = Buffer.from(hex, "hex");
                const el = new CodecElement();
                assert.equal(el.fromBytes(bytes), bytes.length);
                assert.ok(Object.is(el.real, value), `${label(value)} decoded as ${label(el.real)}`);
                assert.ok(Object.is(decodeX690RealNumber(el.value), value), label(value));
            }
        });

        it("round-trips deterministic binary64 bit patterns without losing precision", () => {
            // A fixed-seed xorshift32 generator gives every codec the same
            // repeatable sequence of 32-bit patterns. This is a sample, not
            // an exhaustive test of all possible binary64 values.
            let state = 0x6902021;
            function next() {
                state ^= state << 13;
                state ^= state >>> 17;
                state ^= state << 5;
                // Bitwise operations use signed 32-bit values; convert the
                // resulting bit pattern to an unsigned 32-bit number.
                return state >>> 0;
            }
            // Fill the high and low halves of an IEEE 754 binary64 value and
            // interpret those eight bytes as a JavaScript number. DataView's
            // default byte order is big-endian for both writes and the read.
            const bits = new DataView(new ArrayBuffer(8));
            for (let i = 0; i < 5000; i++) {
                bits.setUint32(0, next());
                bits.setUint32(4, next());
                const value = bits.getFloat64(0);
                const encoded = _encodeReal(value, factory).toBytes();
                const decoded = new CodecElement();
                decoded.fromBytes(encoded);
                // Object.is requires exact equality, distinguishes +0 from -0,
                // and treats NaN as equal to NaN (not its payload bits). The
                // golden-vector tests above independently check the wire bytes.
                assert.ok(Object.is(decoded.real, value), `pattern ${i}: ${value} decoded as ${decoded.real}`);
            }
        });
    });
}

describe("binary REAL rounding and BER alternatives", () => {
    function readBER(contents) {
        const el = new asn1.BERElement();
        el.value = Uint8Array.from(contents);
        return el.real;
    }

    it("decodes BER base 8 and scaling with a seven-octet mantissa", () => {
        const contents = [ 0x98, 0xEE, 0x10, 0, 0, 0, 0, 0, 1 ];
        assert.equal(readBER(contents), 1 + Number.EPSILON);
        assert.equal(decodeX690RealNumber(Uint8Array.from(contents)), 1 + Number.EPSILON);
        const base16 = [ 0xA0, 0xF3, 0x10, 0, 0, 0, 0, 0, 1 ];
        assert.equal(readBER(base16), 1 + Number.EPSILON);
        assert.equal(decodeX690RealNumber(Uint8Array.from(base16)), 1 + Number.EPSILON);
    });

    it("does not underflow an exponent before applying the mantissa", () => {
        assert.equal(readBER([ 0x81, 0xFB, 0xCD, 2 ]), Number.MIN_VALUE); // 2 * 2^-1075
        assert.ok(Object.is(readBER([ 0x81, 0xFB, 0xCD, 1 ]), 0)); // half-way to MIN_VALUE
        assert.ok(Object.is(readBER([ 0xC1, 0xFB, 0xCD, 1 ]), -0));
        assert.equal(readBER([ 0x81, 0xFB, 0xCD, 3 ]), 2 * Number.MIN_VALUE);
    });

    it("rounds long mantissas to nearest, with ties to even", () => {
        // 2^54 + 2 and +6 are respectively half-way above 1 and 1+EPSILON.
        assert.equal(readBER([ 0x80, 0xCA, 0x40, 0, 0, 0, 0, 0, 2 ]), 1);
        assert.equal(readBER([ 0x80, 0xCA, 0x40, 0, 0, 0, 0, 0, 6 ]), 1 + 2 * Number.EPSILON);
        assert.equal(readBER([ 0x80, 0xCA, 0x40, 0, 0, 0, 0, 0, 3 ]), 1 + Number.EPSILON);
    });

    it("handles BER exponents far outside the binary64 range", () => {
        assert.ok(Object.is(readBER([ 0x82, 0x80, 0, 0, 1 ]), 0));
        assert.ok(Object.is(readBER([ 0xC2, 0x80, 0, 0, 1 ]), -0));
        assert.equal(readBER([ 0x82, 0x7F, 0xFF, 0xFF, 1 ]), Infinity);
        assert.equal(readBER([ 0xC2, 0x7F, 0xFF, 0xFF, 1 ]), -Infinity);
    });

    it("uses the actual last mantissa octet for DER/CER oddness checks", () => {
        // Odd 2^100 + 2^47 + 1, scaled by 2^-100, rounds just above the midpoint.
        const mantissa = (1n << 100n) + (1n << 47n) + 1n;
        const hex = mantissa.toString(16).padStart(26, "0");
        const contents = Buffer.concat([ Buffer.from([ 0x80, 0x9C ]), Buffer.from(hex, "hex") ]);
        for (const CodecElement of [ asn1.CERElement, asn1.DERElement ]) {
            const el = new CodecElement();
            el.value = contents;
            assert.equal(el.real, 1 + Number.EPSILON);
            el.value = Uint8Array.from([ 0x80, 0xCA, 0x40, 0, 0, 0, 0, 0, 2 ]);
            assert.throws(() => el.real, asn1.ASN1Error);
        }
    });

    it("rounds correctly at the normal/subnormal and finite/infinite boundaries", () => {
        const vectors = [
            // Half-way between the largest subnormal and the smallest normal.
            [ [ 0x81, 0xFB, 0xCD, 0x1F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF ], 2 ** -1022 ],
            // Half-way between the two largest subnormals; ties round to even.
            [ [ 0x81, 0xFB, 0xCD, 0x1F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFD ], (2 ** -1022) - 2 * Number.MIN_VALUE ],
            // Just below, and exactly at, the finite/infinite rounding threshold.
            [ [ 0x81, 0x03, 0xC9, 0x7F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFD ], Number.MAX_VALUE ],
            [ [ 0x81, 0x03, 0xCA, 0x3F, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF ], Infinity ],
        ];
        for (const [ contents, expected ] of vectors) {
            for (const CodecElement of [ asn1.BERElement, asn1.CERElement, asn1.DERElement ]) {
                const el = new CodecElement();
                el.value = Uint8Array.from(contents);
                assert.equal(el.real, expected);
                assert.equal(decodeX690RealNumber(el.value), expected);
            }
        }
    });
});

describe("dissectFloat binary64 components", () => {
    it("retains the full significand and correctly distinguishes subnormals", () => {
        assert.deepEqual(dissectFloat(1 + Number.EPSILON), {
            negative: false, exponent: -52, mantissa: (2 ** 52) + 1,
        });
        assert.deepEqual(dissectFloat(Number.MIN_VALUE), {
            negative: false, exponent: -1074, mantissa: 1,
        });
        assert.deepEqual(dissectFloat(-Number.MIN_VALUE), {
            negative: true, exponent: -1074, mantissa: 1,
        });
        assert.deepEqual(dissectFloat(-0), {
            negative: true, exponent: -1074, mantissa: 0,
        });
    });
});
