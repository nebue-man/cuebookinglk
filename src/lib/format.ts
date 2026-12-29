import { colomboTime } from "./colombo";

const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Colombo",
  hour: "numeric",
  minute: "2-digit",
});

/** "2:30 pm", in Colombo time. */
export const formatTime = (instant: Date) =>
  time.format(instant).replace(/\s/g, " ").toLowerCase();

/** "14:30" to "2:30 pm". Any date after 2006 works; before that Colombo's offset differed. */
export const formatClock = (clock: string) =>
  formatTime(new Date(colomboTime("2026-01-01", clock)));

const datePart = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
  return (date: string) => format.format(new Date(date));
};
export const formatWeekday = datePart({ weekday: "short" });
export const formatLongWeekday = datePart({ weekday: "long" });
export const formatDay = datePart({ day: "numeric", month: "short" });
export const formatFullDate = datePart({ weekday: "long", day: "numeric", month: "long" });

export const formatRupees = (amount: number) => `Rs ${amount.toLocaleString("en-US")}`;

/** What a run of Slots costs, to the nearest rupee. */
export const formatPrice = (pricePerHourLkr: number, slots: number) =>
  formatRupees(Math.round((pricePerHourLkr * slots) / 2));

/** Two 30-minute Slots is "1 hour". */
export function formatSlotCount(slots: number) {
  if (slots === 1) return "30 minutes";
  return slots === 2 ? "1 hour" : `${slots / 2} hours`;
}

/** "about 4 km", to go before "away" or "from Balangoda". */
export const formatDistance = (km: number) =>
  km < 1 ? "less than 1 km" : `about ${Math.round(km)} km`;
