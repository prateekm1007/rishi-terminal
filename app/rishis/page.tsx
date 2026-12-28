import RishisClient from "./RishisClient";
import { resolveAiProvider } from "@/lib/ai/router";

export const dynamic = "force-dynamic";

export default function RishisPage() {
  const providerOnline = resolveAiProvider() !== null;
  return <RishisClient providerOnline={providerOnline} />;
}
