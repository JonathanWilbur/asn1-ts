import * as asn1 from "../../dist/index.mjs";
import decodeX690RealNumber from "../../dist/utils/decodeX690RealNumber.mjs";
import encodeX690Base10RealNumber from "../../dist/utils/encodeX690Base10RealNumber.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [ asn1.BERElement, asn1.CERElement, asn1.DERElement ];
const canonicalCodecs = [ asn1.CERElement, asn1.DERElement ];

function decode(CodecElement, contents) {
    const el = new CodecElement();
    el.value = Uint8Array.from(contents);
    return el.real;
}

function decimal(format, text) {
    return Uint8Array.from([ format, ...Buffer.from(text, "utf8") ]);
}

describe("reported REAL encodings", () => {
    it("rejects the noncanonical examples as CER/DER while accepting BER alternatives", () => {
        for (const [ contents, expected ] of [
            [ Uint8Array.of(0x90, 1, 1), 8 ],
            [ Uint8Array.of(0x84, 0, 1), 2 ],
            [ decimal(3, "1.0E+0"), 1 ],
        ]) {
            const tlv = Uint8Array.from([ 0x09, contents.length, ...contents ]);
            for (const CodecElement of codecs) {
                const el = new CodecElement();
                assert.equal(el.fromBytes(tlv), tlv.length);
                if (CodecElement === asn1.BERElement) {
                    assert.equal(el.real, expected);
                } else {
                    assert.throws(() => el.real, asn1.ASN1Error);
                }
            }
        }
    });

    it("rejects the malformed special and decimal examples in every codec", () => {
        for (const contents of [ Uint8Array.of(0x40, 0), decimal(3, "1.EBAD") ]) {
            const tlv = Uint8Array.from([ 0x09, contents.length, ...contents ]);
            for (const CodecElement of codecs) {
                const el = new CodecElement();
                assert.equal(el.fromBytes(tlv), tlv.length);
                assert.throws(() => el.real, asn1.ASN1Error);
            }
        }
    });
});

describe("REAL special values", () => {
    it("accepts the four single-octet special values", () => {
        for (const [ octet, expected ] of [
            [ 0x40, Infinity ], [ 0x41, -Infinity ], [ 0x42, NaN ], [ 0x43, -0 ],
        ]) {
            for (const CodecElement of codecs) {
                assert.ok(Object.is(decode(CodecElement, [ octet ]), expected));
            }
            assert.ok(Object.is(decodeX690RealNumber(Uint8Array.of(octet)), expected));
        }
        for (const CodecElement of codecs) {
            assert.ok(Object.is(decode(CodecElement, []), 0));
        }
    });

    it("rejects extra content and reserved special-value octets", () => {
        for (const contents of [
            [ 0x40, 0 ], [ 0x41, 1 ], [ 0x42, 0xFF ], [ 0x43, 0 ],
            [ 0x44 ], [ 0x7F ],
        ]) {
            for (const CodecElement of codecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
            }
            assert.throws(() => decodeX690RealNumber(Uint8Array.from(contents)), asn1.ASN1Error);
        }
    });
});

describe("BER decimal REAL", () => {
    it("accepts valid ISO 6093 NR1, NR2, and NR3 alternatives", () => {
        for (const [ format, text, expected ] of [
            [ 1, "  +00123", 123 ],
            [ 1, "-56780", -56780 ],
            [ 2, "0001327.", 1327 ],
            [ 2, "  123,45", 123.45 ],
            [ 2, " +123,45", 123.45 ],
            [ 2, "-.25", -0.25 ],
            [ 3, "+0,56E+4", 5600 ],
            [ 3, "+5.6e+03", 5600 ],
            [ 3, " 0,3e-04", 0.00003 ],
            [ 3, "1.E+0", 1 ],
            [ 3, "1.E3", 1000 ],
            [ 3, "1.E-001", 0.1 ],
            [ 3, "1.E+000", 1 ],
        ]) {
            const contents = decimal(format, text);
            assert.equal(decode(asn1.BERElement, contents), expected, text);
            assert.equal(decodeX690RealNumber(contents), expected, text);
        }
    });

    it("rejects malformed or partially consumed decimal fields", () => {
        for (const [ format, text ] of [
            [ 1, "123junk" ], [ 1, "1.0" ], [ 1, "1 2" ], [ 1, "1\n" ], [ 1, "\t1" ],
            // ISO 6093's leading-space marker is not the digit 0.
            [ 2, "0+123,45" ], [ 2, "1.2junk" ], [ 2, "1.2E+1" ], [ 2, "." ],
            [ 2, "1.2 " ], [ 2, "1.2\n" ], [ 2, "1.2\r\n" ], [ 2, "1.2\0" ],
            [ 3, "1.EBAD" ], [ 3, "1.2junk" ], [ 3, "1.2" ], [ 3, "1E+2" ],
            [ 3, "1.E" ], [ 3, "1.E+" ], [ 3, "1.E0" ], [ 3, "1.E-0" ],
            [ 3, "1.E+1junk" ], [ 3, "1.E+0\n" ], [ 3, "1.E+0\0" ],
        ]) {
            const contents = decimal(format, text);
            assert.throws(() => decode(asn1.BERElement, contents), asn1.ASN1Error, `${format}: ${JSON.stringify(text)}`);
            assert.throws(() => decodeX690RealNumber(contents), asn1.ASN1Error, `${format}: ${JSON.stringify(text)}`);
        }
    });

    it("rejects alternate encodings of zero without rejecting nonzero underflow", () => {
        for (const [ format, text ] of [
            [ 1, "0" ], [ 1, "-000" ], [ 2, "+0.00" ], [ 3, "0.E+0" ], [ 3, "0.0E+3" ],
        ]) {
            assert.throws(() => decode(asn1.BERElement, decimal(format, text)), asn1.ASN1Error);
        }
        assert.ok(Object.is(decode(asn1.BERElement, decimal(3, "1.E-9999")), 0));
        assert.ok(Object.is(decode(asn1.BERElement, decimal(3, "-1.E-9999")), -0));
    });
});

