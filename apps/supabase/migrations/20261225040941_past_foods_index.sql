-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

CREATE INDEX food_logs_user_logged_idx ON public.food_logs (user_id, logged_at DESC);