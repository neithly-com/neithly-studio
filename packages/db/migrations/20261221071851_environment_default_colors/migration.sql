-- The fixed environments take the colours and icons of docs/dev/interface.md (#467), where they
-- still hold the defaults a project was made with: a colour or icon chosen in the settings stays.
UPDATE "environments" SET "icon" = 'laptop' WHERE "slug" = 'local' AND "icon" IS NULL;--> statement-breakpoint
UPDATE "environments" SET "color" = 'blue' WHERE "slug" = 'dev' AND "color" = 'teal';--> statement-breakpoint
UPDATE "environments" SET "icon" = 'code' WHERE "slug" = 'dev' AND "icon" IS NULL;--> statement-breakpoint
UPDATE "environments" SET "color" = 'amber' WHERE "slug" = 'staging' AND "color" = 'slate';--> statement-breakpoint
UPDATE "environments" SET "icon" = 'flask-conical' WHERE "slug" = 'staging' AND "icon" IS NULL;--> statement-breakpoint
UPDATE "environments" SET "color" = 'pink' WHERE "slug" = 'production' AND "color" IS NULL;--> statement-breakpoint
UPDATE "environments" SET "icon" = 'rocket' WHERE "slug" = 'production' AND "icon" IS NULL;
