import type { DURATION, INTEGER, OPTIONAL, SingleThreadUint8Array } from "../../../macros.mjs";

const enum DurationUnit {
    None,
    Years,
    Months,
    Days,
    Hours,
    Minutes,
    Seconds,
}

function toNumber (value: INTEGER | undefined): number | undefined {
    if (value === undefined) {
        return undefined;
    }
    return (typeof value === "bigint") ? Number(value) : value;
}

function appendUnsigned (out: number[], value: number): void {
    const n: number = Math.floor(value);
    if (n >= 10) {
        appendUnsigned(out, Math.floor(n / 10));
    }
    out.push(0x30 + (n % 10));
}

function appendFraction (
    out: number[],
    fractional_part: { number_of_digits: INTEGER; fractional_value: INTEGER },
): void {
    const digits: number = Number(fractional_part.number_of_digits);
    const frac: number = Number(fractional_part.fractional_value);
    out.push(0x2E);
    let remaining: number = digits;
    let tmp: number = Math.floor(frac);
    if (tmp === 0) {
        remaining--;
    } else {
        while (tmp > 0) {
            remaining--;
            tmp = Math.floor(tmp / 10);
        }
    }
    while (remaining > 0) {
        out.push(0x30);
        remaining--;
    }
    appendUnsigned(out, frac);
}

function appendComponent (
    out: number[],
    value: number | undefined,
    unit: number,
    fractional_part: OPTIONAL<{ number_of_digits: INTEGER; fractional_value: INTEGER }>,
    leastSignificant: boolean,
): void {
    if (fractional_part) {
        appendUnsigned(out, value ?? 0);
        appendFraction(out, fractional_part);
        out.push(unit);
        return;
    }
    if (value === undefined || (value === 0 && !leastSignificant)) {
        return;
    }
    appendUnsigned(out, value);
    out.push(unit);
}

export default
function encodeDuration (value: DURATION): SingleThreadUint8Array {
    const weeks: number | undefined = toNumber(value.weeks);
    if (weeks !== undefined) {
        const out: number[] = [];
        appendUnsigned(out, weeks);
        if (value.fractional_part) {
            appendFraction(out, value.fractional_part);
        }
        out.push(0x57);
        return Uint8Array.from(out);
    }

    const years: number | undefined = toNumber(value.years);
    const months: number | undefined = toNumber(value.months);
    const days: number | undefined = toNumber(value.days);
    const hours: number | undefined = toNumber(value.hours);
    const minutes: number | undefined = toNumber(value.minutes);
    const seconds: number | undefined = toNumber(value.seconds);
    let leastSignificant: DurationUnit = DurationUnit.None;
    if (seconds !== undefined) leastSignificant = DurationUnit.Seconds;
    else if (minutes !== undefined) leastSignificant = DurationUnit.Minutes;
    else if (hours !== undefined) leastSignificant = DurationUnit.Hours;
    else if (days !== undefined) leastSignificant = DurationUnit.Days;
    else if (months !== undefined) leastSignificant = DurationUnit.Months;
    else if (years !== undefined) leastSignificant = DurationUnit.Years;
    const frac = value.fractional_part;
    const fracOnSeconds: boolean = Boolean(frac) && (seconds !== undefined);
    const fracOnMinutes: boolean = Boolean(frac) && !fracOnSeconds && (minutes !== undefined);
    const fracOnHours: boolean = Boolean(frac) && !fracOnSeconds && !fracOnMinutes && (hours !== undefined);
    const fracOnDays: boolean = Boolean(frac) && !fracOnSeconds && !fracOnMinutes && !fracOnHours && (days !== undefined);
    const fracOnMonths: boolean = Boolean(frac)
        && !fracOnSeconds && !fracOnMinutes && !fracOnHours && !fracOnDays
        && (months !== undefined);
    const fracOnYears: boolean = Boolean(frac)
        && !fracOnSeconds && !fracOnMinutes && !fracOnHours && !fracOnDays && !fracOnMonths
        && (years !== undefined);

    const out: number[] = [];
    appendComponent(out, years, 0x59, fracOnYears ? frac : undefined, leastSignificant === DurationUnit.Years);
    appendComponent(out, months, 0x4D, fracOnMonths ? frac : undefined, leastSignificant === DurationUnit.Months);
    appendComponent(out, days, 0x44, fracOnDays ? frac : undefined, leastSignificant === DurationUnit.Days);
    if (leastSignificant >= DurationUnit.Hours) {
        out.push(0x54);
    }
    appendComponent(out, hours, 0x48, fracOnHours ? frac : undefined, leastSignificant === DurationUnit.Hours);
    appendComponent(out, minutes, 0x4D, fracOnMinutes ? frac : undefined, leastSignificant === DurationUnit.Minutes);
    appendComponent(out, seconds, 0x53, fracOnSeconds ? frac : undefined, leastSignificant === DurationUnit.Seconds);
    if (out.length === 0) {
        out.push(0x54, 0x30, 0x53); // T0S
    }
    return Uint8Array.from(out);
}