describe("canonical CER/DER decimal REAL", () => {
    it("accepts canonical NR3 representations", () => {
        for (const [ text, expected ] of [
            [ "1.E+0", 1 ],
            [ "-1.E+0", -1 ],
            [ "123.E-2", 1.23 ],
            [ "101.E2", 10100 ],
            [ "12.E-3", 0.012 ],
        ]) {
            for (const CodecElement of canonicalCodecs) {
                assert.equal(decode(CodecElement, decimal(3, text)), expected, text);
            }
            assert.equal(asn1.canonicalNR3Regex.test(text), true);
            assert.equal(asn1.distinguishedNR3Regex.test(text), true);
        }
    });

    it("rejects BER-valid decimal alternatives and noncanonical NR3 spellings", () => {
        for (const [ format, text ] of [
            [ 1, "1" ], [ 2, "1.0" ], [ 3, " 1.E+0" ], [ 3, "+1.E+0" ],
            [ 3, "01.E+0" ], [ 3, "10.E+0" ], [ 3, "1.0E+0" ], [ 3, "1,E+0" ],
            [ 3, "1.e+0" ], [ 3, "1.E0" ], [ 3, "1.E-0" ], [ 3, "1.E00" ],
            [ 3, "1.E+00" ], [ 3, "1.E+1" ], [ 3, "1.E-01" ], [ 3, "1.E01" ],
            [ 3, "1.EBAD" ], [ 3, "1.E+0junk" ], [ 3, "1.E+0\n" ], [ 3, "0.E+0" ],
        ]) {
            const contents = decimal(format, text);
            for (const CodecElement of canonicalCodecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error, `${format}: ${JSON.stringify(text)}`);
            }
            if (format === 3) {
                assert.equal(asn1.canonicalNR3Regex.test(text), false, text);
                assert.equal(asn1.distinguishedNR3Regex.test(text), false, text);
            }
        }
        for (const text of [ " 1.E+0", "+1.E+0", "01.E+0", "10.E+0", "1.0E+0", "1,E+0", "1.e+0", "1.E+00", "1.E+1", "1.E-01", "1.E01" ]) {
            assert.doesNotThrow(() => decode(asn1.BERElement, decimal(3, text)), text);
        }
    });
});

