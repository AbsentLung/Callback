CREATE TABLE "company_markets" (
	"companyId" integer NOT NULL,
	"marketId" integer NOT NULL,
	CONSTRAINT "company_markets_companyId_marketId_pk" PRIMARY KEY("companyId","marketId")
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "detailsCheckedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_markets" ADD CONSTRAINT "company_markets_companyId_companies_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_markets" ADD CONSTRAINT "company_markets_marketId_markets_id_fk" FOREIGN KEY ("marketId") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_markets_marketId_index" ON "company_markets" USING btree ("marketId");