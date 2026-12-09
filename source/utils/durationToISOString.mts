import type { DURATION, INTEGER, OPTIONAL } from "../macros.mjs";

const enum DurationUnit {
    None,
    Years,
    Months,
    Days,
    Hours,
    Minutes,
    Seconds,
}

/**
 * @summary Convert a `DURATION` value to an ISO 8601 duration string
 * @description
 * Produces strings such as `P2020Y3M7DT15H58M23S`, `P4W`, and `PT1H`.
 * Absent components and non-final zero components are omitted. The least
 * significant present component is retained, even when zero. A fractional
 * part is attached to that component, padded to `number_of_digits`. An empty
 * duration is represented as `PT0S`.
 * @param {DURATION} value - The duration to stringify.
 * @returns {string} An ISO 8601 duration string.
 * @function
 */
export default
function durationToISOString (value: DURATION): string {
    const frac = value.fractional_part;
    const fractionString = frac
        ? `.${frac.fractional_value.toString().padStart(Number(frac.number_of_digits), "0")}`
        : "";
    const component = (
        componentValue: OPTIONAL<INTEGER>,
        unit: string,
        withFraction: boolean,
        leastSignificant: boolean,
    ): string => {
        if (componentValue === undefined) {
            return "";
        }
        if (withFraction) {
            return `${componentValue}${fractionString}${unit}`;
        }
        if (!componentValue && !leastSignificant) {
            return "";
        }
        return `${componentValue}${unit}`;
    };

    if (value.weeks !== undefined) {
        return `P${component(value.weeks, "W", Boolean(frac), true)}`;
    }

    const secondsPresent = value.seconds !== undefined;
    const minutesPresent = value.minutes !== undefined;
    const hoursPresent = value.hours !== undefined;
    const daysPresent = value.days !== undefined;
    const monthsPresent = value.months !== undefined;
    const yearsPresent = value.years !== undefined;
    let leastSignificant: DurationUnit = DurationUnit.None;
    if (secondsPresent) leastSignificant = DurationUnit.Seconds;
    else if (minutesPresent) leastSignificant = DurationUnit.Minutes;
    else if (hoursPresent) leastSignificant = DurationUnit.Hours;
    else if (daysPresent) leastSignificant = DurationUnit.Days;
    else if (monthsPresent) leastSignificant = DurationUnit.Months;
    else if (yearsPresent) leastSignificant = DurationUnit.Years;
    const fracOnSeconds = Boolean(frac) && secondsPresent;
    const fracOnMinutes = Boolean(frac) && !fracOnSeconds && minutesPresent;
    const fracOnHours = Boolean(frac) && !fracOnSeconds && !fracOnMinutes && hoursPresent;
    const fracOnDays = Boolean(frac) && !fracOnSeconds && !fracOnMinutes && !fracOnHours && daysPresent;
    const fracOnMonths = Boolean(frac)
        && !fracOnSeconds && !fracOnMinutes && !fracOnHours && !fracOnDays
        && monthsPresent;
    const fracOnYears = Boolean(frac)
        && !fracOnSeconds && !fracOnMinutes && !fracOnHours && !fracOnDays && !fracOnMonths
        && yearsPresent;

    const date = component(value.years, "Y", fracOnYears, leastSignificant === DurationUnit.Years)
        + component(value.months, "M", fracOnMonths, leastSignificant === DurationUnit.Months)
        + component(value.days, "D", fracOnDays, leastSignificant === DurationUnit.Days);
    const time = component(value.hours, "H", fracOnHours, leastSignificant === DurationUnit.Hours)
        + component(value.minutes, "M", fracOnMinutes, leastSignificant === DurationUnit.Minutes)
        + component(value.seconds, "S", fracOnSeconds, leastSignificant === DurationUnit.Seconds);
    if (!date && !time) {
        return "PT0S";
    }
    return time ? `P${date}T${time}` : `P${date}`;
}
