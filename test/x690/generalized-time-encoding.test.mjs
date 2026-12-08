import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const vectors = [
    [ "2024-01-02T03:04:05.000Z", "20240102030405Z" ],
    [ "2024-01-02T03:04:05.001Z", "20240102030405.001Z" ],
    [ "2024-01-02T03:04:05.010Z", "20240102030405.01Z" ],
    [ "2024-01-02T03:04:05.052Z", "20240102030405.052Z" ],
    [ "2024-01-02T03:04:05.100Z", "20240102030405.1Z" ],
    [ "2024-01-02T03:04:05.520Z", "20240102030405.52Z" ],
    [ "2024-01-02T03:04:05.999Z", "20240102030405.999Z" ],
    [ "1969-12-31T23:59:59.999Z", "19691231235959.999Z" ],
    [ "2000-02-29T23:59:59.010Z", "20000229235959.01Z" ],
    [ "2024-01-02T05:04:05.050+02:00", "20240102030405.05Z" ],
];

for (const [ CodecElement, factory ] of [
    [ asn1.BERElement, functional.BER ],
    [ asn1.CERElement, functional.CER ],
    [ asn1.DERElement, functional.DER ],
]) {
    describe(`${CodecElement.name} GeneralizedTime encoding`, () => {
        it("emits canonical fractional seconds and preserves exact milliseconds", () => {
            for (const [ input, expected ] of vectors) {
                const value = new Date(input);
                const el = functional._encodeGeneralizedTime(value, factory);
                const contents = Buffer.from(expected, "ascii");
                assert.deepEqual(Buffer.from(el.value), contents, input);
                assert.deepEqual(el.toBytes(), Buffer.concat([ Buffer.from([ 0x18, contents.length ]), contents ]));
                const decoded = new CodecElement();
                const wire = el.toBytes();
                assert.equal(decoded.fromBytes(wire), wire.length);
                assert.equal(functional._decodeGeneralizedTime(decoded).getTime(), value.getTime(), input);
            }
        });

        it("round-trips every millisecond in a second", () => {
            const base = Date.UTC(2024, 0, 2, 3, 4, 5);
            const el = new CodecElement();
            for (let milliseconds = 0; milliseconds < 1000; milliseconds++) {
                const value = new Date(base + milliseconds);
                el.generalizedTime = value;
                const fraction = milliseconds === 0
                    ? ""
                    : `.${String(milliseconds).padStart(3, "0").replace(/0+$/, "")}`;
                assert.equal(Buffer.from(el.value).toString("ascii"), `20240102030405${fraction}Z`);
                assert.equal(el.generalizedTime.getTime(), value.getTime(), `milliseconds ${milliseconds}`);
            }
        });
    });
}
