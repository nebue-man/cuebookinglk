import { connection } from "next/server";
import { Suspense } from "react";
import { getListedVenues } from "@/lib/venues";
import { VenueBrowser } from "./venue-browser";

export default function Home() {
  return (
    <>
      <header className="bg-baize text-white">
        <div className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
          <p className="text-lg font-medium">CueBooking.lk</p>
          <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Book a snooker or pool table in Sri Lanka
          </h1>
          <p className="mt-3 max-w-prose text-lg text-baize-pale">
            Pick a venue, choose a free time and send your request on WhatsApp.
          </p>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-6 pb-16">
        <Suspense fallback={<p className="text-muted">Loading venues…</p>}>
          <Venues />
        </Suspense>
      </main>
    </>
  );
}

async function Venues() {
  await connection(); // Which Venues are listed, and open, depends on the current time.
  const venues = await getListedVenues();
  if (venues.length === 0) return <p>No venues are listed yet. Please check back soon.</p>;
  return <VenueBrowser venues={venues} now={new Date()} />;
}
