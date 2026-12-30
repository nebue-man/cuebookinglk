import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SLOT_MS } from "@/lib/availability";
import { colomboDate } from "@/lib/colombo";
import { formatFullDate, formatSlotCount, formatTime } from "@/lib/format";
import { getRequest, isVenuePhone, type SavedRequest } from "@/lib/requests";
import { answer, enterPin } from "./actions";
import { AnswerForm, PinForm } from "./answer-forms";

type Props = PageProps<"/requests/[token]">;

export const metadata: Metadata = {
  title: "Booking request | CueBooking.lk",
  robots: { index: false, follow: false },
};

export default function Page(props: Props) {
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Suspense fallback={<p className="text-muted">Loading the booking request…</p>}>
        <BookingRequest {...props} />
      </Suspense>
    </main>
  );
}

/** The Player and the Venue open the same link. Only a phone that knows the Venue's PIN can answer. */
async function BookingRequest({ params }: Props) {
  const { token } = await params;
  const request = await getRequest(token);
  if (!request) notFound();
  const isVenue = await isVenuePhone(request);
  const { title, text } = isVenue ? forVenue(request) : forPlayer(request);

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="mt-2 text-lg text-muted">{text}</p>
      <Details request={request} isVenue={isVenue} />

      {request.status === "pending" && isVenue && <AnswerForm answer={answer.bind(null, token)} />}
      {request.status === "pending" && !isVenue && (
        <section className="mt-10 rounded-lg bg-neutral-100 p-5">
          <h2 className="font-semibold">Do you work at {request.venueName}?</h2>
          {request.pinHash ? (
            <>
              <p className="mt-1 text-muted">
                Enter your venue’s PIN to confirm or reject. This phone will remember it.
              </p>
              <PinForm enterPin={enterPin.bind(null, token)} />
            </>
          ) : (
            <p className="mt-1 text-muted">
              Your venue needs a PIN before it can answer. Ask CueBooking.lk for one.
            </p>
          )}
        </section>
      )}
      {isVenue && <TellPlayer request={request} />}
      {!isVenue && (request.status === "rejected" || request.status === "expired") && (
        <Link
          href={`/venues/${request.venueSlug}`}
          className="mt-6 inline-flex min-h-12 items-center rounded-md bg-baize px-6 font-medium text-white outline-offset-2 hover:bg-baize-deep focus-visible:outline-2 focus-visible:outline-baize"
        >
          Pick another time
        </Link>
      )}
    </>
  );
}

type Heading = { title: string; text: string };

function forVenue({ status, playerName, expiresAt }: SavedRequest): Heading {
  switch (status) {
    case "pending":
      return {
        title: `${playerName} wants to book a table`,
        text: `Answer by ${formatTime(expiresAt)}. After that, the time opens up for others.`,
      };
    case "confirmed":
      return { title: "Booking confirmed", text: "Nobody else can book this time now." };
    case "rejected":
      return { title: "Request rejected", text: "The time is free for others to book." };
    case "expired":
      return {
        title: "This request has run out",
        text: `It wasn’t answered in time, or ${playerName} changed it. It can’t be confirmed now.`,
      };
    case "cancelled":
      return { title: "Booking cancelled", text: "The time is free for others to book." };
  }
}

function forPlayer({ status, venueName, expiresAt }: SavedRequest): Heading {
  switch (status) {
    case "pending":
      return {
        title: `Waiting for ${venueName} to answer`,
        text: `The time is held until ${formatTime(expiresAt)}. Reload this page to check again.`,
      };
    case "confirmed":
      return { title: "Your table is booked", text: `${venueName} confirmed it.` };
    case "rejected":
      return { title: "This time isn’t possible", text: `${venueName} can’t take this booking.` };
    case "expired":
      return {
        title: "This request has run out",
        text: "The venue didn’t answer in time, or the request was changed. Nothing is booked here.",
      };
    case "cancelled":
      return { title: "This booking was cancelled", text: `Message ${venueName} to ask why.` };
  }
}

const formatWhen = ({ startsAt, endsAt }: SavedRequest) =>
  `${formatFullDate(colomboDate(startsAt.getTime()))}, ${formatTime(startsAt)} to ${formatTime(endsAt)}`;

function Details({ request, isVenue }: { request: SavedRequest; isVenue: boolean }) {
  const slotCount = (request.endsAt.getTime() - request.startsAt.getTime()) / SLOT_MS;
  const rows = [
    ["Venue", request.venueName],
    ["Table", `${request.tableName} (${request.gameType})`],
    ["When", formatWhen(request)],
    ["Length", formatSlotCount(slotCount)],
    ["Name", request.playerName],
    ...(isVenue ? [["WhatsApp", request.playerWhatsapp]] : []),
  ];
  return (
    <dl className="mt-6 grid grid-cols-[6rem_1fr] gap-y-2">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted">{name}</dt>
          <dd className="font-medium wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The platform can't send WhatsApp messages itself, so the Venue passes its answer on. */
function TellPlayer({ request }: { request: SavedRequest }) {
  const { status, playerName, playerWhatsapp, venueName, tableName } = request;
  if (status !== "confirmed" && status !== "rejected") return null;
  const booking = `${tableName}, ${formatWhen(request)}`;
  const message =
    status === "confirmed"
      ? `Hi ${playerName}, your booking at ${venueName} is confirmed: ${booking}.`
      : `Hi ${playerName}, sorry, ${venueName} can’t take your booking for ${booking}.`;
  return (
    <a
      href={`https://wa.me/${playerWhatsapp.slice(1)}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noreferrer"
      className="mt-6 inline-flex min-h-12 items-center rounded-md bg-baize px-6 font-medium text-white outline-offset-2 hover:bg-baize-deep focus-visible:outline-2 focus-visible:outline-baize"
    >
      Tell {playerName} on WhatsApp
    </a>
  );
}
