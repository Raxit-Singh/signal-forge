-- The Free plan still described the product by its old name.
update public.plans set description = 'For trying Heardex.', updated_at = now()
 where id = 'free' and description = 'For testing and evaluating SignalForge.';
