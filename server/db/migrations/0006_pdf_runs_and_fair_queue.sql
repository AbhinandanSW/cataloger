CREATE TABLE "pdf_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"publication_id" text NOT NULL,
	"source_id" text NOT NULL,
	"mode" text NOT NULL,
	"insert_after" integer,
	"detect" jsonb NOT NULL,
	"pages" jsonb NOT NULL,
	"kept_pages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_page_count" integer NOT NULL,
	"chunks_total" integer NOT NULL,
	"chunks_done" integer DEFAULT 0 NOT NULL,
	"done_chunks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'converting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "jobs_pick_idx";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "workspace_id" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "priority" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "current_pdf_run_id" text;--> statement-breakpoint
ALTER TABLE "pdf_runs" ADD CONSTRAINT "pdf_runs_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pdf_runs_publication_idx" ON "pdf_runs" USING btree ("publication_id");--> statement-breakpoint
CREATE INDEX "jobs_claim_idx" ON "jobs" USING btree ("status","priority","run_at");--> statement-breakpoint
CREATE INDEX "jobs_workspace_status_idx" ON "jobs" USING btree ("workspace_id","status");