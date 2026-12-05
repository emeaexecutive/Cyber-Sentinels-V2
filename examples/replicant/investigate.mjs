import { CyberSentinels } from "@cyber-sentinels/sdk";
import { readFile } from "node:fs/promises";

// Set an authorized operator API key in the process environment; never in this file.
// The bundle must contain historical signed evidence and independent observer proof.
const file = process.argv[2];
if (!file || !process.env.CYBER_SENTINELS_API_KEY || !process.env.CYBER_SENTINELS_BASE_URL) throw new Error("Bundle file and authorized API environment are required.");
const client = new CyberSentinels({ apiKey: process.env.CYBER_SENTINELS_API_KEY, baseUrl: process.env.CYBER_SENTINELS_BASE_URL });
const bundle = JSON.parse(await readFile(file, "utf8"));
const result = await client.replicant.investigate(bundle);
// Summaries only: original evidence and credentials are not logged.
console.log(JSON.stringify({ status: result.report.status, decision: result.report.reconstructedDecision, reportDigest: result.report.reportDigest, findings: result.report.findings.map(f => f.code) }));
