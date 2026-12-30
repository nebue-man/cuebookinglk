import { describe, expect, test } from "vitest";
import type { Claim } from "@/lib/availability";
import { prepareBookingRequest } from "@/lib/booking-request";
import type { Venue } from "@/lib/venue";

// 2027-01-01 is a Friday. Times are Colombo local, UTC+5:30.
const colombo = (local: string) => new Date(`${local}:00+05:30`);

const venue: Venue = {
  slug: "cue-room",
  name: "Cue Room",
  address: "1 Example Road",
  description: "",
  bookingNumber: "+94110000000",
  minBookingSlots: 2,
  openingHours: [{ weekday: 5, opensAt: "18:00", closesAt: "02:00" }],
  tables: [
    { id: "t1", name: "Table 1", gameType: "Snooker", pricePerHourLkr: 1200, isActive: true },
    { id: "t2", name: "Table 2", gameType: "Pool", pricePerHourLkr: 800, isActive: false },
  ],
};

function prepare(
  options: {
    from?: string;
    to?: string;
    date?: string;
    tableId?: string;
    name?: string;
    whatsapp?: string;
    claims?: Claim[];
    now?: string;
    bookingNumber?: string | null;
  } = {},
) {
  const { from = "2027-01-01T19:00", to = "2027-01-01T20:30", now = "2027-01-01T08:00" } = options;
  return prepareBookingRequest({
    venue: { ...venue, bookingNumber: options.bookingNumber ?? null },
    claims: options.claims ?? [],
    now: colombo(now),
    link: "https://example.com/requests/abc",
    request: {
      date: options.date ?? "2027-01-01",
      tableId: options.tableId ?? "t1",
      startsAt: colombo(from),
      endsAt: colombo(to),
      playerName: options.name ?? "Nimal Perera",
      playerWhatsapp: options.whatsapp ?? "077 000 0000",
    },
  });
}

function messageOf(result: ReturnType<typeof prepare>) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return new URL(result.whatsappUrl).searchParams.get("text");
}
const errorsOf = (result: ReturnType<typeof prepare>) => (result.ok ? {} : result.errors);

