import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import convertBytesToText from "../../dist/utils/convertBytesToText.mjs";
import convertTextToBytes from "../../dist/utils/convertTextToBytes.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const types = [
    [ "numericString", 0x12, " 0123456789", functional._encodeNumericString, functional._decodeNumericString ],
    [ "printableString", 0x13, " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'()+,-./:=?", functional._encodePrintableString, functional._decodePrintableString ],
    [ "visibleString", 0x1A, null, functional._encodeVisibleString, functional._decodeVisibleString ],
    [ "ia5String", 0x16, null, functional._encodeIA5String, functional._decodeIA5String ],
];

function permitted(name, characters, c) {
    if (name === "ia5String") return c <= 0x7F;
    if (name === "visibleString") return c >= 0x20 && c <= 0x7E;
    return characters.includes(String.fromCharCode(c));
}

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, functional.BER ],
    [ asn1.CERElement, functional.CER ],
    [ asn1.DERElement, functional.DER ],
]) {
    describe(`${CodecElement.name} restricted strings`, () => {
        it("checks each byte against its independent alphabet while leaving encoding unchecked", () => {
            for (const [ name, tag, characters ] of types) {
                for (let c = 0; c <= 255; c++) {
                    const text = String.fromCharCode(c);
                    const valid = permitted(name, characters, c);
                    const el = new CodecElement();
                    el[name] = text;
                    assert.deepEqual(Buffer.from(el.value), Buffer.from(text, "utf8"), `${name} encode ${c}`);
                    const wire = Uint8Array.of(tag, 1, c);
                    assert.equal(el.fromBytes(wire), wire.length);
                    if (valid) {
                        assert.equal(el[name], text, `${name} decode ${c}`);
                    } else {
                        assert.throws(() => el[name], asn1.ASN1CharactersError, `${name} decode ${c}`);
                    }
                }
            }
        });

        it("leaves functional encoders unchecked and validates their decoded contents", () => {
            for (const [ name, , , encode, decode ] of types) {
                const valid = name === "numericString" ? "12" : "Az";
                const encoded = encode(valid, factory);
                assert.equal(decode(encoded), valid);
                for (const invalid of [ "\u00E9", "\uD800", "\u{1F600}" ]) {
                    const el = encode(invalid, factory);
                    assert.deepEqual(Buffer.from(el.value), Buffer.from(invalid, "utf8"));
                    assert.throws(() => decode(el), asn1.ASN1CharactersError);
                }
            }
            for (const [ encode, decode, invalid ] of [
                [ functional._encodeNumericString, functional._decodeNumericString, "A" ],
                [ functional._encodePrintableString, functional._decodePrintableString, "*" ],
                [ functional._encodeVisibleString, functional._decodeVisibleString, "\n" ],
            ]) {
                const el = encode(invalid, factory);
                assert.throws(() => decode(el), asn1.ASN1CharactersError);
            }
        });

        it("rejects multi-octet and malformed encodings as IA5String", () => {
            const el = new CodecElement();
            for (const bytes of [
                [ 0xC2, 0x80 ], [ 0xC3, 0xA9 ], [ 0xEF, 0xBB, 0xBF ],
                [ 0xC0, 0x80 ], [ 0xF0, 0x9F, 0x98, 0x80 ], [ 0x41, 0x80 ],
            ]) {
                el.value = Uint8Array.from(bytes);
                assert.throws(() => el.ia5String, asn1.ASN1CharactersError);
                el.value = Uint8Array.of(0x41);
                assert.equal(el.ia5String, "A");
            }
        });
    });

    describe(`${CodecElement.name} UTF8String`, () => {
        it("round-trips valid UTF-8 including supplementary characters and U+FEFF", () => {
            for (const text of [ "", "ASCII", "é中", "A\u{1F600}B", "\u{10000}\u{10FFFF}", "\uFEFFA" ]) {
                const el = functional._encodeUTF8String(text, factory);
                assert.deepEqual(Buffer.from(el.value), Buffer.from(text, "utf8"));
                assert.equal(functional._decodeUTF8String(el), text);
            }
            const backing = Uint8Array.of(0xFF, 0xEF, 0xBB, 0xBF, 0x41, 0xFF);
            const el = new CodecElement();
            el.value = backing.subarray(1, 5);
            assert.equal(el.utf8String, "\uFEFFA");
        });

        it("rejects malformed UTF-8 and remains usable after a failed decode", () => {
            for (const bytes of [
                [ 0xFF ], [ 0x80 ], [ 0xC0, 0x80 ], [ 0xE0, 0x80, 0x80 ],
                [ 0xF0, 0x80, 0x80, 0x80 ], [ 0xC3, 0x28 ],
                [ 0xED, 0xA0, 0x80 ], [ 0xED, 0xBF, 0xBF ],
                [ 0xF4, 0x90, 0x80, 0x80 ], [ 0xF5, 0x80, 0x80, 0x80 ],
                [ 0xC2 ], [ 0xF0, 0x9F, 0x98 ], [ 0xEF, 0xBB ],
            ]) {
                const el = new CodecElement();
                el.value = Uint8Array.from(bytes);
                assert.throws(() => el.utf8String, asn1.ASN1CharactersError);
                assert.throws(() => functional._decodeUTF8String(el), asn1.ASN1CharactersError);
                el.value = Uint8Array.of(0x41);
                assert.equal(el.utf8String, "A");
            }
        });

        it("retains unchecked UTF-8 encoding behavior for unpaired surrogates", () => {
            const el = new CodecElement();
            for (const value of [ "\uD800", "\uDBFF", "\uDC00", "\uDFFF", "A\uD800B", "\uD800\uD800" ]) {
                el.utf8String = value;
                assert.deepEqual(Buffer.from(el.value), Buffer.from(value, "utf8"));
                assert.equal(el.utf8String, Buffer.from(value, "utf8").toString("utf8"));
                assert.deepEqual(Buffer.from(functional._encodeUTF8String(value, factory).value), Buffer.from(value, "utf8"));
            }
        });
    });
}

