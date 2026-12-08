import * as asn1 from "../../dist/index.mjs";
import { _decodeGeneralizedTime } from "../../dist/functional.mjs";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

function decode(CodecElement, text) {
    const el = new CodecElement();
    el.value = Buffer.from(text, "ascii");
    return _decodeGeneralizedTime(el);
}

describe("GeneralizedTime early years", () => {
    for (const CodecElement of [ asn1.BERElement, asn1.CERElement, asn1.DERElement ]) {
        it(`${CodecElement.name} preserves the full UTC year, including leap days`, () => {
            for (const [ text, expected ] of [
                [ "00990102030405Z", "0099-01-02T03:04:05.000Z" ],
                [ "00990102030405.123Z", "0099-01-02T03:04:05.123Z" ],
                [ "00000229010203.456Z", "0000-02-29T01:02:03.456Z" ],
                [ "00040229010203Z", "0004-02-29T01:02:03.000Z" ],
                [ "01000102030405Z", "0100-01-02T03:04:05.000Z" ],
            ]) {
                assert.equal(decode(CodecElement, text).toISOString(), expected, text);
            }
        });
    }

    it("applies BER offsets after restoring the full year", () => {
        for (const [ text, expected ] of [
            [ "00990102030405+0100", "0099-01-02T02:04:05.000Z" ],
            [ "00990101003000+0100", "0098-12-31T23:30:00.000Z" ],
            [ "00991231233000-0100", "0100-01-01T00:30:00.000Z" ],
            [ "00000229010203.456-0030", "0000-02-29T01:32:03.456Z" ],
        ]) {
            assert.equal(decode(asn1.BERElement, text).toISOString(), expected, text);
        }
    });

    it("uses the actual early year for BER local times", () => {
        const moduleURL = new URL("../../dist/index.mjs", import.meta.url).href;
        const program = `
            import { strict as assert } from "node:assert";
            import { BERElement } from ${JSON.stringify(moduleURL)};
            for (const [text, iso] of [
                ["0099010203", "0099-01-02T03:00:00.000"],
                ["009901020304", "0099-01-02T03:04:00.000"],
                ["00990102030405.123", "0099-01-02T03:04:05.123"],
                ["0000022912.5", "0000-02-29T12:30:00.000"],
            ]) {
                const el = new BERElement();
                el.value = Buffer.from(text, "ascii");
                assert.equal(el.generalizedTime.getTime(), new Date(iso).getTime(), text);
            }
            for (const [text, beforeRounding] of [
                ["00991231235959.9995", "0099-12-31T23:59:59.999"],
                ["20240310015959.9995", "2024-03-10T01:59:59.999"],
                ["20241103015959.9995", "2024-11-03T01:59:59.999"],
            ]) {
                const el = new BERElement();
                el.value = Buffer.from(text, "ascii");
                assert.equal(el.generalizedTime.getTime(), new Date(beforeRounding).getTime() + 1, text);
            }
        `;
        // Commentary from Jonathan M. Wilbur regarding this AI-generated test: "goddamn, dawg"
        const result = spawnSync(process.execPath, [ "--input-type=module", "-e", program ], {
            env: { ...process.env, TZ: "America/New_York" },
            encoding: "utf8",
        });
        assert.equal(result.status, 0, result.stderr);
    });
});

