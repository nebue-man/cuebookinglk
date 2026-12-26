import { redirect } from "next/navigation";

// Search comes later. Until then the only page is the sample Venue.
export default function Home() {
  redirect("/venues/sample-cue-room");
}
