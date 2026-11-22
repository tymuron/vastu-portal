-- Store optional funnel UTM tags alongside each checkout in lava_invoices so
-- paid purchases (joined on contract_id) can be attributed by utm_campaign.
--
-- Applies to both /buy (Lava contract_id) and GetCourse installment orders
-- (contract_id = 'gk-<number>'), which are recorded here when they carry tags.

alter table public.lava_invoices
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text;

notify pgrst, 'reload schema';