describe("binary REAL validation", () => {
    it("preserves BER base-8, base-16, and scaling alternatives", () => {
        for (const [ contents, expected ] of [
            [ [ 0x90, 1, 1 ], 8 ],
            [ [ 0xA0, 1, 1 ], 16 ],
            [ [ 0x84, 0, 1 ], 2 ],
            [ [ 0x88, 0, 1 ], 4 ],
            [ [ 0x8C, 0, 1 ], 8 ],
        ]) {
            assert.equal(decode(asn1.BERElement, contents), expected);
            assert.equal(decodeX690RealNumber(Uint8Array.from(contents)), expected);
            for (const CodecElement of canonicalCodecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
            }
        }
    });

    it("rejects binary encodings of zero and missing mantissas", () => {
        for (const contents of [
            [ 0x80, 0, 0 ], [ 0xC0, 0, 0 ], [ 0x80, 0, 0, 0 ],
            [ 0x80, 0 ], [ 0x81, 0, 0 ],
        ]) {
            for (const CodecElement of codecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
            }
            assert.throws(() => decodeX690RealNumber(Uint8Array.from(contents)), asn1.ASN1Error);
        }
    });

    it("rejects non-minimal mantissas and even mantissas in CER/DER", () => {
        for (const contents of [ [ 0x80, 0, 0, 1 ], [ 0x80, 0, 2 ] ]) {
            assert.doesNotThrow(() => decode(asn1.BERElement, contents));
            for (const CodecElement of canonicalCodecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
            }
        }
        for (const CodecElement of canonicalCodecs) {
            assert.equal(decode(CodecElement, [ 0x80, 0, 1 ]), 1);
        }
    });

    it("accepts minimal fixed and length-prefixed exponents", () => {
        for (const [ contents, expected ] of [
            [ [ 0x80, 0, 1 ], 1 ],
            [ [ 0x81, 0x00, 0x80, 1 ], 2 ** 128 ],
            [ [ 0x81, 0xFF, 0x7F, 1 ], 2 ** -129 ],
            [ [ 0x82, 0x00, 0x80, 0x00, 1 ], Infinity ],
            [ [ 0x82, 0xFF, 0x7F, 0xFF, 1 ], 0 ],
            [ [ 0x83, 4, 0x00, 0x80, 0x00, 0x00, 1 ], Infinity ],
            [ [ 0x83, 4, 0xFF, 0x7F, 0xFF, 0xFF, 1 ], 0 ],
        ]) {
            for (const CodecElement of codecs) {
                assert.equal(decode(CodecElement, contents), expected);
            }
        }
    });

    it("accepts a minimal three-octet exponent with a large mantissa and finite value", () => {
        // (2^32769 + 1) * 2^-32769 rounds to 1 as a binary64 value.
        const mantissa = new Uint8Array(4097);
        mantissa[0] = 2;
        mantissa[mantissa.length - 1] = 1;
        const contents = Uint8Array.from([ 0x82, 0xFF, 0x7F, 0xFF, ...mantissa ]);
        for (const CodecElement of codecs) {
            assert.equal(decode(CodecElement, contents), 1);
        }
    });

    it("rejects padded exponents or non-minimal exponent forms in CER/DER", () => {
        for (const contents of [
            [ 0x81, 0x00, 0x01, 1 ],
            [ 0x81, 0xFF, 0xFF, 1 ],
            [ 0x82, 0x00, 0x00, 0x80, 1 ],
            [ 0x83, 1, 0x01, 1 ],
            [ 0x83, 2, 0x00, 0x80, 1 ],
            [ 0x83, 3, 0x00, 0x80, 0x00, 1 ],
        ]) {
            assert.doesNotThrow(() => decode(asn1.BERElement, contents));
            for (const CodecElement of canonicalCodecs) {
                assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
            }
        }
    });

    it("rejects zero-length and padded explicit-length exponents in BER too", () => {
        for (const contents of [
            [ 0x83, 0, 1 ],
            [ 0x83, 2, 0, 1, 1 ],
            [ 0x83, 2, 0xFF, 0xFF, 1 ],
        ]) {
            assert.throws(() => decode(asn1.BERElement, contents), asn1.ASN1Error);
            assert.throws(() => decodeX690RealNumber(Uint8Array.from(contents)), asn1.ASN1Error);
        }
    });
});

