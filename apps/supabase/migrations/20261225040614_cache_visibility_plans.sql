-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION private.group_share (
  p_a uuid,
  p_b uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return exists (
    select 1 from public.group_members a
    join public.group_members b on b.group_id = a.group_id
    where a.user_id = p_a and b.user_id = p_b
  ) and not exists (
    select 1 from public.blocked_authors x
    where (x.user_id = p_a and x.author_id = p_b) or (x.user_id = p_b and x.author_id = p_a)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.social_can_view_post (
  p_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return (select auth.uid()) is not null and exists (
    select 1 from public.social_posts p where p.id = p_id and (
      p.author_id = (select auth.uid()) or (
        p.review_status = 'approved' and not p.quarantined
        and private.social_can_view_profile(p.author_id)
        and (p.audience = 'public' or exists (select 1 from public.social_follows f
          where f.follower_id = (select auth.uid()) and f.followed_id = p.author_id))
        and not exists (select 1 from public.social_reports r
          where r.kind = 'post' and r.content_id = p.id
            and r.reporter_id = (select auth.uid()))
      )
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.social_can_view_profile (
  p_user uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return (select auth.uid()) is not null and exists (
    select 1 from public.profiles p where p.id = p_user and (
      p.id = (select auth.uid()) or (
        p.review_status = 'approved' and not p.quarantined
        and not private.social_pair_blocked(p.id)
        and not exists (select 1 from public.social_reports r
          where r.kind = 'profile' and r.content_id = p.id
            and r.reporter_id = (select auth.uid()))
      )
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.social_pair_blocked (
  p_other uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return exists (
    select 1 from public.blocked_authors b
    where (b.user_id = (select auth.uid()) and b.author_id = p_other)
       or (b.author_id = (select auth.uid()) and b.user_id = p_other)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_entitled (
  p_user uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return exists (
    select 1
      from public.subscriptions s
     where s.user_id = p_user
       and s.status in ('trial', 'active')
       and (s.current_period_end is null or s.current_period_end > now())
  );
end;
$function$;