BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

DO $$
DECLARE
    vector_schema NAME;
BEGIN
    SELECT n.nspname INTO vector_schema
    FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'vector';

    IF vector_schema IS DISTINCT FROM 'extensions' THEN
        RAISE EXCEPTION 'Expected pgvector in schema extensions, found %', vector_schema
            USING HINT = 'Qualify the vector type with the installed schema before applying this migration.';
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.rag_sources (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_key TEXT NOT NULL UNIQUE,
    source_type TEXT NOT NULL
        CHECK (source_type IN ('catalog', 'faq', 'policy')),
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_indexed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rag_documents (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id BIGINT NOT NULL
        REFERENCES public.rag_sources(id) ON DELETE CASCADE,
    variant_id BIGINT
        REFERENCES public.product_variants(id) ON DELETE CASCADE,
    document_key TEXT NOT NULL,
    document_type TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    content_hash TEXT NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding extensions.vector(1536) NOT NULL,
    fts TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('pg_catalog.simple'::regconfig, title || ' ' || content)
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (source_id, document_key)
);

CREATE INDEX IF NOT EXISTS idx_rag_documents_fts
    ON public.rag_documents USING GIN (fts);

CREATE INDEX IF NOT EXISTS idx_rag_documents_variant
    ON public.rag_documents (variant_id);

ALTER TABLE public.rag_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_documents ENABLE ROW LEVEL SECURITY;

INSERT INTO public.rag_sources (source_key, source_type, name)
VALUES ('product_catalog', 'catalog', 'Product Catalog')
ON CONFLICT (source_key) DO NOTHING;

COMMIT;
