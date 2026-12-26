// Colombo is UTC+5:30 all year. (It was UTC+6 for some years up to 2006.)
const OFFSET_MS = 330 * 60_000;

/** The instant of a Colombo date ("YYYY-MM-DD") and clock time ("HH:MM"), in milliseconds. */
export const colomboTime = (date: string, clock: string) => Date.parse(`${date}T${clock}+05:30`);

/** The Colombo date ("YYYY-MM-DD") at an instant. */
export const colomboDate = (instant: number) =>
  new Date(instant + OFFSET_MS).toISOString().slice(0, 10);
