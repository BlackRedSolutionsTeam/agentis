CREATE TABLE "workflow_revisions" (
	"workflow_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"revision" integer NOT NULL,
	"document" jsonb NOT NULL,
	"document_version" smallint NOT NULL,
	"source" text NOT NULL,
	"client_name" text,
	"summary" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_revisions_workflow_id_revision_pk" PRIMARY KEY("workflow_id","revision"),
	CONSTRAINT "workflow_revisions_revision_positive" CHECK ("workflow_revisions"."revision" >= 1),
	CONSTRAINT "workflow_revisions_summary_length" CHECK (char_length("workflow_revisions"."summary") <= 300)
);
--> statement-breakpoint
ALTER TABLE "workflow_revisions" ADD CONSTRAINT "workflow_revisions_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_revisions" ADD CONSTRAINT "workflow_revisions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;