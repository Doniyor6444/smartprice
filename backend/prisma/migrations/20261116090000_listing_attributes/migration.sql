-- What exactly is offered: brand, new or used, and the variant (model, size, volume) as the offer states it.
ALTER TABLE "listings" ADD COLUMN "brand" TEXT;
ALTER TABLE "listings" ADD COLUMN "condition" TEXT;
ALTER TABLE "listings" ADD COLUMN "details" TEXT;