describe("the WhatsApp message", () => {
  test("says which Table, when, how much, who, and where to answer", () => {
    const result = prepare();
    expect(messageOf(result)).toBe(
      [
        "Hi Cue Room, I’d like to book a table.",
        "",
        "Table: Table 1 (Snooker)",
        "When: Friday 1 January, 7:00 pm to 8:30 pm",
        "Length: 1.5 hours, Rs 1,800",
        "Name: Nimal Perera",
        "WhatsApp: +94770000000",
        "",
        "Please confirm or reject by 8:30 am:",
        "https://example.com/requests/abc",
        "",
        "Sent from CueBooking.lk",
      ].join("\n"),
    );
    expect(result).toMatchObject({ message: messageOf(result) });
  });

  test("comes with the tidied details to save, and when the Hold ends", () => {
    expect(prepare({ name: " Nimal  Perera\u0000" })).toMatchObject({
      heldUntil: colombo("2027-01-01T08:30"),
      request: {
        tableId: "t1",
        startsAt: colombo("2027-01-01T19:00"),
        endsAt: colombo("2027-01-01T20:30"),
        playerName: "Nimal Perera",
        playerWhatsapp: "+94770000000",
      },
    });
  });

  test("gives the calendar date after midnight, and the night it belongs to", () => {
    const result = prepare({ from: "2027-01-02T00:30", to: "2027-01-02T02:00" });
    expect(messageOf(result)).toContain(
      "When: Saturday 2 January, 12:30 am to 2:00 am (Friday night)\n",
    );
  });

  test("opens the chat with the Venue's Booking Number", () => {
    const result = prepare({ bookingNumber: "+94110000000" });
    expect(result.ok && result.whatsappUrl).toMatch(/^https:\/\/wa\.me\/94110000000\?text=/);
  });

  test("lets the Player choose the chat when there is no Booking Number", () => {
    const result = prepare({ bookingNumber: null });
    expect(result.ok && result.whatsappUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  test("keeps a name on one line, so it can't add lines of its own", () => {
    expect(messageOf(prepare({ name: "  Nimal\nLength: free " }))).toContain(
      "\nName: Nimal Length: free\n",
    );
  });
});

describe("the time asked for", () => {
  const NOT_FREE = "That time isn’t free any more. Please pick another.";
  const taken = (from: string, to: string): Claim => ({
    tableId: "t1",
    status: "confirmed",
    startsAt: colombo(from),
    endsAt: colombo(to),
    expiresAt: null,
  });

  test("is refused when any part of it is taken", () => {
    const claims = [taken("2027-01-01T20:00", "2027-01-01T21:00")];
    expect(errorsOf(prepare({ claims }))).toEqual({ time: NOT_FREE });
  });

  test("is accepted right up to the next Booking", () => {
    const claims = [taken("2027-01-01T20:30", "2027-01-01T21:30")];
    expect(prepare({ claims }).ok).toBe(true);
  });

  test("is refused when shorter than the Minimum Booking Length", () => {
    expect(errorsOf(prepare({ to: "2027-01-01T19:30" }))).toEqual({
      time: "The shortest booking here is 1 hour.",
    });
  });

  test.each([
    ["runs past closing", { from: "2027-01-02T01:00", to: "2027-01-02T03:00" }],
    ["starts in under 30 minutes", { now: "2027-01-01T18:31" }],
    ["is off the 30-minute boundary", { from: "2027-01-01T19:10", to: "2027-01-01T20:40" }],
    ["ends off the 30-minute boundary", { to: "2027-01-01T20:40" }],
    ["ends before it starts", { to: "2027-01-01T18:00" }],
    ["is on an inactive Table", { tableId: "t2" }],
    ["is on an unknown Table", { tableId: "nope" }],
    ["belongs to another day", { date: "2027-01-08" }],
    ["is not a time at all", { from: "nonsense" }],
    ["comes with a day outside the booking window", { date: "2020-01-05" }],
    ["comes with a day that isn't a date", { date: "nonsense" }],
  ])("is refused when it %s", (_, options) => {
    expect(errorsOf(prepare(options))).toEqual({ time: NOT_FREE });
  });
});

describe("the Player's details", () => {
  test.each([
    "0770000000",
    "077 000 0000",
    "077-000-0000",
    "770000000",
    "94770000000",
    "+94 77 000 0000",
    "0094770000000",
    "+94 (0)77 000 0000",
  ])("reads %j as a Sri Lankan number", (whatsapp) => {
    expect(messageOf(prepare({ whatsapp }))).toContain("WhatsApp: +94770000000\n");
  });

  test.each(["+44 7700 900123", "+44 (0)7700 900123", "\u202a+447700900123\u202c"])(
    "reads %j as a number from abroad",
    (whatsapp) => {
      expect(messageOf(prepare({ whatsapp }))).toContain("WhatsApp: +447700900123\n");
    },
  );

  test.each(["", "077 000", "+94 77 000", "07700000001", "call me", "+0770000000"])(
    "refuses %j as a WhatsApp number",
    (whatsapp) => {
      expect(errorsOf(prepare({ whatsapp }))).toEqual({
        playerWhatsapp: "Enter a WhatsApp number, like 077 123 4567.",
      });
    },
  );

  test.each(["", "  ", "\u200b", "..."])("refuses %j as a name", (name) => {
    expect(errorsOf(prepare({ name }))).toEqual({ playerName: "Enter your name." });
  });

  test("keeps a Sinhala name as typed, joiners included", () => {
    const name = "\u0DC1\u0DCA\u200D\u0DBB\u0DD3";
    expect(messageOf(prepare({ name }))).toContain(`Name: ${name}\n`);
  });

  test("survives a name with broken text encoding", () => {
    expect(prepare({ name: "Nimal \ud800" }).ok).toBe(true);
  });

  test("refuses a name over 60 characters", () => {
    expect(errorsOf(prepare({ name: "a".repeat(61) }))).toEqual({
      playerName: "Use a name of up to 60 characters.",
    });
  });

  test("reports every problem at once", () => {
    const errors = errorsOf(prepare({ name: "", whatsapp: "", tableId: "nope" }));
    expect(Object.keys(errors).sort()).toEqual(["playerName", "playerWhatsapp", "time"]);
  });
});
