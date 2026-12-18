/**
 * The job queue at a glance: `npm run jobs` (add `-- --watch` to refresh every second).
 *
 * Asks the running app (GET /api/internal/admin/jobs, signed in as the demo platform admin):
 * counts by status and type, then every queued or running job with its workspace, PDF
 * progress, running time and attempts, plus failures of the last hour and the app's memory.
 */
import type { JobsStatusResponse } from "@/types/api";
import { DEMO_LOGIN, LocalApi, app_url } from "./local_api";

const watch = process.argv.includes("--watch");

function render(status: JobsStatusResponse): string {
  const lines: string[] = [];
  const time = new Date(status.time).toLocaleTimeString();
  const { rssMb, peakRssMb, heapMb } = status.memory;
  lines.push(`Jobs · ${time} · app memory ${rssMb} MB (peak ${peakRssMb} MB, heap ${heapMb} MB)`, "");

  const by_status = new Map<string, string[]>();
  for (const c of status.counts) by_status.set(c.status, [...(by_status.get(c.status) ?? []), `${c.type} ${c.n}`]);
  for (const s of ["running", "queued", "failed", "done"]) lines.push(`  ${s.padEnd(8)} ${(by_status.get(s) ?? ["-"]).join(", ")}`);

  lines.push("");
  if (status.jobs.length === 0) lines.push("  Nothing queued or running.");
  else {
    lines.push(`  ${"status".padEnd(8)} ${"type".padEnd(14)} ${"workspace".padEnd(16)} ${"publication".padEnd(26)} ${"pages".padEnd(11)} ${"time".padEnd(7)} try`);
    for (const j of status.jobs) {
      const pages = j.pageCount ? `${j.pagesDone ?? 0}/${j.pageCount}` : "";
      const secs = j.seconds == null ? "" : j.seconds >= 60 ? `${Math.floor(j.seconds / 60)}m${j.seconds % 60}s` : `${j.seconds}s`;
      lines.push(
        `  ${j.status.padEnd(8)} ${j.type.padEnd(14)} ${(j.workspace ?? "").slice(0, 16).padEnd(16)} ${(j.publication ?? "").slice(0, 26).padEnd(26)} ${pages.padEnd(11)} ${secs.padEnd(7)} ${j.attempts}/${j.maxAttempts}`,
      );
      if (j.lastError) lines.push(`           ↳ ${j.lastError.slice(0, 120)}`);
    }
  }
  return lines.join("\n");
}

async function main() {
  const api = new LocalApi(app_url());
  await api.log_in(DEMO_LOGIN.email, DEMO_LOGIN.password);
  do {
    const status = await api.get<JobsStatusResponse>("/admin/jobs");
    if (watch) process.stdout.write("\x1b[2J\x1b[H");
    console.log(render(status));
    if (watch) await new Promise((r) => setTimeout(r, 1000));
  } while (watch);
}

main().catch((err) => {
  console.error(err instanceof Error && err.message.includes("fetch failed") ? `The app is not running at ${app_url()} (start it with npm run dev:local).` : err);
  process.exit(1);
});
