-- The monitored product a seller's product is compared with, and whether the seller chose it.
ALTER TABLE "products" ADD COLUMN "benchmark_id" TEXT;
ALTER TABLE "products" ADD COLUMN "benchmark_chosen" BOOLEAN NOT NULL DEFAULT false;
