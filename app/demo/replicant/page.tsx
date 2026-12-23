import ReplicantConsole from "@/components/replicant-console";
import { syntheticReports } from "@/lib/replicant/fixtures";
export const dynamic = "force-dynamic";
export default function Page() { return <ReplicantConsole locale="en" scenarios={syntheticReports()} />; }
