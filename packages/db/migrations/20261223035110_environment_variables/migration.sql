CREATE TABLE "environment_variables" (
	"environment_id" uuid,
	"name" text,
	"value" text NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "environment_variables_pkey" PRIMARY KEY("environment_id","name")
);
--> statement-breakpoint
ALTER TABLE "environment_variables" ADD CONSTRAINT "environment_variables_environment_id_environments_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE;