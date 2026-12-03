import { ObjectIdentifier } from "../dist/index.mjs";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";

const parsers = [
    [ "fromString", (text) => ObjectIdentifier.fromString(text) ],
    [ "fromStringWithBigArcs", (text) => ObjectIdentifier.fromStringWithBigArcs(text) ],
];

for (const [ name, parse ] of parsers) {
    describe(`ObjectIdentifier.${name}`, () => {
        it("rejects non-decimal characters anywhere in an arc", () => {
            for (const text of [
                "2.5.4.3garbage", "2.5.4.3garbage.1",
                "2foo.5.4.3", "2.5foo.4.3", "2.5.4foo.3",
                "2.5.0x10", "2.5.1e3", "2.5.1-2",
                "-1.2", "+1.2", "1.+2", "1.2.-0", "1.2.+3",
                " 2.5.4.3", "2.5.4.3 ", "2.5. 4.3",
                "2.5.4.3\n", "2.5.4.3\r", "2.5.4.3\u0000",
                "2.5.４.3", "2.5.٤.3",
            ]) {
                assert.throws(() => parse(text), SyntaxError, text);
            }
        });

        it("rejects empty arcs and too few arcs", () => {
            for (const text of [ "", ".", ".2.5", "2.5.", "2..5", "2.5..3" ]) {
                assert.throws(() => parse(text), SyntaxError, text);
            }
            assert.throws(() => parse("2"), /less than two nodes/);
        });

        it("still validates the first two arcs", () => {
            for (const text of [ "3.1", "0.40", "1.40", "9.5.4.3" ]) {
                assert.throws(() => parse(text), text);
            }
            for (const text of [ "0.0", "0.39", "1.39", "2.40", "2.999" ]) {
                assert.equal(parse(text).toString(), text);
            }
        });

        it("rejects leading zeroes in any arc while accepting zero", () => {
            for (const text of [
                "00.5.4.3", "02.5.4.3", "2.05.4.3", "2.5.04.3",
                "2.5.4.03", "2.5.4.00", "2.5.000", "2.5.012345678901234567890",
            ]) {
                assert.throws(() => parse(text), SyntaxError, text);
            }
            assert.deepEqual(parse("0.0.0").nodes, [ 0, 0, 0 ]);
            assert.deepEqual(parse("2.0.0.10").nodes, [ 2, 0, 0, 10 ]);
            assert.equal(parse("2.5.4.3").toString(), "2.5.4.3");
        });
    });
}
