// app/auth/signin/page.tsx — the sign-in surface (server component).
//
// Issue #619 item 5 ("Google sign-in fails"): the Google provider is
// disabled in the Supabase project, so the button led to the auth
// server's raw "Unsupported provider: provider is not enabled" response —
// a broken control on /auth/signin. The page is now a server component
// that reads the GOOGLE_AUTH_ENABLED flag per request (runtime, never
// inlined at build) and renders the Google button only on the owner's
// explicit opt-in (lib/auth/googleFlag). The owner's two-step toggle
// when the provider is enabled: enable Google in the Supabase Auth
// dashboard, then set GOOGLE_AUTH_ENABLED=true in the ECS task
// definition's environment — no rebuild required.
//
// The email magic-link path (Supabase Auth OTP) is provider-independent
// and unchanged; the interactive card lives in components/auth/SignInForm.

import { SignInForm } from "@/components/auth/SignInForm";
import { googleAuthEnabled } from "@/lib/auth/googleFlag";

export default function SignInPage() {
  return <SignInForm googleEnabled={googleAuthEnabled()} />;
}
