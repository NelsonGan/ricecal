-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION private.skip_dismissed_activity()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  -- Typed in by hand: no store re-reads it, so there is nothing to skip, and
  -- two activities that start together are two activities.
  if new.provider::text = 'manual' then
    return new;
  end if;
  if exists (
    select 1 from public.activity_sessions a
    where a.user_id = new.user_id and a.provider = new.provider and a.external_id = new.external_id
  ) then
    return new;
  end if;
  if exists (
    select 1 from public.activity_sessions a
    where a.user_id = new.user_id and a.provider = new.provider
      and a.started_at = new.started_at and a.kind = new.kind
      and a.source_name is not distinct from new.source_name
  ) then
    return null;
  end if;
  if private.activity_dismissed(new.user_id, new.provider, new.external_id,
                                new.started_at, new.kind, new.source_name) then
    return null;
  end if;
  return new;
end;
$function$;

ALTER TYPE public.health_provider ADD VALUE 'manual' AFTER 'demo';
