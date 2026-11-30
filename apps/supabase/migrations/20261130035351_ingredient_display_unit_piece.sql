-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

ALTER TABLE public.food_log_ingredients
  DROP CONSTRAINT food_log_ingredients_display_unit_check;

ALTER TABLE public.food_log_ingredients
  ADD CONSTRAINT food_log_ingredients_display_unit_check
    CHECK (display_unit = ANY (ARRAY['g'::text, 'kg'::text, 'oz'::text, 'lb'::text, 'ml'::text, 'l'::text, 'tsp'::text, 'tbsp'::text, 'cup'::text, 'floz'::text, 'piece'::text]));