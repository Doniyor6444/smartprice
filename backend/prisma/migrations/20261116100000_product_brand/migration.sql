-- Brand the seller named for the product; offers of other brands are then not its market.
ALTER TABLE "products" ADD COLUMN "brand" TEXT;
