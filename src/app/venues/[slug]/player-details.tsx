"use client";

import { createContext, use, useState, type ReactNode } from "react";

export type PlayerDetails = { name: string; whatsapp: string };

const PlayerContext = createContext<
  [PlayerDetails, (details: PlayerDetails) => void] | undefined
>(undefined);

/** Lives in the layout, because the page starts afresh when the Player changes date. */
export function PlayerDetailsProvider({ children }: { children: ReactNode }) {
  const state = useState<PlayerDetails>({ name: "", whatsapp: "" });
  return <PlayerContext value={state}>{children}</PlayerContext>;
}

export function usePlayerDetails() {
  const state = use(PlayerContext);
  if (!state) throw new Error("usePlayerDetails needs a PlayerDetailsProvider above it.");
  return state;
}
