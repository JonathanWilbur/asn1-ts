import * as asn1 from "../../dist/index.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

for (const CodecElement of [ asn1.BERElement, asn1.CERElement ]) {
    describe(`${CodecElement.name} indefinite-length termination`, () => {
        it("rejects a missing outer terminator even when an inner element ends in 00 00", () => {
            for (const bytes of [
                [ 0x30, 0x80, 0x30, 0x80, 0, 0 ],
                [ 0x30, 0x80, 0x30, 0x80, 0x30, 0x80, 0, 0, 0, 0 ],
                [ 0x30, 0x80, 0x04, 0x02, 0, 0 ],
            ]) {
                assert.throws(
                    () => new CodecElement().fromBytes(new Uint8Array(bytes)),
                    asn1.ASN1TruncationError,
                );
            }
        });

        it("rejects a definite constructed child followed by a missing outer terminator", () => {
            const bytes = Uint8Array.of(0x30, 0x80, 0x30, 0x02, 0, 0);
            const expected = CodecElement === asn1.CERElement
                ? asn1.ASN1ConstructionError
                : asn1.ASN1TruncationError;
            assert.throws(() => new CodecElement().fromBytes(bytes), expected);
        });

        it("rejects missing or partial end-of-contents octets", () => {
            for (const bytes of [
                [ 0x30, 0x80 ],
                [ 0x30, 0x80, 0 ],
                [ 0x30, 0x80, 0x02, 0x01, 1 ],
                [ 0x30, 0x80, 0x02, 0x01, 1, 0 ],
            ]) {
                assert.throws(
                    () => new CodecElement().fromBytes(new Uint8Array(bytes)),
                    asn1.ASN1TruncationError,
                );
            }
        });

        it("consumes one exact terminator per nesting level", () => {
            const bytes = Uint8Array.of(
                0x30, 0x80,
                0x30, 0x80, 0x02, 0x01, 1, 0, 0,
                0, 0,
                0x05, 0,
            );
            const outer = new CodecElement();
            assert.equal(outer.fromBytes(bytes), bytes.length - 2);
            assert.deepEqual(Array.from(outer.value), [ 0x30, 0x80, 0x02, 0x01, 1, 0, 0 ]);
            assert.equal(outer.sequence[0].sequence[0].integer, 1);
            const trailing = new CodecElement();
            assert.equal(trailing.fromBytes(bytes.subarray(bytes.length - 2)), 2);
            assert.equal(trailing.tagNumber, asn1.ASN1UniversalType.nill);
        });

        it("accepts an empty indefinite value", () => {
            const el = new CodecElement();
            assert.equal(el.fromBytes(Uint8Array.of(0x30, 0x80, 0, 0)), 4);
            assert.equal(el.value.length, 0);
            assert.equal(el.sequence.length, 0);
        });

        it("does not treat zeroes inside a child or non-universal tag 0 as a terminator", () => {
            const bytes = Uint8Array.of(
                0x30, 0x80,
                0x04, 0x02, 0, 0,
                0x80, 0x00,
                0x05, 0x00,
                0, 0,
            );
            const outer = new CodecElement();
            assert.equal(outer.fromBytes(bytes), bytes.length);
            assert.deepEqual(Array.from(outer.value), [ 4, 2, 0, 0, 0x80, 0, 5, 0 ]);
            assert.equal(outer.sequence.length, 3);
            assert.deepEqual(Array.from(outer.sequence[0].octetString), [ 0, 0 ]);
            assert.equal(outer.sequence[1].tagClass, asn1.ASN1TagClass.context);
            assert.equal(outer.sequence[1].tagNumber, 0);
        });

        it("rejects malformed universal tag-zero encodings instead of using them as terminators", () => {
            for (const bytes of [
                [ 0x30, 0x80, 0, 0x81, 0, 0, 0 ],
                [ 0x30, 0x80, 0, 1, 0, 0, 0 ],
                [ 0x30, 0x80, 0x20, 0, 0, 0 ],
                [ 0x30, 0x80, 0x20, 0x80, 0, 0, 0, 0 ],
            ]) {
                assert.throws(() => new CodecElement().fromBytes(new Uint8Array(bytes)), asn1.ASN1Error);
            }
        });

        it("preserves zero-copy and copied contents at the correct boundary", () => {
            const bytes = Uint8Array.of(0x30, 0x80, 0x04, 0x02, 0x11, 0x22, 0, 0, 5, 0);
            const view = new CodecElement();
            const copy = new CodecElement();
            assert.equal(view.fromBytes(bytes, true), 8);
            assert.equal(copy.fromBytes(bytes), 8);
            assert.deepEqual(Array.from(view.value), [ 4, 2, 0x11, 0x22 ]);
            assert.deepEqual(Array.from(copy.value), [ 4, 2, 0x11, 0x22 ]);
            bytes[4] = 0x33;
            assert.equal(view.value[2], 0x33);
            assert.equal(copy.value[2], 0x11);
        });

        it("counts indefinite elements, not their terminators, against the recursion limit", () => {
            function nested(depth) {
                return new Uint8Array([
                    ...Array(depth).fill([ 0x30, 0x80 ]).flat(),
                    ...Array(depth).fill([ 0, 0 ]).flat(),
                ]);
            }
            const valid = nested(CodecElement.nestingRecursionLimit);
            assert.equal(new CodecElement().fromBytes(valid), valid.length);
            const tooDeep = nested(CodecElement.nestingRecursionLimit + 1);
            assert.throws(() => new CodecElement().fromBytes(tooDeep), asn1.ASN1RecursionError);
        });
    });
}
