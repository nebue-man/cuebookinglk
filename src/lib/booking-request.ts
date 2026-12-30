import { getAvailability, SLOT_MS, type Claim } from "./availability";
import { colomboDate } from "./colombo";
import {
  formatFullDate,
  formatLongWeekday,
  formatPrice,
  formatSlotCount,
  formatTime,
} from "./format";
import type { Table, Venue } from "./venue";

/** What a Player typed and tapped. Not checked yet, and it holds no Slots. */
export type BookingRequestInput = {
  /** The opening day the Slots are listed under, as Colombo "YYYY-MM-DD". */
  date: string;
  tableId: string;
  startsAt: Date;
  endsAt: Date;
  playerName: string;
  playerWhatsapp: string;
};

export type RequestErrors = {
  time?: string;
  playerName?: string;
  playerWhatsapp?: string;
  /** The Player has too many requests waiting. */
  limit?: string;
};

/** A request that passed every check, tidied up and ready to save. */
export type CheckedRequest = Omit<BookingRequestInput, "date">;

type ReadyMessage = {
  whatsappUrl: string;
  message: string;
  /** When the Hold ends. */
  heldUntil: Date;
};

type Refusal = { ok: false; errors: RequestErrors };
type PreparedRequest = ({ ok: true; request: CheckedRequest } & ReadyMessage) | Refusal;

/** What the Player gets back once the request is saved. `token` is the secret in its link. */
export type SentRequest = ReadyMessage & { token: string };
export type RequestResult = ({ ok: true } & SentRequest) | Refusal;

type Input = { venue: Venue; claims: Claim[]; now: Date; request: BookingRequestInput };

const MAX_NAME_LENGTH = 60;
const HOLD_MS = 30 * 60_000;

/**
 * Checks a Player's request and writes the WhatsApp message for it. Saves nothing.
 * `link` is where the Venue will confirm or reject it.
 */
export function prepareBookingRequest(input: Input & { link: string }): PreparedRequest {
  const { venue, claims, now, request, link } = input;
  const errors: RequestErrors = {};

  const table = venue.tables.find((t) => t.id === request.tableId);
  const slotCount = countFreeSlots({ venue, claims, now, request });
  if (!table || slotCount === 0) {
    errors.time = "That time isn’t free any more. Please pick another.";
  } else if (slotCount < venue.minBookingSlots) {
    errors.time = `The shortest booking here is ${formatSlotCount(venue.minBookingSlots)}.`;
  }

  const playerName = request.playerName.toWellFormed().replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (!/[\p{L}\p{N}]/u.test(playerName)) errors.playerName = "Enter your name.";
  else if (playerName.length > MAX_NAME_LENGTH) {
    errors.playerName = `Use a name of up to ${MAX_NAME_LENGTH} characters.`;
  }

  const playerWhatsapp = toInternational(request.playerWhatsapp);
  if (!playerWhatsapp) errors.playerWhatsapp = "Enter a WhatsApp number, like 077 123 4567.";

  if (!table || !playerWhatsapp || Object.keys(errors).length > 0) return { ok: false, errors };

  const { tableId, startsAt, endsAt } = request;
  const checked = { tableId, startsAt, endsAt, playerName, playerWhatsapp };
  const heldUntil = new Date(Math.min(now.getTime() + HOLD_MS, startsAt.getTime()));
  const message = [
    ...describeRequest(venue, table, slotCount, { ...checked, date: request.date }),
    "",
    `Please confirm or reject by ${formatTime(heldUntil)}:`,
    link,
    "",
    "Sent from CueBooking.lk",
  ].join("\n");
  const chat = venue.bookingNumber?.slice(1) ?? "";
  return {
    ok: true,
    request: checked,
    heldUntil,
    message,
    whatsappUrl: `https://wa.me/${chat}?text=${encodeURIComponent(message)}`,
  };
}

/** How many Slots the request covers, or 0 unless every one of them is free. */
function countFreeSlots({ venue, claims, now, request }: Input): number {
  const { date, tables } = getAvailability({ venue, claims, now, date: request.date });
  if (date !== request.date) return 0; // It fell back to another day.
  const slots = tables.find((t) => t.tableId === request.tableId)?.slots ?? [];
  const free = new Set(slots.filter((s) => s.isFree).map((s) => s.startsAt.getTime()));

  const end = request.endsAt.getTime();
  let count = 0;
  let start = request.startsAt.getTime();
  for (; start < end; start += SLOT_MS) {
    if (!free.has(start)) return 0;
    count++;
  }
  return start === end ? count : 0;
}

/** "077 123 4567" to "+94771234567". Null if it can't be a phone number. */
function toInternational(input: string): string | null {
  const number = input
    .replace(/\p{Cf}/gu, "") // Invisible marks that come along when a number is pasted.
    .replace("(0)", "") // "+44 (0)7700…": the 0 is only for calls inside the country.
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");
  const sriLankan = /^(?:\+?94)?0?([1-9]\d{8})$/.exec(number);
  if (sriLankan) return `+94${sriLankan[1]}`;
  return /^\+(?!94)[1-9]\d{7,14}$/.test(number) ? number : null;
}

function describeRequest(
  venue: Venue,
  table: Table,
  slotCount: number,
  request: BookingRequestInput,
): string[] {
  const { date, startsAt, endsAt, playerName, playerWhatsapp } = request;
  const startDate = colomboDate(startsAt.getTime());
  const night = startDate === date ? "" : ` (${formatLongWeekday(date)} night)`;
  return [
    `Hi ${venue.name}, I’d like to book a table.`,
    "",
    `Table: ${table.name} (${table.gameType})`,
    `When: ${formatFullDate(startDate)}, ${formatTime(startsAt)} to ${formatTime(endsAt)}${night}`,
    `Length: ${formatSlotCount(slotCount)}, ${formatPrice(table.pricePerHourLkr, slotCount)}`,
    `Name: ${playerName}`,
    `WhatsApp: ${playerWhatsapp}`,
  ];
}
