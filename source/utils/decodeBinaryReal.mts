/**
 * Convert an X.690 unsigned mantissa and binary exponent to a JavaScript
 * number, rounding once to the nearest binary64 value (ties to even).
 */
export default
function decodeBinaryReal (
    mantissaOctets: Uint8Array,
    exponent: number,
    base: number,
    scale: number,
    sign: number,
): number {
    const baseExponentFactor = base === 2
        ? 1
        : base === 8
            ? 3
            : 4 // base must be 16. 2^4 == 16.
            ;
    const binaryExponent: number = (exponent * baseExponentFactor) + scale;
    const length: number = mantissaOctets.length;

    // Up to 53 significant bits can be accumulated exactly as a number.
    if (
        // Less than or equal to 53 sig bits
        (length <= 6 || (length === 7 && mantissaOctets[0] <= 0x1F))
        // ...and the exponent does not underflow Number.MIN_VALUE
        && binaryExponent >= -1074
    ) {
        let mantissa: number = 0;
        for (let i = 0; i < length; i++) {
            mantissa = (mantissa * 256) + mantissaOctets[i];
        }
        return mantissa === 0
            ? (sign * 0)
            : (sign * mantissa * (2 ** binaryExponent))
            ;
    }

    let firstNonzeroOctetIndex: number = 0;
    while (firstNonzeroOctetIndex < length && mantissaOctets[firstNonzeroOctetIndex] === 0) {
        firstNonzeroOctetIndex++;
    }
    if (firstNonzeroOctetIndex === length) {
        return sign * 0; // I think AI chose to do sign * 0 so we could get -0.0.
    }
    const bitLength: number =
        // Bits from whole bytes
        ((length - firstNonzeroOctetIndex - 1) * 8)
        // Bits from partial byte
        + 32 - Math.clz32(mantissaOctets[firstNonzeroOctetIndex]);
    // Discard enough bits to fit binary64's 53-bit precision and to round
    // subnormal results in units of 2^-1074. Doing this before conversion
    // avoids both overflow in a large mantissa and premature underflow.
    const droppedBits: number = Math.max(0, bitLength - 53, -1074 - binaryExponent);
    if (droppedBits > bitLength) {
        return sign * 0;
    }

    const wholeDroppedOctets: number = Math.floor(droppedBits / 8);
    const partialDroppedBits: number = droppedBits % 8;
    const postTruncationEnd: number = length - wholeDroppedOctets;
    let mantissa: number = 0;
    for (let i = firstNonzeroOctetIndex; i < postTruncationEnd; i++) {
        if (partialDroppedBits !== 0 && i === postTruncationEnd - 1) {
            mantissa = (mantissa * (2 ** (8 - partialDroppedBits))) + (mantissaOctets[i] >>> partialDroppedBits);
        } else {
            mantissa = (mantissa * 256) + mantissaOctets[i];
        }
    }

    if (droppedBits > 0) {
        // The guard bit is the first discarded bit; sticky records whether
        // any later discarded bit is set. Together they implement ties-to-even.
        const guardPosition: number = droppedBits - 1;
        const guardIndex: number = length - 1 - Math.floor(guardPosition / 8);
        const guardMask: number = 1 << (guardPosition % 8);
        const firstDiscardedBitIsSet = Boolean(mantissaOctets[guardIndex] & guardMask);
        if (firstDiscardedBitIsSet) {
            let sticky: boolean = Boolean(mantissaOctets[guardIndex] & (guardMask - 1));
            for (let i = guardIndex + 1; !sticky && i < length; i++) {
                sticky = mantissaOctets[i] !== 0;
            }
            // "Ties-to-even" means that, if a fractional number is exactly at the
            // halfway point (e.g. 2.5, 3.5, 4.5, etc.), we round to the nearest
            // even number to avoid consistently biasing halfway values upward.
            if (sticky || (mantissa % 2) !== 0) {
                mantissa++;
            }
        }
    }
    if (mantissa === 0) {
        return sign * 0;
    }
    return sign * mantissa * (2 ** (binaryExponent + droppedBits));
}
