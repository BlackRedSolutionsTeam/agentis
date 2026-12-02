CREATE TABLE "community_listings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workflow_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"shared" boolean DEFAULT true NOT NULL,
	"shared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unshared_at" timestamp with time zone,
	"star_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_listings_workflow_id_unique" UNIQUE("workflow_id"),
	CONSTRAINT "community_listings_star_count" CHECK ("community_listings"."star_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "community_stars" (
	"listing_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_stars_pk" PRIMARY KEY("listing_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "workflows" DROP CONSTRAINT "workflows_last_edit_source";--> statement-breakpoint
ALTER TABLE "workflows" ADD COLUMN "source_listing_id" uuid;--> statement-breakpoint
ALTER TABLE "workflows" ADD COLUMN "source_revision" integer;--> statement-breakpoint
ALTER TABLE "community_listings" ADD CONSTRAINT "community_listings_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_listings" ADD CONSTRAINT "community_listings_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_stars" ADD CONSTRAINT "community_stars_listing_id_community_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."community_listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_stars" ADD CONSTRAINT "community_stars_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_listings_shared_stars_idx" ON "community_listings" USING btree ("shared","star_count" DESC NULLS LAST,"shared_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "community_stars_user_idx" ON "community_stars" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_source_listing_id_community_listings_id_fk" FOREIGN KEY ("source_listing_id") REFERENCES "public"."community_listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workflows_owner_source_idx" ON "workflows" USING btree ("owner_id","source_listing_id") WHERE "workflows"."deleted_at" is null and "workflows"."source_listing_id" is not null;--> statement-breakpoint
CREATE INDEX "workflows_source_listing_idx" ON "workflows" USING btree ("source_listing_id") WHERE "workflows"."source_listing_id" is not null;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_last_edit_source" CHECK ("workflows"."last_edit_source" in ('web', 'mcp', 'import', 'community'));