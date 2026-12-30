"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type SubmitEvent } from "react";
import { SLOT_MS, type Slot } from "@/lib/availability";
import type {
  BookingRequestInput,
  RequestErrors,
  RequestResult,
  SentRequest,
} from "@/lib/booking-request";
import { colomboTime } from "@/lib/colombo";
import { formatPrice, formatRupees, formatSlotCount, formatTime } from "@/lib/format";
import type { Table } from "@/lib/venue";
import { usePlayerDetails, type PlayerDetails } from "./player-details";
import { tapSlot, type Selection } from "./selection";

type TableWithSlots = Table & { slots: Slot[] };

type Props = {
  date: string;
  minBookingSlots: number;
  tables: TableWithSlots[];
  requestBooking: (
    input: Record<keyof BookingRequestInput, string>,
    replaces: string | null,
  ) => Promise<RequestResult>;
};

export function BookingPicker({ date, minBookingSlots, tables, requestBooking }: Props) {
  const router = useRouter();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [player, setPlayer] = usePlayerDetails();
  const [notice, setNotice] = useState<{ tableId: string; text: string } | null>(null);
  const [errors, setErrors] = useState<RequestErrors>({});
  const [ready, setReady] = useState<SentRequest | null>(null);
  // The saved request that the next one takes the place of. Once the Player has opened WhatsApp
  // the Venue may have it, so it stands unless they choose to change it.
  const [replaces, setReplaces] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function tap(table: TableWithSlots, at: number) {
    if (isPending) return; // The answer on its way is for the current selection.
    setSelection(tapSlot(selection, { tableId: table.id, at }, table.slots, minBookingSlots));
    setNotice(null);
    setErrors({});
    setReady(null);
  }

  function submit(startsAt: Date, endsAt: Date, tableId: string) {
    startTransition(async () => {
      const input = {
        date,
        tableId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        playerName: player.name,
        playerWhatsapp: player.whatsapp,
      };
      const result = await requestBooking(input, replaces).catch(() => null);

      setNotice(null);
      if (!result) {
        // Keep everything, so the Player can just try again.
        const text = "Something went wrong. Check your connection and try again.";
        setNotice({ tableId, text });
      } else if (result.ok) {
        setErrors({});
        setReady(result);
        setReplaces(result.token);
      } else {
        setErrors(result.errors);
        if (result.errors.limit) setNotice({ tableId, text: result.errors.limit });
        if (result.errors.time) {
          setNotice({ tableId, text: result.errors.time });
          setSelection(null);
          router.refresh(); // Show which Slots are free now.
        }
      }
    });
  }

  return tables.map((table) => {
    const picked = selection?.tableId === table.id ? selection : null;
    return (
      <section key={table.id} className="mt-10 grid gap-4 md:grid-cols-[12rem_1fr] md:gap-8">
        <TableSummary table={table} />
        <div>
          <SlotPicker date={date} table={table} picked={picked} onTap={(at) => tap(table, at)} />
          {notice?.tableId === table.id && (
            <p role="alert" className="mt-4 text-red-700">
              {notice.text}
            </p>
          )}
          {picked && (
            <RequestPanel
              table={table}
              picked={picked}
              player={player}
              onPlayerChange={setPlayer}
              errors={errors}
              ready={ready}
              onOpenWhatsapp={() => setReplaces(null)}
              onChangeDetails={() => {
                setReplaces(ready?.token ?? null);
                setReady(null);
              }}
              isPending={isPending}
              onSubmit={submit}
            />
          )}
        </div>
      </section>
    );
  });
}

function TableSummary({ table }: { table: TableWithSlots }) {
  const freeCount = table.slots.filter((slot) => slot.isFree).length;
  return (
    <div>
      <h3 className="text-xl font-semibold">{table.name}</h3>
      <p className="text-muted">
        {table.gameType}, {formatRupees(table.pricePerHourLkr)} an hour
      </p>
      <p className="mt-1 font-medium text-baize">
        {freeCount === 0 ? "No free slots" : `${freeCount} free ${freeCount === 1 ? "slot" : "slots"}`}
      </p>
    </div>
  );
}

type SlotPickerProps = {
  date: string;
  table: TableWithSlots;
  picked: Selection | null;
  onTap: (at: number) => void;
};

