-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

CREATE TABLE public.hosted_prompt_cache (
  name       text                     NOT NULL,
  version    integer                  NOT NULL,
  template   text                     NOT NULL,
  fetched_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.hosted_prompt_cache
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.hosted_prompt_cache
  ADD CONSTRAINT hosted_prompt_cache_pkey PRIMARY KEY (name);

GRANT INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.hosted_prompt_cache TO service_role;

CREATE POLICY "Server only" ON public.hosted_prompt_cache
  AS RESTRICTIVE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Hand-written: `db diff` does not carry the revokes that shaped the table
-- (README, "Things a diff cannot see"). It is the edge functions' alone.
revoke all on public.hosted_prompt_cache from public, anon, authenticated;
