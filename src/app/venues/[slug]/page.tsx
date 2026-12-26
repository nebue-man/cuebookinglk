import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAvailability } from "@/lib/availability";
import {
  formatClock,
  formatDay,
  formatFullDate,
  formatSlotCount,
  formatWeekday,
} from "@/lib/format";
import { getClaims, getVenue } from "@/lib/sample-data";
import type { Venue } from "@/lib/venue";
import { requestBooking } from "./actions";
import { BookingPicker } from "./booking-picker";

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
            This is a sample venue. You can try a booking request, but nothing is saved.
          </span>
        </p>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16">
        <DatePicker slug={venue.slug} dates={dates} selected={date} />

        <h2 className="text-2xl font-semibold tracking-tight">{formatFullDate(date)}</h2>
        {isOpen ? (
          <>
            <p className="mt-1 text-muted">
              Tap a free time to start, then a later one to stay longer. The shortest booking is{" "}
              {formatSlotCount(venue.minBookingSlots)}. Crossed-out times are unavailable.
            </p>
            <BookingPicker
              key={date}
              date={date}
              minBookingSlots={venue.minBookingSlots}
              tables={venue.tables.flatMap((table) => {
                const slots = tables.find((t) => t.tableId === table.id)?.slots;
                return slots ? [{ ...table, slots }] : [];
              })}
              requestBooking={requestBooking.bind(null, venue.slug)}
            />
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
