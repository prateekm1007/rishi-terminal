// instrumentation.ts — Next.js server instrumentation hook (runs once per
// server process, in the Node.js runtime, outside any request or render
// context).
//
// 2026-12-31 (token `overlaytimer`): the live fundamentals overlay refreshes
// on a clock. Its timer MUST start here, not from a page render: a timer
// created inside an ISR static-generation work unit inherits it, and Next.js
// then refuses the scrapers' `no-store` fetches on every tick ("Dynamic server
// usage"), so the overlay stayed empty and every stock page rendered seed
// data while the warm tick was idle. See lib/screener/liveOverlay.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startFundamentalsOverlayTimer } = await import("@/lib/screener/liveOverlay");
  startFundamentalsOverlayTimer();
}
