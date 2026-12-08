import type { GeneralizedTime, SingleThreadUint8Array } from "../../../macros.mjs";
import { writeDec2, writeDec4 } from "../../../utils/asciiDecimal.mjs";

export default
function encodeGeneralizedTime (value: GeneralizedTime): SingleThreadUint8Array {
    const milliseconds: number = value.getUTCMilliseconds();
    const fractionLength: number = !milliseconds
        ? 0
        : (milliseconds % 10 !== 0)
            ? 3
            : (milliseconds % 100 !== 0)
                ? 2
                : 1;
    const bytes: SingleThreadUint8Array = new Uint8Array(15 + (fractionLength ? fractionLength + 1 : 0));
    writeDec4(bytes, 0, value.getUTCFullYear());
    writeDec2(bytes, 4, value.getUTCMonth() + 1);
    writeDec2(bytes, 6, value.getUTCDate());
    writeDec2(bytes, 8, value.getUTCHours());
    writeDec2(bytes, 10, value.getUTCMinutes());
    writeDec2(bytes, 12, value.getUTCSeconds());
    if (fractionLength) {
        bytes[14] = 0x2E; // .
        bytes[15] = 0x30 + Math.floor(milliseconds / 100);
        if (fractionLength > 1) bytes[16] = 0x30 + (Math.floor(milliseconds / 10) % 10);
        if (fractionLength > 2) bytes[17] = 0x30 + (milliseconds % 10);
    }
    bytes[bytes.length - 1] = 0x5A; // Z
    return bytes;
}
