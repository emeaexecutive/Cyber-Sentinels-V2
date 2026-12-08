import Link from "next/link";
import {stagingAdminApproval} from "@/lib/qualification/staging-admin-approval";

export async function StagingAdminOverview() {
 const result=await stagingAdminApproval<{status:string}[]>("read");
 const approval=result.data?.[0];
 return <main className="mx-auto min-h-screen max-w-4xl px-6 py-12 text-white">
  <h1 className="text-3xl font-semibold">Acceptance administration</h1>
  <p className="mt-4">Verified administrator. This protected Preview exposes only the designated synthetic account approval workflow.</p>
  <section className="mt-8 border border-zinc-700 p-6"><h2 className="text-xl">Customer access review</h2>
   <p role="status" className="mt-3">{result.error ? "Approval service unavailable. No approval was changed." : approval ? `Account access: ${approval.status}` : "No designated account request is available."}</p>
   {!result.error && <Link className="mt-4 inline-block underline" href="/admin/access-approvals">Open access approvals</Link>}
  </section>
  <p className="mt-8 text-zinc-400">General administration queues are outside this restricted Staging capability. Enterprise API and SDK qualification remain pending.</p>
 </main>;
}
