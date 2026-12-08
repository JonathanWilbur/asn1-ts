/**
 * Construct a UTC date without the Date.UTC year 0–99 to 1900–1999 remapping.
 * Reapplying month and day also preserves leap days such as 0000-02-29.
 */
export function generalizedTimeUTCDate (
    year: number,
    month: number,
    day: number,
    hours: number,
    minutes: number,
    seconds: number,
    milliseconds: number = 0,
): Date {
    const result = new Date(Date.UTC(year, month, day, hours, minutes, seconds, milliseconds));
    if (year < 100) {
        result.setUTCFullYear(year, month, day);
    }
    return result;
}

/** Construct a local date without the Date constructor's year 0–99 remapping. */
export function generalizedTimeLocalDate (
    year: number,
    month: number,
    day: number,
    hours: number,
    minutes: number,
    seconds: number,
    milliseconds: number = 0,
): Date {
    const result = new Date(year, month, day, hours, minutes, seconds, milliseconds);
    if (year < 100) {
        result.setFullYear(year, month, day);
        // Reapply the requested local time if the intermediate year had a DST transition.
        result.setHours(hours, minutes, seconds, milliseconds);
    }
    return result;
}
