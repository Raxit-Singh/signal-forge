-- Free plan gets a small AI allowance: 1M tokens a month, enough to sort its 500 mentions.
-- Worst case about $0.76 per Free account a month, inside the operator's global AI budget.
-- feedback_intelligence only decides whether the pricing page lists AI sorting for the plan.
update public.plans
   set monthly_ai_token_budget = 1000000,
       features = features || '{"feedback_intelligence": true}'::jsonb,
       updated_at = now()
 where id = 'free';