function SlotPicker({ date, table, picked, onTap }: SlotPickerProps) {
  const midnight = colomboTime(date, "24:00");
  const slots = table.slots.map((slot, at) => ({
    ...slot,
    at,
    isPicked: picked !== null && at >= picked.first && at <= picked.last,
  }));
  const beforeMidnight = slots.filter((slot) => slot.startsAt.getTime() < midnight);
  const afterMidnight = slots.filter((slot) => slot.startsAt.getTime() >= midnight);

  const list = (group: typeof slots) => (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2">
      {group.map(({ at, startsAt, isFree, isPicked }) => (
        <li key={at}>
          {isFree ? (
            <button
              type="button"
              aria-pressed={isPicked}
              onClick={() => onTap(at)}
              className={`min-h-11 w-full cursor-pointer rounded-md text-sm font-medium tabular-nums outline-offset-2 focus-visible:outline-2 focus-visible:outline-baize ${
                isPicked ? "bg-baize text-white" : "bg-baize-pale text-baize-deep hover:bg-baize-soft"
              }`}
            >
              {formatTime(startsAt)}
            </button>
          ) : (
            <span className="grid min-h-11 place-items-center rounded-md bg-neutral-100 text-sm text-neutral-500 tabular-nums">
              <s>{formatTime(startsAt)}</s>
              <span className="sr-only">unavailable</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div role="group" aria-label={`${table.name} times`}>
      {list(beforeMidnight)}
      {afterMidnight.length > 0 && (
        <>
          <p className="mt-4 mb-2 text-sm text-muted">After midnight</p>
          {list(afterMidnight)}
        </>
      )}
    </div>
  );
}

type RequestPanelProps = {
  table: TableWithSlots;
  picked: Selection;
  player: PlayerDetails;
  onPlayerChange: (player: PlayerDetails) => void;
  errors: RequestErrors;
  ready: SentRequest | null;
  onOpenWhatsapp: () => void;
  onChangeDetails: () => void;
  isPending: boolean;
  onSubmit: (startsAt: Date, endsAt: Date, tableId: string) => void;
};

function RequestPanel(props: RequestPanelProps) {
  const { table, picked, player, onPlayerChange, errors, ready, isPending } = props;
  const startsAt = table.slots[picked.first].startsAt;
  const endsAt = new Date(table.slots[picked.last].startsAt.getTime() + SLOT_MS);
  const slotCount = picked.last - picked.first + 1;

  const formRef = useRef<HTMLFormElement>(null);
  const readyRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (ready) readyRef.current?.focus();
  }, [ready]);
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    props.onSubmit(startsAt, endsAt, table.id);
  }

  return (
    <>
      {/* Stays at the bottom of the screen until the form below it scrolls into view. */}
      <div className="sticky bottom-0 mt-6 flex items-center justify-between gap-4 rounded-t-lg bg-baize-deep px-5 py-3 text-white">
        <div role="status">
          <p className="font-semibold">
            {table.name}, {formatTime(startsAt)} to {formatTime(endsAt)}
          </p>
          <p className="text-baize-pale">
            {formatSlotCount(slotCount)}, {formatPrice(table.pricePerHourLkr, slotCount)}
          </p>
        </div>
        {!ready && (
          <button
            type="button"
            onClick={() => formRef.current?.querySelector("input")?.focus()}
            className="min-h-11 shrink-0 cursor-pointer rounded-md bg-white px-4 font-medium text-baize-deep outline-offset-2 hover:bg-baize-pale focus-visible:outline-2 focus-visible:outline-white"
          >
            Add details
          </button>
        )}
      </div>
      <div className="rounded-b-lg bg-neutral-100 p-5">
        {ready ? (
          <div>
            <h4 ref={readyRef} tabIndex={-1} className="font-semibold outline-none">
              Now send your request
            </h4>
            <p className="mt-1 text-muted">
              We’re holding this time until {formatTime(ready.heldUntil)}. Send the message on
              WhatsApp so the venue can answer. The table is yours only once the venue confirms.
            </p>
            <p className="mt-3 rounded-md bg-white p-4 text-sm wrap-anywhere whitespace-pre-line">
              {ready.message}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
              <a
                href={ready.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                onClick={props.onOpenWhatsapp}
                className={PRIMARY}
              >
                Open WhatsApp
              </a>
              <a
                href={`/requests/${ready.token}`}
                target="_blank"
                className="inline-flex min-h-11 items-center font-medium text-baize underline underline-offset-4"
              >
                See the venue’s answer
              </a>
              <button
                type="button"
                onClick={props.onChangeDetails}
                className="min-h-11 cursor-pointer font-medium text-baize underline underline-offset-4"
              >
                Change details
              </button>
            </div>
          </div>
        ) : (
          <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Your name"
                name="name"
                autoComplete="name"
                value={player.name}
                onChange={(name) => onPlayerChange({ ...player, name })}
                error={errors.playerName}
                readOnly={isPending}
              />
              <Field
                label="WhatsApp number"
                name="tel"
                type="tel"
                autoComplete="tel"
                value={player.whatsapp}
                onChange={(whatsapp) => onPlayerChange({ ...player, whatsapp })}
                error={errors.playerWhatsapp}
                readOnly={isPending}
              />
            </div>
            <button type="submit" disabled={isPending} className={`${PRIMARY} justify-self-start`}>
              {isPending ? "Holding the time…" : "Hold this time"}
            </button>
          </form>
        )}
      </div>
    </>
  );
}

const PRIMARY =
  "inline-flex min-h-11 cursor-pointer items-center rounded-md bg-baize px-5 font-medium text-white outline-offset-2 hover:bg-baize-deep focus-visible:outline-2 focus-visible:outline-baize disabled:cursor-wait disabled:opacity-70";

type FieldProps = {
  label: string;
  name: string;
  type?: "text" | "tel";
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  readOnly: boolean;
};

function Field(props: FieldProps) {
  const { label, name, type = "text", autoComplete, value, onChange, error, readOnly } = props;
  const errorId = `${name}-error`;
  return (
    <div>
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="mt-1 block min-h-11 w-full rounded-md border border-neutral-400 bg-white px-3 outline-offset-1 focus-visible:outline-2 focus-visible:outline-baize aria-invalid:border-red-700"
      />
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
