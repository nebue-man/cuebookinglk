"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  browseVenues,
  listPlaces,
  type Coordinates,
  type FoundVenue,
  type Place,
  type PlaceFilter,
  type VenueSummary,
} from "@/lib/browse";
import { formatDistance, formatRupees } from "@/lib/format";
import { TableDrawing } from "./table-drawing";

type Props = { venues: VenueSummary[]; now: Date };

const LOCATION_FAILED = "We couldn’t get your location. Pick a town or district instead.";
const LOCATION_REFUSED = "Location is turned off for this site. Pick a town or district instead.";

export function VenueBrowser({ venues, now }: Props) {
  const params = useSearchParams();
  // Only kept while the page is open, and never sent to the server.
  const [near, setNear] = useState<Coordinates | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const districts = listPlaces(venues);
  const gameTypes = [...new Set(venues.flatMap((venue) => venue.games.map((game) => game.gameType)))].sort();

  // A link can name a place or Game Type that no longer has a Venue. Those are ignored.
  const picked = near ? null : findPlace(districts, params);
  const gameType = gameTypes.find((type) => type === params.get("game"));

  const { venues: found, alternatives } = browseVenues({
    venues,
    now,
    filters: { place: picked?.filter, gameType, near: near ?? undefined },
  });

  function setParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    window.history.replaceState(null, "", next.size > 0 ? `/?${next}` : "/");
  }

  // Goes up when a location stops being wanted, so that one arriving late is ignored.
  const locationRequest = useRef(0);
  function stopLocating() {
    locationRequest.current++;
    setIsLocating(false);
  }
  useEffect(() => stopLocating, []); // On leaving the page.

  function pickPlace(value: string) {
    const [kind, slug] = value.split(":"); // No slug means all of Sri Lanka.
    stopLocating();
    setNear(null);
    setLocationError(null);
    setParams({ town: null, district: null, ...(slug && { [kind]: slug }) });
  }

  function toggleNear() {
    setLocationError(null);
    if (near) return setNear(null);
    if (!navigator.geolocation) return setLocationError(LOCATION_FAILED);
    const request = ++locationRequest.current;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== locationRequest.current) return;
        setIsLocating(false);
        setNear({ lat: coords.latitude, lng: coords.longitude });
        setParams({ town: null, district: null });
      },
      (error) => {
        if (request !== locationRequest.current) return;
        setIsLocating(false);
        const isRefused = error.code === error.PERMISSION_DENIED;
        setLocationError(isRefused ? LOCATION_REFUSED : LOCATION_FAILED);
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }

  const count = found.length === 1 ? "1 venue" : `${found.length} venues`;
  const where = near ? ", closest first" : picked ? ` in ${picked.label}` : "";
  const nothing = `No ${gameType?.toLowerCase()} in ${picked?.label} yet`;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Select
          label="Town or district"
          value={picked ? `${picked.filter.kind}:${picked.filter.slug}` : ""}
          onChange={pickPlace}
        >
          <option value="">{near ? "Near me" : "All of Sri Lanka"}</option>
          {near && <option value="all">All of Sri Lanka</option>}
          {districts.map((district) => (
            <optgroup key={district.slug} label={`${district.name} District`}>
              <option value={`district:${district.slug}`}>All of {district.name} District</option>
              {district.towns.map((town) => (
                <option key={town.slug} value={`town:${town.slug}`}>
                  {town.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        <Select
          label="Game"
          value={gameType ?? ""}
          onChange={(game) => setParams({ game })}
        >
          <option value="">Any game</option>
          {gameTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </Select>
        <button
          type="button"
          onClick={toggleNear}
          disabled={isLocating}
          aria-pressed={near !== null}
          className="min-h-11 cursor-pointer rounded-md border border-baize px-5 font-medium text-baize outline-offset-2 hover:bg-baize-pale focus-visible:outline-2 focus-visible:outline-baize disabled:cursor-wait disabled:opacity-70 aria-pressed:bg-baize aria-pressed:text-white"
        >
          {isLocating ? "Finding you…" : "Near me"}
        </button>
      </div>
      <p role="alert" className="mt-3 text-red-700 empty:hidden">
        {locationError}
      </p>

      <h2 role="status" className="mt-8 text-2xl font-semibold tracking-tight">
        {found.length > 0 ? count + where : nothing}
      </h2>
      {found.length > 0 ? (
        <VenueList venues={found} gameType={gameType} />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setParams({ game: null })}
            className="mt-1 min-h-11 cursor-pointer font-medium text-baize underline underline-offset-4"
          >
            Show every game in {picked?.label}
          </button>
          <h3 className="mt-6 text-lg font-semibold">
            Closest venues with {gameType?.toLowerCase()}
          </h3>
          <VenueList venues={alternatives} gameType={gameType} from={picked?.label} />
        </>
      )}
    </>
  );
}

function findPlace(
  districts: (Place & { towns: Place[] })[],
  params: { get(name: string): string | null },
): { filter: PlaceFilter; label: string } | null {
  const town = districts.flatMap((d) => d.towns).find((t) => t.slug === params.get("town"));
  if (town) return { filter: { kind: "town", slug: town.slug }, label: town.name };
  const district = districts.find((d) => d.slug === params.get("district"));
  if (!district) return null;
  return {
    filter: { kind: "district", slug: district.slug },
    label: `${district.name} District`,
  };
}

type SelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
};

function Select({ label, value, onChange, children }: SelectProps) {
  return (
    <label className="block font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block min-h-11 w-full cursor-pointer rounded-md border border-neutral-400 bg-white px-3 font-normal outline-offset-1 focus-visible:outline-2 focus-visible:outline-baize"
      >
        {children}
      </select>
    </label>
  );
}

type VenueListProps = {
  venues: FoundVenue[];
  /** The one picked. The price shown is for this game. */
  gameType?: string;
  /** The place distances are measured from, when it isn't the Player. */
  from?: string;
};

function VenueList({ venues, gameType, from }: VenueListProps) {
  return (
    <ul className="mt-4 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
      {venues.map((venue) => (
        <li key={venue.slug} className="group relative">
          <TableDrawing isSnooker={venue.games.some((game) => game.gameType === "Snooker")} />
          <div className="mt-3 flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-semibold">
              <Link
                href={`/venues/${venue.slug}`}
                className="outline-offset-4 group-hover:underline after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-baize"
              >
                {venue.name}
              </Link>
            </h3>
            <p className={`shrink-0 text-sm ${venue.isOpen ? "font-medium text-baize" : "text-muted"}`}>
              {venue.isOpen ? "Open now" : "Closed now"}
            </p>
          </div>
          <p className="text-muted">
            {venue.town.name}
            {venue.distanceKm !== null &&
              `, ${formatDistance(venue.distanceKm)} ${from ? `from ${from}` : "away"}`}
          </p>
          {venue.fromPricePerHourLkr === null ? (
            <p className="mt-1">No tables taking bookings right now</p>
          ) : (
            <p className="mt-1">
              {gameType ?? venue.games.map((game) => game.gameType).join(", ")}, from{" "}
              {formatRupees(venue.fromPricePerHourLkr)} an hour
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
