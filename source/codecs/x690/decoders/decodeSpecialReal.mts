import * as errors from "../../../errors.mjs";
import { ASN1SpecialRealValue } from "../../../values.mjs";
import type { REAL } from "../../../macros.mjs";

export default
function decodeSpecialReal (value: Uint8Array): REAL {
    if (value.length !== 1) {
        throw new errors.ASN1Error("Special REAL values must have exactly one contents octet.");
    }
    switch (value[0]) {
    case ASN1SpecialRealValue.notANumber: return NaN;
    case ASN1SpecialRealValue.minusZero: return -0.0;
    case ASN1SpecialRealValue.plusInfinity: return Infinity;
    case ASN1SpecialRealValue.minusInfinity: return -Infinity;
    default: throw new errors.ASN1UndefinedError("Unrecognized special REAL value!");
    }
}
