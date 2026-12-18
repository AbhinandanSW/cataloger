import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/server/db/client";
import { enqueue_job } from "@/server/services/jobs";
import { claim_next_job, complete_job, fail_job, heartbeat, recover_stale_jobs, type ClaimedJob } from "@/worker/queue";

/** Makes a running job look like its worker stopped renewing the lease 5 minutes ago. */
const stall = (id: string) => db.execute(sql`UPDATE jobs SET locked_at = now() - interval '5 minutes' WHERE id = ${id}`);
const job_row = async (id: string) => (await db.select().from(schema.jobs).where(eq(schema.jobs.id, id)))[0];

describe("job queue leases", () => {
  it("renews the lease, requeues a stalled job, and ignores the old attempt", async () => {
    await enqueue_job("feed.sync", { test: "lease" });
    const first = (await claim_next_job())!;
    expect(first.attempts).toBe(1);
    expect(await heartbeat(first)).toBe(true);

    // A live lease is not touched; a stalled one goes back to the queue.
    expect(await recover_stale_jobs()).toBe(0);
    await stall(first.id);
    expect(await recover_stale_jobs()).toBe(1);
    expect((await job_row(first.id)).status).toBe("queued");

    const second = (await claim_next_job())!;
    expect(second.id).toBe(first.id);
    expect(second.attempts).toBe(2);

    // The first attempt wakes up: it has lost the lease and can change nothing.
    expect(await heartbeat(first)).toBe(false);
    expect(await complete_job(first, { from: "first" })).toBe(false);
    await fail_job(first, new Error("late failure"));
    expect((await job_row(first.id)).status).toBe("running");

    expect(await complete_job(second, { from: "second" })).toBe(true);
    const done = await job_row(first.id);
    expect(done.status).toBe("done");
    expect(done.result).toEqual({ from: "second" });
  });

  it("gives up on a job whose worker keeps stopping, and fails its PDF", async () => {
    const [ws] = await db.insert(schema.workspaces).values({ name: "Queue Co", slug: "queue-co", ownerId: await any_user() }).returning();
    const [pub] = await db
      .insert(schema.publications)
      .values({ workspaceId: ws.id, name: "Crashy", slug: "crashy", processingStatus: "processing", createdBy: ws.ownerId })
      .returning();
    await enqueue_job("pdf.process", { publicationId: pub.id }, { maxAttempts: 1 });
    const job = (await claim_next_job())!;
    await stall(job.id);

    expect(await recover_stale_jobs()).toBe(0); // no attempts left: failed, not requeued
    expect((await job_row(job.id)).status).toBe("failed");
    const [after] = await db.select().from(schema.publications).where(eq(schema.publications.id, pub.id));
    expect(after.processingStatus).toBe("failed");
    expect(after.processingError).toMatch(/stopped several times/);
  });
});

describe("fair claiming", () => {
  it("runs higher priority first, then oldest, and caps running jobs per workspace", async () => {
    // Leave nothing from earlier tests in the way.
    await db.execute(sql`UPDATE jobs SET status = 'done' WHERE status IN ('queued', 'running')`);
    const ws_a = crypto.randomUUID();
    const ws_b = crypto.randomUUID();
    const label = (job: ClaimedJob | null) => (job ? String(job.payload.label) : null);

    // Workspace A queues three bulk-ish chunks first; B queues one later; a feed sync is interactive.
    for (const n of [1, 2, 3]) await enqueue_job("pdf.chunk", { label: `a${n}` }, { workspaceId: ws_a });
    await enqueue_job("pdf.chunk", { label: "b1" }, { workspaceId: ws_b });
    await enqueue_job("feed.sync", { label: "sync" }, { workspaceId: ws_b }); // interactive by default

    const first = await claim_next_job();
    expect(label(first)).toBe("sync"); // priority 0 before older priority-1 jobs
    expect(label(await claim_next_job())).toBe("a1");
    // a2 is older than b1, so A takes its second slot; with 2 running, A is capped and b1 goes next.
    expect(label(await claim_next_job())).toBe("a2");
    await complete_job(first!);
    expect(label(await claim_next_job())).toBe("b1");
    expect(await claim_next_job()).toBeNull(); // only a3 is left, and A is at its cap
  });
});

async function any_user(): Promise<string> {
  const [user] = await db.insert(schema.users).values({ email: `queue-${crypto.randomUUID()}@test.local`, name: "Queue", passwordHash: "x" }).returning();
  return user.id;
}
