/**
 * Single source of truth for the production origin (FD-34, 30 Dec 2026): the
 * ECS origin is the one canonical production origin; Vercel is a preview
 * surface and is never canonical. Consumed by app/robots.ts, app/sitemap.ts
 * and the metadata (metadataBase, canonical, Open Graph urls) in
 * app/layout.tsx and the asset pages.
 *
 * When a custom domain is attached (FD-34's typed external blocker
 * DNS_DOMAIN_ACCESS), set SITE_URL to it — in the deploy environment, not in
 * code. That is the only place to update.
 */
const ECS_ORIGIN = 'https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws';

/** An unset or blank SITE_URL falls back to the ECS origin; a trailing slash is dropped. */
export const SITE_URL = (process.env.SITE_URL?.trim() || ECS_ORIGIN).replace(/\/+$/, '');

/** The origin that must never be canonical again (FD-34) — the redirect's source host and the source gate's needle. */
export const LEGACY_VERCEL_ORIGIN = 'https://rishi-terminal.vercel.app';

export const SITE_NAME = 'Rishi Terminal';
