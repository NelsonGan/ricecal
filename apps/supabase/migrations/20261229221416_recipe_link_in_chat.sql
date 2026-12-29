-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE FUNCTION private.group_recipe_link_changed()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform private.group_chat_broadcast(m.group_id, 'reacted', jsonb_agg(m.id))
  from public.group_messages m where m.recipe_id = new.id group by m.group_id;
  return null;
end;
$function$;

CREATE TRIGGER group_recipe_link_changed
  AFTER UPDATE ON public.recipes
  FOR EACH ROW
  WHEN (new.share_slug IS DISTINCT FROM old.share_slug)
  EXECUTE FUNCTION private.group_recipe_link_changed();

-- db diff does not emit the revoke that removes CREATE FUNCTION's PUBLIC grant.
REVOKE EXECUTE ON FUNCTION private.group_recipe_link_changed() FROM public, anon, authenticated;
