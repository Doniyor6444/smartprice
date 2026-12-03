-- CreateTable
CREATE TABLE "monitored_products" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name_uz" TEXT NOT NULL,
    "name_cyrl" TEXT NOT NULL,
    "name_ru" TEXT NOT NULL,
    "unit_uz" TEXT NOT NULL,
    "unit_cyrl" TEXT NOT NULL,
    "unit_ru" TEXT NOT NULL,
    "cost_template" TEXT NOT NULL,
    "price_basis" TEXT,
    "base_price" BIGINT NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "monitored_products_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "monitored_sellers" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stir" TEXT,
    "region" TEXT NOT NULL,
    "market" TEXT,
    CONSTRAINT "monitored_sellers_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "monitored_prices" (
    "product_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "price" BIGINT NOT NULL,
    "unit_cost" BIGINT NOT NULL,
    "volume" INTEGER NOT NULL,
    CONSTRAINT "monitored_prices_pkey" PRIMARY KEY ("product_id","seller_id","month")
);
-- CreateTable
CREATE TABLE "monitored_official_prices" (
    "product_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "price" BIGINT NOT NULL,
    "basis" TEXT NOT NULL,
    CONSTRAINT "monitored_official_prices_pkey" PRIMARY KEY ("product_id","month")
);
-- CreateIndex
CREATE INDEX "monitored_products_category_idx" ON "monitored_products"("category");
-- CreateIndex
CREATE UNIQUE INDEX "monitored_sellers_stir_key" ON "monitored_sellers"("stir");
-- CreateIndex
CREATE INDEX "monitored_sellers_kind_idx" ON "monitored_sellers"("kind");
-- CreateIndex
CREATE INDEX "monitored_prices_seller_id_month_idx" ON "monitored_prices"("seller_id", "month");
-- CreateIndex
CREATE INDEX "monitored_prices_month_idx" ON "monitored_prices"("month");
-- AddForeignKey
ALTER TABLE "monitored_prices" ADD CONSTRAINT "monitored_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "monitored_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "monitored_prices" ADD CONSTRAINT "monitored_prices_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "monitored_sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "monitored_official_prices" ADD CONSTRAINT "monitored_official_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "monitored_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