describe("constructed restricted strings", () => {
    it("validates BER fragments after reassembly", () => {
        for (const [ name, tag, , , , valid, invalid ] of [
            [ ...types[0], 0x31, 0x41 ],
            [ ...types[1], 0x41, 0x2A ],
            [ ...types[2], 0x41, 0x1F ],
            [ ...types[3], 0x41, 0x80 ],
        ]) {
            const el = new asn1.BERElement();
            const bytes = Uint8Array.of(tag | 0x20, 6, 0x04, 1, valid, 0x04, 1, invalid);
            assert.equal(el.fromBytes(bytes), bytes.length);
            assert.throws(() => el[name], asn1.ASN1CharactersError);
        }
        const valid = Buffer.from("2c80040241f004039f98800000", "hex");
        const el = new asn1.BERElement();
        assert.equal(el.fromBytes(valid), valid.length);
        assert.equal(el.utf8String, "A\u{1F600}");
        const invalid = Buffer.from("2c800401c30401280000", "hex");
        assert.equal(el.fromBytes(invalid), invalid.length);
        assert.throws(() => el.utf8String, asn1.ASN1CharactersError);
    });

    it("validates CER fragments after reassembly, including split UTF-8", () => {
        for (const [ name, tag, valid, invalid ] of [
            [ "numericString", 0x12, 0x31, 0x41 ],
            [ "printableString", 0x13, 0x41, 0x2A ],
            [ "visibleString", 0x1A, 0x41, 0x1F ],
            [ "ia5String", 0x16, 0x41, 0x80 ],
            [ "utf8String", 0x0C, 0x41, 0xFF ],
        ]) {
            const wire = Buffer.concat([
                Buffer.from([ tag | 0x20, 0x80, 0x04, 0x82, 0x03, 0xE8 ]),
                Buffer.alloc(1000, valid),
                Buffer.from([ 0x04, 1, invalid, 0, 0 ]),
            ]);
            const el = new asn1.CERElement();
            assert.equal(el.fromBytes(wire), wire.length);
            assert.throws(() => el[name], asn1.ASN1CharactersError, name);
        }
        const first = Buffer.alloc(1000, 0x41);
        first[999] = 0xF0;
        const wire = Buffer.concat([
            Buffer.from("2c80048203e8", "hex"), first, Buffer.from("04039f98800000", "hex"),
        ]);
        const el = new asn1.CERElement();
        assert.equal(el.fromBytes(wire), wire.length);
        assert.equal(el.utf8String, `${"A".repeat(999)}\u{1F600}`);
    });

    it("allows unchecked CER encoding but validates constructed contents on decoding", () => {
        for (const [ name, valid, invalid ] of [
            [ "numericString", "1", "A" ], [ "printableString", "A", "*" ],
            [ "visibleString", "A", "\n" ], [ "ia5String", "A", "é" ],
        ]) {
            const el = new asn1.CERElement();
            el[name] = valid.repeat(1000) + invalid;
            assert.equal(el.construction, asn1.ASN1Construction.constructed);
            assert.throws(() => el[name], asn1.ASN1CharactersError);
        }
    });
});

describe("generic text utilities", () => {
    it("retain their existing lossy conversion behavior", () => {
        assert.equal(convertBytesToText(Uint8Array.of(0xFF)), "\uFFFD");
        assert.deepEqual(Buffer.from(convertTextToBytes("\uD800")), Buffer.from("efbfbd", "hex"));
    });
});
