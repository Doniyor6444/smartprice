-- Which cost template a product follows, and which of its questions are settled.
ALTER TABLE "products" ADD COLUMN "cost_template" TEXT,
ADD COLUMN "answered_components" TEXT[] DEFAULT ARRAY[]::TEXT[];
