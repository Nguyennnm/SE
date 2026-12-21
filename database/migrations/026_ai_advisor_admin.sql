BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_action_receipts (
    conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    action_id UUID NOT NULL,
    decision TEXT NOT NULL CHECK (decision IN ('confirm','cancel')),
    result JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, action_id)
);

CREATE TABLE IF NOT EXISTS public.rag_source_entries (
    source_id BIGINT NOT NULL REFERENCES public.rag_sources(id) ON DELETE CASCADE,
    document_key TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    PRIMARY KEY (source_id, document_key)
);

CREATE TABLE IF NOT EXISTS public.rag_index_failures (
    source_id BIGINT NOT NULL REFERENCES public.rag_sources(id) ON DELETE CASCADE,
    document_key TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    embedding_model TEXT NOT NULL,
    PRIMARY KEY (source_id, document_key)
);

CREATE TABLE IF NOT EXISTS public.rag_index_jobs (
    id UUID PRIMARY KEY,
    source_id BIGINT NOT NULL REFERENCES public.rag_sources(id) ON DELETE CASCADE,
    requested_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (kind IN ('reindex','validate')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed')),
    progress JSONB,
    result JSONB,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_rag_index_jobs_open
    ON public.rag_index_jobs (source_id, kind) WHERE status IN ('pending','running');
CREATE INDEX IF NOT EXISTS idx_rag_index_jobs_queue ON public.rag_index_jobs (status, created_at);

ALTER TABLE public.ai_action_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_source_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_index_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_index_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_action_receipts, public.rag_source_entries, public.rag_index_failures, public.rag_index_jobs FROM PUBLIC;

DO $permissions$
DECLARE api_role TEXT;
BEGIN
    FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.ai_action_receipts, public.rag_source_entries, public.rag_index_failures, public.rag_index_jobs FROM %I', api_role);
    END LOOP;
END;
$permissions$;

INSERT INTO public.permissions (code, name, group_name)
VALUES ('ai:manage', 'Quản trị nguồn kiến thức AI', 'Quản trị')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code)
VALUES ('admin', 'ai:manage')
ON CONFLICT DO NOTHING;

COMMIT;
