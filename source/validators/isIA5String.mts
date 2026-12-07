declare const IA5_STRING_BRAND: unique symbol;

const NON_IA5: RegExp = /[^\x00-\x7F]/;

/**
 * A branded `GuaranteedTimeString`. A plain `string` is not assignable to it without
 * first passing the `isTimeString` type guard (or an explicit cast).
 */
export type GuaranteedIAString = string & {
    readonly [IA5_STRING_BRAND]: typeof IA5_STRING_BRAND;
};

/**
 * @summary Validates if a string is an `IA5String`.
 * @param s - The string to validate.
 * @returns True if the string is a `IA5String`, false otherwise.
 * @function
 */
export function isIA5String(s: string): s is GuaranteedIAString {
    return !NON_IA5.test(s);
}

export default isIA5String;
