import { redirect } from 'next/navigation';

/**
 * /pulse/markets — REDIRECT (founder TRACK A, locked 6-tab design,
 * 2027-01-01): World Markets folded into the Global tab. The standalone
 * "World Markets Command Center" page — with its legacy shell back-link
 * (the last old-branding string on the pulse surfaces) — is superseded;
 * the SAME WorldMarketsGrid component renders inside PulseGlobal, so no
 * data surface is lost. Deep links land on the Global tab with the
 * world sub-view active.
 */
export default function MarketsRedirect() {
  redirect('/pulse?tab=global');
}
