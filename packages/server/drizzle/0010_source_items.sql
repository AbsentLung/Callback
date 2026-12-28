CREATE TABLE "source_items" (
	"sourceId" integer NOT NULL,
	"itemId" text NOT NULL,
	"seenAt" timestamp with time zone NOT NULL,
	CONSTRAINT "source_items_sourceId_itemId_pk" PRIMARY KEY("sourceId","itemId")
);
--> statement-breakpoint
ALTER TABLE "source_items" ADD CONSTRAINT "source_items_sourceId_sources_id_fk" FOREIGN KEY ("sourceId") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;