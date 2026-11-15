CREATE TABLE "reference_prices" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "category" TEXT,
    "unit" TEXT,
    "region" TEXT NOT NULL DEFAULT '',
    "price" BIGINT NOT NULL,
    "observed_on" DATE NOT NULL,
    "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reference_prices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "exchange_rates" (
    "currency" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("currency","date")
);

CREATE UNIQUE INDEX "reference_prices_source_item_code_region_observed_on_key" ON "reference_prices"("source", "item_code", "region", "observed_on");

-- Not expressible in the Prisma schema; pg_trgm is already required by the listings indexes.
CREATE INDEX IF NOT EXISTS reference_prices_name_key_trgm ON reference_prices USING gin (name_key gin_trgm_ops);
