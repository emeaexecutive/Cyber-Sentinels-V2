import ReplicantConsole from "@/components/replicant-console";
import { requireAdminPageAccess } from "@/lib/auth/isAdmin";
import { createClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
export default async function Page() { await requireAdminPageAccess(await createClient(), { path: "/replicant" }); return <ReplicantConsole locale="en" operator />; }
