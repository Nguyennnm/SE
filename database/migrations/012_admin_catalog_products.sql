-- UC11: manually entered models may not have a source URL.
ALTER TABLE public.products ALTER COLUMN official_source_url DROP NOT NULL;
