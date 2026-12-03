import * as asn1 from "../../dist/index.mjs";
import { BER, CER, DER, _encodeOctetString, _encodeSetOf } from "../../dist/functional.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

function element(CodecElement, tag, contents) {
    return new CodecElement(
        asn1.ASN1TagClass.universal,
        asn1.ASN1Construction.primitive,
        tag,
        new Uint8Array(contents),
    );
}

for (const [ CodecElement, factory ] of [
    [ asn1.DERElement, DER ],
    [ asn1.CERElement, CER ],
]) {
    describe(`${CodecElement.name} SET OF`, () => {
        it("sorts complete encodings without mutating the input array", () => {
            // Content-only sorting would put the two-octet value before the
            // one-octet value; the length octet must be compared first.
            const long = element(CodecElement, 4, [ 0, 0 ]);
            const short = element(CodecElement, 4, [ 0xFF ]);
            const boolean = element(CodecElement, 1, [ 0xFF ]);
            const input = [ long, short, boolean, short ];
            const el = new CodecElement();
            el.tagNumber = asn1.ASN1UniversalType.set;
            el.setOf = input;
            assert.deepEqual(input, [ long, short, boolean, short ]);
            assert.deepEqual(el.setOf, [ boolean, short, short, long ]);
        });

        it("orders constructed components by their encoded identifiers", () => {
            const nested = CodecElement.fromSequence([ element(CodecElement, 2, [ 1 ]) ]);
            const primitive = element(CodecElement, 4, [ 0xFF ]);
            const el = CodecElement.fromSetOf([ nested, primitive ]);
            const nestedBytes = CodecElement === asn1.DERElement
                ? [ 0x30, 3, 2, 1, 1 ]
                : [ 0x30, 0x80, 2, 1, 1, 0, 0 ];
            const contents = [ 4, 1, 0xFF, ...nestedBytes ];
            const expected = CodecElement === asn1.DERElement
                ? [ 0x31, contents.length, ...contents ]
                : [ 0x31, 0x80, ...contents, 0, 0 ];
            assert.deepEqual(Array.from(el.toBytes()), expected);
        });

        it("sorts values encoded through the functional API", () => {
            const encode = _encodeSetOf(() => _encodeOctetString, factory);
            const el = encode([ new Uint8Array([ 0, 0 ]), new Uint8Array([ 0xFF ]) ]);
            const contents = [ 4, 1, 0xFF, 4, 2, 0, 0 ];
            const expected = CodecElement === asn1.DERElement
                ? [ 0x31, contents.length, ...contents ]
                : [ 0x31, 0x80, ...contents, 0, 0 ];
            assert.deepEqual(Array.from(el.toBytes()), expected);
        });
    });
}

describe("BER SET OF", () => {
    it("preserves the supplied order", () => {
        const encode = _encodeSetOf(() => _encodeOctetString, BER);
        const el = encode([ new Uint8Array([ 0, 0 ]), new Uint8Array([ 0xFF ]) ]);
        assert.deepEqual(Array.from(el.toBytes()), [ 0x31, 7, 4, 2, 0, 0, 4, 1, 0xFF ]);
    });
});
