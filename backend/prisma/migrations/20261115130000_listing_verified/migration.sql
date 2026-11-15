-- Offers checked by a model are verified; offers matched only by rules (bulk collection without AI) are not.
ALTER TABLE "listings" ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT true;
