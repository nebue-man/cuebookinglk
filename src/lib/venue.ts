import type { OpeningHours } from "./availability";

export type Table = {
  id: string;
  name: string;
  gameType: string;
  pricePerHourLkr: number;
  isActive: boolean;
};

export type Venue = {
  slug: string;
  name: string;
  address: string;
  description: string;
  /** International format, "+94…". Null only for the sample Venue, which nobody answers for. */
  bookingNumber: string | null;
  minBookingSlots: number;
  openingHours: OpeningHours[];
  tables: Table[];
};
