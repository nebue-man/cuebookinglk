import { SLOT_MS, type Slot } from "@/lib/availability";


/** A run of Slots by position in the Table's list, both ends included. */
export type Selection = { tableId: string; first: number; last: number };

/** The back-to-back free Slots around position `at`. */
function freeRun(slots: Slot[], at: number) {
  const joined = (a: number, b: number) =>
    slots[a]?.isFree &&
    slots[b]?.isFree &&
    slots[b].startsAt.getTime() - slots[a].startsAt.getTime() === SLOT_MS;
  let first = at;
  let last = at;
  while (joined(first - 1, first)) first--;
  while (joined(last, last + 1)) last++;
  return { first, last };
}

/**
 * The selection after a tap on a free Slot. The first tap picks the shortest booking,
 * a tap further along the same free run stretches it, and a tap on a picked Slot
 * removes it, keeping the longer side. Null when what is left is too short to book.
 */
export function tapSlot(
  current: Selection | null,
  tap: { tableId: string; at: number },
  slots: Slot[],
  minBookingSlots: number,
): Selection | null {
  const { tableId, at } = tap;
  const run = freeRun(slots, at);

  if (current?.tableId === tableId && current.first >= run.first && current.last <= run.last) {
    const { first, last } = current;
    if (at < first) return { tableId, first: at, last };
    if (at > last) return { tableId, first, last: at };
    const left = last - at > at - first ? { first: at + 1, last } : { first, last: at - 1 };
    return left.last - left.first + 1 >= minBookingSlots ? { tableId, ...left } : null;
  }

  // Near the end of a run, the shortest booking has to start before the tapped Slot.
  const last = Math.min(at + minBookingSlots - 1, run.last);
  return { tableId, first: last - minBookingSlots + 1, last };
}
