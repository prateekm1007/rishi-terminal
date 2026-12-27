import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import AlertsClient from "./AlertsClient";
import { StatusBadge } from "@/components/StatusBadge";

export default async function AlertsPage() {
  let user = null;
  try {
    user = await getSessionUser();
  } catch {
    // Fail closed: an unreadable session is treated as signed-out.
    redirect("/auth/signin?next=/alerts");
  }
  if (!user) {
    redirect("/auth/signin?next=/alerts");
  }
  return (
    <div>
      <div style={{ padding: "8px 0 0" }}>
        <StatusBadge axis="readiness" state={{ kind: "VERIFIED" }} />
      </div>
      <AlertsClient />
    </div>
  );
}
