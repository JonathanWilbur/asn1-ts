import * as asn1 from "../../dist/index.mjs";
import * as functional from "../../dist/functional.mjs";
import durationToISOString from "../../dist/utils/durationToISOString.mjs";
import { Buffer } from "node:buffer";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const codecs = [
    [ asn1.BERElement, functional.BER ],
    [ asn1.CERElement, functional.CER ],
    [ asn1.DERElement, functional.DER ],
];
const fraction = (number_of_digits, fractional_value) => ({ number_of_digits, fractional_value });
const vectors = [
    [ [], "T0S", "seconds", 0 ],
    [ [ 0 ], "0Y", "years", 0 ],
    [ [ undefined, 0 ], "0M", "months", 0 ],
    [ [ undefined, undefined, 0 ], "0W", "weeks", 0 ],
    [ [ undefined, undefined, undefined, 0 ], "0D", "days", 0 ],
    [ [ undefined, undefined, undefined, undefined, 0 ], "T0H", "hours", 0 ],
    [ [ undefined, undefined, undefined, undefined, undefined, 0 ], "T0M", "minutes", 0 ],
    [ [ undefined, undefined, undefined, undefined, undefined, undefined, 0 ], "T0S", "seconds", 0 ],
    [ [ 1, 2, undefined, 0 ], "1Y2M0D", "days", 0 ],
    [ [ 1, 0, undefined, 1 ], "1Y1D", "days", 1 ],
    [ [ 0, 0, undefined, 0, 0, 0, 0 ], "T0S", "seconds", 0 ],
    [ [ undefined, undefined, undefined, undefined, 1, 0 ], "T1H0M", "minutes", 0 ],
    [ [ undefined, undefined, undefined, undefined, 1, 0, 5 ], "T1H5S", "seconds", 5 ],
    [ [ undefined, undefined, 0, undefined, undefined, undefined, undefined, fraction(1, 5) ], "0.5W", "weeks", 0 ],
    [ [ undefined, undefined, 0, undefined, undefined, undefined, undefined, fraction(1, 0) ], "0.0W", "weeks", 0 ],
    [ [ undefined, undefined, undefined, undefined, undefined, 1, 0, fraction(1, 0) ], "T1M0.0S", "seconds", 0 ],
    [ [ undefined, undefined, undefined, undefined, undefined, 0, undefined, fraction(2, 5) ], "T0.05M", "minutes", 0 ],
];

for (const [ CodecElement, factory ] of codecs) {
    describe(`${CodecElement.name} DURATION zero components`, () => {
        it("encodes the least significant present component even when it is zero", () => {
            for (const Duration of [ asn1.DURATION_EQUIVALENT, asn1.DURATION_INTERVAL_ENCODING ]) {
                for (const [ args, contents, field, expected ] of vectors) {
                    const value = new Duration(...args);
                    const el = functional._encodeDuration(value, factory);
                    const bytes = Buffer.from(contents, "ascii");
                    assert.deepEqual(Buffer.from(el.value), bytes, contents);
                    assert.deepEqual(el.toBytes(), Buffer.concat([ Buffer.from([ 0x1F, 0x22, bytes.length ]), bytes ]));
                    assert.equal(durationToISOString(value), `P${contents}`, contents);
                    if (value instanceof asn1.DURATION_EQUIVALENT) {
                        assert.equal(value.toISOString(), `P${contents}`, contents);
                    }
                    const decoded = new CodecElement();
                    const wire = el.toBytes();
                    assert.equal(decoded.fromBytes(wire), wire.length);
                    assert.equal(functional._decodeDuration(decoded)[field], expected, contents);
                }
            }
        });

        it("rejects empty durations and a time designator without a component", () => {
            for (const contents of [ "", "T", "1YT", "0YT" ]) {
                const el = new CodecElement();
                el.value = Buffer.from(contents, "ascii");
                assert.throws(() => el.duration, asn1.ASN1Error, contents);
            }
        });
    });
}

describe("canonical DURATION zero components", () => {
    it("accepts zero when it is the least significant present component", () => {
        for (const contents of [
            "0Y", "0M", "0W", "0.0W", "0D", "T0H", "T0M", "T0S",
            "1Y0M", "1Y0D", "1YT0H", "T1H0M", "T1M0S", "T1M0.0S", "T0.5S",
        ]) {
            for (const CodecElement of [ asn1.CERElement, asn1.DERElement ]) {
                const el = new CodecElement();
                el.value = Buffer.from(contents, "ascii");
                assert.doesNotThrow(() => el.duration, contents);
            }
        }
    });

    it("rejects zero components before the least significant component", () => {
        for (const contents of [
            "0Y1M", "1Y0M1D", "0YT1H", "0YT0S", "0DT1H",
            "T0H1M", "T1H0M1S", "T0M0S",
        ]) {
            for (const CodecElement of [ asn1.CERElement, asn1.DERElement ]) {
                const el = new CodecElement();
                el.value = Buffer.from(contents, "ascii");
                assert.throws(() => el.duration, asn1.ASN1Error, contents);
            }
            const ber = new asn1.BERElement();
            ber.value = Buffer.from(contents, "ascii");
            assert.doesNotThrow(() => ber.duration, contents);
        }
    });
});
