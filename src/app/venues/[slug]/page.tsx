import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAvailability, type Slot } from "@/lib/availability";
import { colomboTime } from "@/lib/colombo";
import { getClaims, getVenue, type Venue } from "@/lib/sample-data";
import {
  formatClock,
  formatDay,
  formatFullDate,
  formatRupees,
  formatSlotCount,
  formatTime,
  formatWeekday,
} from "./format";

type Props = PageProps<"/venues/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = getVenue((await params).slug);
  if (!venue) return { title: "Venue not found | CueBooking.lk" };
  return { title: `${venue.name} | CueBooking.lk`, description: venue.description };
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-muted">Loading free times…</p>}>
      <VenueProfile {...props} />
    </Suspense>
  );
}

async function VenueProfile({ params, searchParams }: Props) {
  const venue = getVenue((await params).slug);
  if (!venue) notFound();
  const { date: requested } = await searchParams;

  await connection(); // Free Slots depend on the current time.
  const now = new Date();
  const { dates, date, tables } = getAvailability({
    venue,
    claims: getClaims(now),
    now,
    date: typeof requested === "string" ? requested : undefined,
  });
  const isOpen = tables.some((table) => table.slots.length > 0);

  return (
    <>
      <header className="bg-baize text-white">
        <div className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {venue.name}
          </h1>
          <p className="mt-3 text-lg">{venue.address}</p>
          <p className="mt-1 max-w-prose text-baize-pale">{venue.description}</p>
        </div>
        <p className="bg-baize-deep">
          <span className="mx-auto block max-w-5xl px-5 py-2.5 text-sm">
            This is a sample venue. You can’t send a booking request yet.
          </span>
        </p>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16">
        <DatePicker slug={venue.slug} dates={dates} selected={date} />

        <h2 className="text-2xl font-semibold tracking-tight">{formatFullDate(date)}</h2>
        {isOpen ? (
          <>
            <p className="mt-1 text-muted">
              Each time is a 30-minute slot. The shortest booking is{" "}
              {formatSlotCount(venue.minBookingSlots)}. Crossed-out times are unavailable.
            </p>
            {venue.tables.map((table) => {
              const slots = tables.find((t) => t.tableId === table.id)?.slots;
              return slots && <TableSlots key={table.id} table={table} date={date} slots={slots} />;
            })}
          </>
        ) : (
          <p className="mt-1 text-muted">
            {tables.length === 0
              ? "No tables are taking bookings right now."
              : "Closed on this day. Pick another date above."}
          </p>
        )}

        <WeeklyHours openingHours={venue.openingHours} />
      </main>
    </>
  );
}

function DatePicker({ slug, dates, selected }: { slug: string; dates: string[]; selected: string }) {
  return (
    <nav aria-label="Choose a date" className="-mx-5 overflow-x-auto px-5 py-6">
      <ul className="flex w-max gap-2 md:grid md:w-full md:grid-cols-8">
        {dates.map((date) => {
          const isSelected = date === selected;
          return (
            <li key={date}>
              <Link
                href={`/venues/${slug}?date=${date}`}
                scroll={false}
                aria-current={isSelected ? "date" : undefined}
                className={`block min-w-18 rounded-lg px-3 py-2 text-center outline-offset-2 focus-visible:outline-2 focus-visible:outline-baize ${
                  isSelected ? "bg-baize text-white" : "bg-neutral-100 hover:bg-baize-pale"
                }`}
              >
                <span className="block text-sm">{formatWeekday(date)}</span>
                <span className="block font-medium whitespace-nowrap">{formatDay(date)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type TableSlotsProps = { table: Venue["tables"][number]; date: string; slots: Slot[] };

function TableSlots({ table, date, slots }: TableSlotsProps) {
  const midnight = colomboTime(date, "24:00");
  const beforeMidnight = slots.filter((slot) => slot.startsAt.getTime() < midnight);
  const afterMidnight = slots.filter((slot) => slot.startsAt.getTime() >= midnight);
  const freeCount = slots.filter((slot) => slot.isFree).length;

  return (
    <section className="mt-10 grid gap-4 md:grid-cols-[12rem_1fr] md:gap-8">
      <div>
        <h3 className="text-xl font-semibold">{table.name}</h3>
        <p className="text-muted">
          {table.gameType}, {formatRupees(table.pricePerHourLkr)} an hour
        </p>
        <p className="mt-1 font-medium text-baize">
          {freeCount === 0 ? "No free slots" : `${freeCount} free ${freeCount === 1 ? "slot" : "slots"}`}
        </p>
      </div>
      <div>
        <SlotList slots={beforeMidnight} />
        {afterMidnight.length > 0 && (
          <>
            <p className="mt-4 mb-2 text-sm text-muted">After midnight</p>
            <SlotList slots={afterMidnight} />
          </>
        )}
      </div>
    </section>
  );
}

function SlotList({ slots }: { slots: Slot[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2">
      {slots.map(({ startsAt, isFree }) => (
        <li
          key={startsAt.getTime()}
          className={`rounded-md py-2 text-center text-sm tabular-nums ${
            isFree ? "bg-baize-pale font-medium text-baize-deep" : "bg-neutral-100 text-neutral-500"
          }`}
        >
          {isFree ? (
            formatTime(startsAt)
          ) : (
            <>
              <s>{formatTime(startsAt)}</s>
              <span className="sr-only"> unavailable</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

const WEEK = [
  { weekday: 1, name: "Monday" },
  { weekday: 2, name: "Tuesday" },
  { weekday: 3, name: "Wednesday" },
  { weekday: 4, name: "Thursday" },
  { weekday: 5, name: "Friday" },
  { weekday: 6, name: "Saturday" },
  { weekday: 0, name: "Sunday" },
];

function WeeklyHours({ openingHours }: Pick<Venue, "openingHours">) {
  return (
    <section className="mt-16">
      <h2 className="text-2xl font-semibold tracking-tight">Opening hours</h2>
      <dl className="mt-4 grid max-w-md grid-cols-[8rem_1fr] gap-y-2">
        {WEEK.map(({ weekday, name }) => {
          const hours = openingHours
            .filter((h) => h.weekday === weekday)
            .sort((a, b) => a.opensAt.localeCompare(b.opensAt))
            .map((h) => `${formatClock(h.opensAt)} to ${formatClock(h.closesAt)}`);
          return (
            <div key={weekday} className="contents">
              <dt className="text-muted">{name}</dt>
              <dd>{hours.join(", ") || "Closed"}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
