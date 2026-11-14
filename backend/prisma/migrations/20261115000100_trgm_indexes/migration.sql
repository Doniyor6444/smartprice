-- pg_trgm must already be installed in the database (needs a privileged role once):
--   CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS listings_product_key_trgm ON listings USING gin (product_key gin_trgm_ops);
CREATE INDEX IF NOT EXISTS listings_title_trgm ON listings USING gin (title gin_trgm_ops);
