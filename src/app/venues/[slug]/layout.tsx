import { PlayerDetailsProvider } from "./player-details";

export default function VenueLayout({ children }: LayoutProps<"/venues/[slug]">) {
  return <PlayerDetailsProvider>{children}</PlayerDetailsProvider>;
}
