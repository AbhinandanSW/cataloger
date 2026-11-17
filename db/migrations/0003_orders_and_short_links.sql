CREATE TABLE "checkout_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"publication_id" text NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"token_hash" text,
	"token_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkout_codes_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"workspace_id" text NOT NULL,
	"publication_id" text,
	"publication_name" text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"phone" text,
	"note" text,
	"items" jsonb NOT NULL,
	"currency" text NOT NULL,
	"total" double precision NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"external_id" text,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "alias" text;--> statement-breakpoint
ALTER TABLE "checkout_codes" ADD CONSTRAINT "checkout_codes_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkout_codes_email_idx" ON "checkout_codes" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "orders_workspace_time_idx" ON "orders" USING btree ("workspace_id","created_at");--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_alias_unique" UNIQUE("alias");