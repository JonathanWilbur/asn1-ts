import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, functional.BER ],
    [ asn1.CERElement, functional.CER ],
    [ asn1.DERElement, functional.DER ],
]) {
    describe(`${CodecElement.name} byte-oriented INTEGER`, () => {
        it("preserves primitive INTEGER contents across the CER fragmentation boundary", () => {
            for (const length of [ 999, 1000, 1001, 2048 ]) {
                const value = new Uint8Array(length);
                value[0] = 1;
                const el = functional._encodeBigInt(value, factory);
                assert.equal(el.tagClass, asn1.ASN1TagClass.universal);
                assert.equal(el.tagNumber, asn1.ASN1UniversalType.integer);
                assert.equal(el.construction, asn1.ASN1Construction.primitive);
                assert.deepEqual(el.value, value);
                const wire = el.toBytes();
                if (length === 1001) {
                    assert.deepEqual(Buffer.from(wire.subarray(0, 4)), Buffer.from("028203e9", "hex"));
                }
                const decoded = new CodecElement();
                assert.equal(decoded.fromBytes(wire), wire.length);
                assert.deepEqual(functional._decodeBigInt(decoded), value);
                assert.equal(decoded.integer, 1n << BigInt((length - 1) * 8));
            }
        });

        it("accepts required positive and negative sign octets", () => {
            for (const [ value, expected ] of [
                [ [ 0x00 ], 0 ],
                [ [ 0x7F ], 127 ],
                [ [ 0x00, 0x80 ], 128 ],
                [ [ 0x80 ], -128 ],
                [ [ 0xFF, 0x7F ], -129 ],
            ]) {
                const el = functional._encodeBigInt(Uint8Array.from(value), factory);
                assert.deepEqual(Array.from(functional._decodeBigInt(el)), value);
                assert.equal(el.integer, expected);
            }
        });

        it("preserves a large negative INTEGER", () => {
            const value = new Uint8Array(1001);
            value[0] = 0xFF;
            value[1] = 0x7F;
            const el = functional._encodeBigInt(value, factory);
            const wire = el.toBytes();
            assert.deepEqual(Buffer.from(wire.subarray(0, 4)), Buffer.from("028203e9", "hex"));
            const decoded = new CodecElement();
            assert.equal(decoded.fromBytes(wire), wire.length);
            assert.deepEqual(functional._decodeBigInt(decoded), value);
            assert.equal(decoded.integer, -129n << 7992n);
        });

        it("rejects empty and redundantly padded contents on both paths", () => {
            for (const [ value, ErrorType ] of [
                [ [], asn1.ASN1SizeError ],
                [ [ 0x00, 0x00 ], asn1.ASN1PaddingError ],
                [ [ 0x00, 0x01 ], asn1.ASN1PaddingError ],
                [ [ 0x00, 0x7F ], asn1.ASN1PaddingError ],
                [ [ 0xFF, 0x80 ], asn1.ASN1PaddingError ],
                [ [ 0xFF, 0xFF ], asn1.ASN1PaddingError ],
            ]) {
                const bytes = Uint8Array.from(value);
                assert.throws(() => functional._encodeBigInt(bytes, factory), ErrorType);
                const el = new CodecElement();
                el.tagNumber = asn1.ASN1UniversalType.integer;
                el.value = bytes;
                assert.throws(() => functional._decodeBigInt(el), ErrorType);
                assert.throws(() => el.integer, ErrorType);
            }
        });

        it("rejects constructed INTEGERs but accepts implicit tags", () => {
            const el = new CodecElement();
            el.tagClass = asn1.ASN1TagClass.context;
            el.tagNumber = 7;
            el.value = Uint8Array.of(1);
            assert.deepEqual(functional._decodeBigInt(el), Uint8Array.of(1));
            el.construction = asn1.ASN1Construction.constructed;
            el.value = Uint8Array.of(0x04, 0x01, 0x01);
            assert.throws(() => functional._decodeBigInt(el), asn1.ASN1ConstructionError);
        });
    });
}
