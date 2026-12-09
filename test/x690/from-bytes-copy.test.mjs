import * as asn1 from "../../dist/index.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [ asn1.BERElement, asn1.CERElement, asn1.DERElement ];
const inputTypes = [
    [ "Buffer", (length) => Buffer.alloc(length) ],
    [ "Uint8Array", (length) => new Uint8Array(length) ],
];

function withOffset(allocate, wire) {
    const backing = allocate(wire.length + 6);
    backing.fill(0xEE);
    backing.set(wire, 3);
    return backing.subarray(3, 3 + wire.length);
}

for (const CodecElement of codecs) {
    for (const [ inputName, allocate ] of inputTypes) {
        describe(`${CodecElement.name} fromBytes with ${inputName}`, () => {
            it("copies short and long definite contents by default", () => {
                for (const length of [ 1, 127, 128, 256 ]) {
                    const header = length < 128 ? [ 0x04, length ]
                        : length < 256 ? [ 0x04, 0x81, length ]
                            : [ 0x04, 0x82, 0x01, 0x00 ];
                    const wire = Uint8Array.from([ ...header, ...new Uint8Array(length).fill(0x41), 0x05, 0 ]);
                    const input = withOffset(allocate, wire);
                    const el = new CodecElement();
                    assert.equal(el.fromBytes(input), header.length + length);
                    assert.equal(el.value.length, length);
                    assert.equal(el.value[0], 0x41);
                    assert.equal(Buffer.isBuffer(el.value), inputName === "Buffer");
                    input[header.length] = 0x42;
                    assert.equal(el.value[0], 0x41);
                    if (length > 1) {
                        el.value[1] = 0x43;
                        assert.equal(input[header.length + 1], 0x41);
                    }
                }
            });

            it("retains a shared view when zeroCopy is true", () => {
                for (const [ header, length ] of [
                    [ [ 0x04, 2 ], 2 ],
                    [ [ 0x04, 0x81, 128 ], 128 ],
                ]) {
                    const input = withOffset(allocate, Uint8Array.from([ ...header, ...new Uint8Array(length).fill(0x11) ]));
                    const el = new CodecElement();
                    assert.equal(el.fromBytes(input, true), input.length);
                    input[header.length] = 0x33;
                    assert.equal(el.value[0], 0x33);
                    el.value[1] = 0x44;
                    assert.equal(input[header.length + 1], 0x44);
                }
            });

            it("copies nested elements unless zero-copy decoding is requested", () => {
                const wire = CodecElement === asn1.CERElement
                    ? Uint8Array.of(0x30, 0x80, 0x02, 1, 1, 0, 0)
                    : Uint8Array.of(0x30, 3, 0x02, 1, 1);
                const input = withOffset(allocate, wire);
                const parent = new CodecElement();
                assert.equal(parent.fromBytes(input, true), wire.length);
                const copy = parent.sequenceElements(false)[0];
                const view = parent.sequenceElements(true)[0];
                input[4] = 2;
                assert.equal(copy.integer, 1);
                assert.equal(view.integer, 2);
            });
        });
    }
}

for (const CodecElement of [ asn1.BERElement, asn1.CERElement ]) {
    for (const [ inputName, allocate ] of inputTypes) {
        it(`${CodecElement.name} copies indefinite ${inputName} contents by default`, () => {
            const wire = Uint8Array.of(0x30, 0x80, 0x04, 2, 0x11, 0x22, 0, 0, 0x05, 0);
            const input = withOffset(allocate, wire);
            const copy = new CodecElement();
            const view = new CodecElement();
            assert.equal(copy.fromBytes(input), 8);
            assert.equal(view.fromBytes(input, true), 8);
            assert.deepEqual(Array.from(copy.value), [ 0x04, 2, 0x11, 0x22 ]);
            input[4] = 0x33;
            assert.equal(copy.value[2], 0x11);
            assert.equal(view.value[2], 0x33);
            copy.value[3] = 0x44;
            assert.equal(input[5], 0x22);
        });
    }
}
