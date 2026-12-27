import { resolveAiProvider } from "@/lib/ai/router";
import RishisClient from "./RishisClient";

export default function RishisPage() {
  const providerOnline = resolveAiProvider() !== null;
  return <RishisClient providerOnline={providerOnline} />;
}
