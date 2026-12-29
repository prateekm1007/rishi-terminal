import { routeMetadata } from "@/lib/seo/routeMetadata";
import { NamespaceProvider } from "@/components/shared/NamespaceProvider";
import { rishis } from "@/messages/en.json";

// Round-5 audit (finding 18): client pages cannot export metadata —
// this server layout carries the per-route title/description.
export const metadata = routeMetadata({
  path: "/rishis",
  title: "Chat with Rishis — AI simulation | Rishi Terminal",
  description: "Chat with AI simulations of 21 legendary investors about any stock in the universe.",
});

// P4-SECONDARY-ROUTES: the starter chips + Live Debate Arena render through
// t('rishis.*'); the route's dictionary namespace arrives here as an RSC
// prop (X4 — see app/alerts/layout.tsx).
export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return <NamespaceProvider ns={{ rishis }}>{children}</NamespaceProvider>;
}