describe("base-10 REAL encoder", () => {
    it("emits concise canonical NR3 that round-trips JavaScript values and signed zero", () => {
        for (const value of [
            0, -0, 1, -1, 1.25, 0.1, 1 + Number.EPSILON,
            1e21, 1e-7, Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE,
            Infinity, -Infinity, NaN,
        ]) {
            const contents = encodeX690Base10RealNumber(value);
            assert.ok(Object.is(decode(asn1.BERElement, contents), value), String(value));
            assert.ok(Object.is(decodeX690RealNumber(contents), value), String(value));
            for (const CodecElement of canonicalCodecs) {
                assert.ok(Object.is(decode(CodecElement, contents), value), String(value));
            }
        }
        for (const [ value, text ] of [
            [ 1, "1.E+0" ],
            [ 1.25, "125.E-2" ],
            [ 0.1, "1.E-1" ],
            [ -0.1, "-1.E-1" ],
            [ 0.3, "3.E-1" ],
            [ 0.1 + 0.2, "30000000000000004.E-17" ],
            [ 1000, "1.E3" ],
            [ 1e20, "1.E20" ],
            [ 1e21, "1.E21" ],
            [ 1e-6, "1.E-6" ],
            [ 1e-7, "1.E-7" ],
            [ 1 + Number.EPSILON, "10000000000000002.E-16" ],
            [ Number.MIN_VALUE, "5.E-324" ],
            [ Number.MAX_VALUE, "17976931348623157.E292" ],
        ]) {
            const contents = encodeX690Base10RealNumber(value);
            assert.equal(Buffer.from(contents).toString("ascii"), `\x03${text}`, String(value));
            assert.equal(asn1.canonicalNR3Regex.test(text), true, text);
        }
        assert.deepEqual(Array.from(encodeX690Base10RealNumber(-0)), [ 0x43 ]);
    });

    it("optionally emits human-readable BER decimal forms", () => {
        for (const [ value, marker, text ] of [
            [ 1, 1, "1" ],
            [ -1, 1, "-1" ],
            [ 1000, 1, "1000" ],
            [ 1e20, 1, "100000000000000000000" ],
            [ 0.1, 2, "0.1" ],
            [ -0.1, 2, "-0.1" ],
            [ 1.25, 2, "1.25" ],
            [ 0.1 + 0.2, 2, "0.30000000000000004" ],
            [ 1e-6, 2, "0.000001" ],
            [ 1e-7, 3, "1.E-7" ],
            [ 1e21, 3, "1.E21" ],
            [ Number.MIN_VALUE, 3, "5.E-324" ],
            [ Number.MAX_VALUE, 3, "17976931348623157.E292" ],
        ]) {
            const contents = encodeX690Base10RealNumber(value, { format: "ber" });
            assert.equal(contents[0], marker, String(value));
            assert.equal(Buffer.from(contents.subarray(1)).toString("ascii"), text);
            assert.ok(Object.is(decode(asn1.BERElement, contents), value));
            assert.ok(Object.is(decodeX690RealNumber(contents), value));
            for (const CodecElement of canonicalCodecs) {
                if (marker === 3) {
                    assert.ok(Object.is(decode(CodecElement, contents), value));
                } else {
                    assert.throws(() => decode(CodecElement, contents), asn1.ASN1Error);
                }
            }
            assert.deepEqual(
                encodeX690Base10RealNumber(value, { format: "canonical" }),
                encodeX690Base10RealNumber(value),
            );
        }
        for (const value of [ 0, -0, Infinity, -Infinity, NaN ]) {
            const contents = encodeX690Base10RealNumber(value, { format: "ber" });
            assert.deepEqual(contents, encodeX690Base10RealNumber(value));
            for (const CodecElement of codecs) {
                assert.ok(Object.is(decode(CodecElement, contents), value));
            }
        }
    });

    it("round-trips deterministic binary64 samples using canonical NR3", () => {
        // A fixed seed makes the sampled 32-bit halves repeatable.
        let state = 0x6906093;
        function next() {
            state ^= state << 13;
            state ^= state >>> 17;
            state ^= state << 5;
            return state >>> 0;
        }
        const bits = new DataView(new ArrayBuffer(8));
        for (let i = 0; i < 5000; i++) {
            bits.setUint32(0, next());
            bits.setUint32(4, next());
            const value = bits.getFloat64(0);
            const contents = encodeX690Base10RealNumber(value);
            if (Number.isFinite(value) && value !== 0) {
                assert.equal(contents[0], 0x03);
                assert.equal(asn1.canonicalNR3Regex.test(Buffer.from(contents.subarray(1)).toString("ascii")), true);
            }
            for (const CodecElement of codecs) {
                assert.ok(Object.is(decode(CodecElement, contents), value), `pattern ${i}: ${value}`);
            }
            const berContents = encodeX690Base10RealNumber(value, { format: "ber" });
            assert.ok(Object.is(decode(asn1.BERElement, berContents), value), `BER pattern ${i}: ${value}`);
            assert.ok(Object.is(decodeX690RealNumber(berContents), value), `BER pattern ${i}: ${value}`);
            if (Number.isFinite(value) && value !== 0) {
                const pattern = [ undefined, asn1.nr1Regex, asn1.nr2Regex, asn1.canonicalNR3Regex ][berContents[0]];
                assert.ok(pattern?.test(Buffer.from(berContents.subarray(1)).toString("ascii")), `BER pattern ${i}: ${value}`);
            }
        }
    });

    it("does not change the ordinary exact binary REAL encoding", () => {
        const el = new asn1.DERElement();
        el.tagNumber = asn1.ASN1UniversalType.realNumber;
        el.real = 0.1;
        assert.equal(el.toBytes().toString("hex"), "090980c90ccccccccccccd");
    });
});
