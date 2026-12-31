/**
 * The job queue at a glance: `npm run jobs` (add `-- --watch` to refresh every second).
 *
 * Reads the database file directly, read-only, so it works while the app runs: counts by status
 * and type, then every queued or running job with its workspace, PDF progress, time and
 * attempts, plus failures of the last hour.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const file = process.env.DB_FILE || path.join("local", "app.db");
const watch = process.argv.includes("--watch");

type Job = {
  type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  since: number | null;
  last_error: string | null;
  workspace: string | null;
  publication: string | null;
  chunks_done: number | null;
  chunks_total: number | null;
};

function duration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m${seconds % 60}s` : `${seconds}s`;
}

function render(db: DatabaseSync): string {
  const now = Date.now();
  const counts = db.prepare("SELECT status, type, count(*) AS n FROM jobs GROUP BY status, type ORDER BY type").all() as { status: string; type: string; n: number }[];
  const jobs = db
    .prepare(
      `SELECT j.type, j.status, j.attempts, j.max_attempts, j.last_error,
              CASE j.status WHEN 'running' THEN j.locked_at WHEN 'queued' THEN j.run_at ELSE j.updated_at END AS since,
              w.slug AS workspace, p.name AS publication, r.chunks_done, r.chunks_total
         FROM jobs j
         LEFT JOIN publications p ON p.id = j.payload->>'publicationId'
         LEFT JOIN workspaces w ON w.id = coalesce(j.workspace_id, p.workspace_id)
         LEFT JOIN pdf_runs r ON r.id = j.payload->>'runId'
        WHERE j.status IN ('queued', 'running') OR (j.status = 'failed' AND j.updated_at > ?)
        ORDER BY j.status DESC, j.priority, j.run_at LIMIT 60`,
    )
    .all(now - 3600_000) as unknown as Job[];

  const lines = [`Jobs · ${new Date(now).toLocaleTimeString()} · ${file}`, ""];
  for (const status of ["running", "queued", "failed", "done"]) {
    const of_status = counts.filter((c) => c.status === status).map((c) => `${c.type} ${c.n}`);
    lines.push(`  ${status.padEnd(8)} ${of_status.join(", ") || "-"}`);
  }
  lines.push("");
  if (jobs.length === 0) return [...lines, "  Nothing queued or running."].join("\n");

  lines.push(`  ${"status".padEnd(8)} ${"type".padEnd(16)} ${"workspace".padEnd(16)} ${"publication".padEnd(26)} ${"parts".padEnd(9)} ${"time".padEnd(8)} try`);
  for (const j of jobs) {
    const parts = j.chunks_total ? `${j.chunks_done}/${j.chunks_total}` : "";
    lines.push(
      `  ${j.status.padEnd(8)} ${j.type.padEnd(16)} ${(j.workspace ?? "").slice(0, 16).padEnd(16)} ${(j.publication ?? "").slice(0, 26).padEnd(26)} ${parts.padEnd(9)} ${(j.since ? duration(now - j.since) : "").padEnd(8)} ${j.attempts}/${j.max_attempts}`,
    );
    if (j.last_error) lines.push(`           ↳ ${j.last_error.slice(0, 120)}`);
  }
  return lines.join("\n");
}

async function main() {
  if (!existsSync(file)) throw new Error(`There is no database at ${file} yet. Start the app once with npm run dev.`);
  const db = new DatabaseSync(file, { readOnly: true, timeout: 2000 });
  do {
    const text = render(db);
    console.log(watch ? `\x1b[2J\x1b[H${text}` : text);
    if (watch) await new Promise((resolve) => setTimeout(resolve, 1000));
  } while (watch);
  db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
