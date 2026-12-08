import * as asn1 from "../../dist/index.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [ asn1.BERElement, asn1.CERElement, asn1.DERElement ];
const canonicalCodecs = [ asn1.CERElement, asn1.DERElement ];

function decode(CodecElement, type, text) {
    const contents = Buffer.from(text, "ascii");
    const tag = type === "generalizedTime" ? 0x18 : 0x17;
    const wire = Buffer.concat([ Buffer.from([ tag, contents.length ]), contents ]);
    const el = new CodecElement();
    assert.equal(el.fromBytes(wire), wire.length);
    return el[type];
}

describe("GeneralizedTime validation", () => {
    it("accepts canonical fractions in all codecs and BER trailing zeroes only in BER", () => {
        for (const CodecElement of codecs) {
            for (const [ text, expected ] of [
                [ "20240102030405Z", "2024-01-02T03:04:05.000Z" ],
                [ "20240102030405.52Z", "2024-01-02T03:04:05.520Z" ],
                [ "20240102030405.001Z", "2024-01-02T03:04:05.001Z" ],
                [ "20240102030405.0000000001Z", "2024-01-02T03:04:05.000Z" ],
                [ "20240102030405.9995Z", "2024-01-02T03:04:06.000Z" ],
            ]) {
                assert.equal(decode(CodecElement, "generalizedTime", text).toISOString(), expected, text);
            }
        }
        for (const text of [
            "20240102030405.0Z", "20240102030405.00Z",
            "20240102030405.10Z", "20240102030405.520Z", "20240102030405.33340Z",
            "20240102030405,52Z",
        ]) {
            assert.doesNotThrow(() => decode(asn1.BERElement, "generalizedTime", text), text);
            for (const CodecElement of canonicalCodecs) {
                assert.throws(() => decode(CodecElement, "generalizedTime", text), asn1.ASN1Error, text);
            }
        }
    });

    it("rejects trailing bytes and fractions without digits", () => {
        for (const text of [
            "20240102030405ZZ", "20240102030405Zx", "20240102030405Z\n",
            "20240102030405Z\0", "20240102030405.52ZZ", "20240102030405.52Zx",
            "20240102030405.Z", "20240102030405,Z",
            "20240102030405.", "20240102030405,+0100",
        ]) {
            for (const CodecElement of codecs) {
                assert.throws(() => decode(CodecElement, "generalizedTime", text), asn1.ASN1Error, text);
            }
        }
    });

    it("validates the local calendar fields before applying a BER offset", () => {
        for (const text of [
            "20240230030405+0000", // February 30th
            "20230229030405-0100", // Leap day on non leap year
            "20241302030405+0100", // Month 13
            "20240002030405+0100", // Month 0
            "20240100030405+0100", // Day 0
            "20240102240405+0100", // Hour 24
            "20240102036005+0100", // Minute 60
            "20240102030460+0100", // Second 60
        ]) {
            assert.throws(() => decode(asn1.BERElement, "generalizedTime", text), asn1.ASN1Error, text);
        }
        for (const [ text, expected ] of [
            [ "20240229030405+0100", "2024-02-29T02:04:05.000Z" ],
            [ "20240101003000+0100", "2023-12-31T23:30:00.000Z" ],
            [ "00991231235959.9995-0100", "0100-01-01T01:00:00.000Z" ],
            [ "20240102030405+23", "2024-01-01T04:04:05.000Z" ],
        ]) {
            assert.equal(decode(asn1.BERElement, "generalizedTime", text).toISOString(), expected, text);
        }
    });

    it("rejects out-of-range BER timezone offsets", () => {
        for (const text of [
            "20240102030405+2400",
            "20240102030405-2360",
            "20240102030405+99",
            "20240102030405-9999",
        ]) {
            assert.throws(() => decode(asn1.BERElement, "generalizedTime", text), asn1.ASN1Error, text);
        }
    });
});

describe("UTCTime validation", () => {
    it("rejects extra bytes after the UTC marker in all codecs", () => {
        for (const text of [
            "240102030405ZZ", "240102030405Zx", "240102030405Z\n", "240102030405Z\0",
        ]) {
            for (const CodecElement of codecs) {
                assert.throws(() => decode(CodecElement, "utcTime", text), asn1.ASN1Error, text);
            }
        }
        assert.throws(() => decode(asn1.BERElement, "utcTime", "2401020304ZZ"), asn1.ASN1Error);
    });

    it("validates BER offset dates and timezone fields", () => {
        for (const text of [
            "240230030405+0000", // February 30th
            "230229030405-0100", // Leap day on non leap year
            "241302030405+0100", // Month 13
            "240000030405+0100", // Month 0, day 0
            "240102240405+0100", // Hour 24
            "240102036005+0100", // Minute 60
            "240102030460+0100", // Second 60
            "240102030405+2400", // Offset hour 24
            "240102030405-2360", // Offset second 60
            "240102030405+9999", // Nonsense offset
        ]) {
            assert.throws(() => decode(asn1.BERElement, "utcTime", text), asn1.ASN1Error, text);
        }
        for (const [ text, expected ] of [
            [ "240229235959+0230", "2024-02-29T21:29:59.000Z" ],
            [ "2402292359-0100", "2024-03-01T00:59:00.000Z" ],
            [ "240101003000+0100", "2023-12-31T23:30:00.000Z" ],
        ]) {
            assert.equal(decode(asn1.BERElement, "utcTime", text).toISOString(), expected, text);
        }
    });
});