describe("BER GeneralizedTime fractional precision", () => {
    it("converts fractions of hours, minutes, and seconds to milliseconds", () => {
        for (const [ text, expected ] of [
            [ "202401020304.001Z", "2024-01-02T03:04:00.060Z" ],
            [ "202401020304,001Z", "2024-01-02T03:04:00.060Z" ],
            [ "202401020304.00105Z", "2024-01-02T03:04:00.063Z" ],
            [ "2024010203.00007Z", "2024-01-02T03:00:00.252Z" ],
            [ "2024010203.3334Z", "2024-01-02T03:20:00.240Z" ],
            [ "202401020304.3334Z", "2024-01-02T03:04:20.004Z" ],
            [ "20240102030405.0009Z", "2024-01-02T03:04:05.001Z" ],
            [ "2024010203.99999999999999999999Z", "2024-01-02T04:00:00.000Z" ],
            [ "202401020304.999999999999999Z", "2024-01-02T03:05:00.000Z" ],
            [ "20240102030405.999999999999999Z", "2024-01-02T03:04:06.000Z" ],
            [ "009901020304.001+0130", "0099-01-02T01:34:00.060Z" ],
        ]) {
            assert.equal(decode(asn1.BERElement, text).toISOString(), expected, text);
        }
    });

    it("rounds fractional hours, minutes, and seconds to the nearest millisecond", () => {
        for (const [ text, expected ] of [
            [ "2024010203.000000125Z", "2024-01-02T03:00:00.000Z" ],
            [ "2024010203.00000125Z", "2024-01-02T03:00:00.005Z" ],
            [ "202401020304.000024Z", "2024-01-02T03:04:00.001Z" ],
            [ "202401020304.000025Z", "2024-01-02T03:04:00.002Z" ],
            [ "20240102030405.000499999999999Z", "2024-01-02T03:04:05.000Z" ],
            [ "20240102030405,0005Z", "2024-01-02T03:04:05.001Z" ],
            [ "2024123123.9999999999Z", "2025-01-01T00:00:00.000Z" ],
            [ "202402292359.99999999Z", "2024-03-01T00:00:00.000Z" ],
            [ "00991231235959.9995-0100", "0100-01-01T01:00:00.000Z" ],
        ]) {
            assert.equal(decode(asn1.BERElement, text).toISOString(), expected, text);
        }
    });

    it("matches exact integer arithmetic for deterministic fractions", () => {
        let state = 0x6900023;
        function next() {
            state ^= state << 13;
            state ^= state >>> 17;
            state ^= state << 5;
            return state >>> 0;
        }
        for (const [ prefix, unit ] of [
            [ "2024010203", 3600000 ],
            [ "202401020304", 60000 ],
            [ "20240102030405", 1000 ],
        ]) {
            const base = Date.UTC(2024, 0, 2, 3, prefix.length >= 12 ? 4 : 0, prefix.length >= 14 ? 5 : 0);
            for (let i = 0; i < 1000; i++) {
                let digits = "";
                const length = (next() % 15) + 1;
                for (let j = 0; j < length; j++) digits += String(next() % 10);
                const denominator = 10n ** BigInt(length);
                const expected = base + Number((BigInt(digits) * BigInt(unit) + denominator / 2n) / denominator);
                assert.equal(decode(asn1.BERElement, `${prefix}.${digits}Z`).getTime(), expected, digits);
            }
        }
    });
});

describe("canonical GeneralizedTime fractional precision", () => {
    it("rounds long fractions to the nearest millisecond, with ties forward", () => {
        const cases = [
            [ "20240102030405.00049999999999999999999999999Z", "2024-01-02T03:04:05.000Z" ],
            [ "20240102030405.0005Z", "2024-01-02T03:04:05.001Z" ],
            [ "20240102030405.00050000000000000000000000001Z", "2024-01-02T03:04:05.001Z" ],
            [ "20240102030405.9994Z", "2024-01-02T03:04:05.999Z" ],
            [ "20240102030405.9995Z", "2024-01-02T03:04:06.000Z" ],
            [ "20240102030405.99999999999999999999999999999999999999Z", "2024-01-02T03:04:06.000Z" ],
        ];
        for (const CodecElement of [ asn1.CERElement, asn1.DERElement ]) {
            for (const [ text, expected ] of cases) {
                assert.equal(decode(CodecElement, text).toISOString(), expected, text);
            }
        }
    });

    it("carries rounding across days, leap days, years, and the Unix epoch", () => {
        for (const CodecElement of [ asn1.BERElement, asn1.CERElement, asn1.DERElement ]) {
            for (const [ text, expected ] of [
                [ "20231231235959.9995Z", "2024-01-01T00:00:00.000Z" ],
                [ "20240228235959.9995Z", "2024-02-29T00:00:00.000Z" ],
                [ "00000229235959.9995Z", "0000-03-01T00:00:00.000Z" ],
                [ "00991231235959.9995Z", "0100-01-01T00:00:00.000Z" ],
                [ "19691231235959.9995Z", "1970-01-01T00:00:00.000Z" ],
            ]) {
                assert.equal(decode(CodecElement, text).toISOString(), expected, text);
            }
        }
    });
});
