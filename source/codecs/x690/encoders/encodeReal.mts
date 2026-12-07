import encodeX690BinaryRealNumber from "../../../utils/encodeX690BinaryRealNumber.mjs";
import type { REAL, SingleThreadUint8Array } from "../../../macros.mjs";

export default
function encodeReal (value: REAL): SingleThreadUint8Array {
    return encodeX690BinaryRealNumber(value);
}
