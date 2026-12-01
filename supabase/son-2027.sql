-- Практикум «Сон. Васту. Дизайн» (3–12 января 2027, 9 900 ₽; name: Elena, «Тех часть» 1 Dec 2026 08:00): course row + Lava offer mapping.
--
-- How to use (production write: Tymur's yes first):
--   1. Lava ids filled in: offer 6b645982-0294-4646-8929-530c8686c0e3, product 0b3e6d12-51fc-4dc1-b355-0be4fe04e338 (checked via /api/lava/offer: 9 900 RUB).
--   2. Replace 1 with the agreed access term (months from the start, 3 January 2027).
--   3. Run in the Supabase SQL Editor. Idempotent: safe to re-run.
-- Code side (fulfilment.js): COURSE_WELCOME['son-2027'] with the channel and chat invite links,
-- and the GRANT_TIERS entry 'son' (lavaId 6b645982-…) for manual grants on /grant.
-- Buy link for the landing and posts: https://lk.annaromeovastu.com/buy/6b645982-0294-4646-8929-530c8686c0e3
-- (never app.lava.top/products/…: storefront purchases send no webhook, see fulfilment.js).

insert into public.courses (slug, title, description, is_active, order_index, starts_at, access_duration_months)
values (
  'son-2027',
  'Сон. Васту. Дизайн',
  'Спальня и сон по Васту: урок Анны, Васту-карта вашей спальни и неделя практики с Анной в чате. 3–12 января 2027.',
  true,
  20,
  '2027-01-03 00:00:00+03',
  1
)
on conflict (slug) do update
  set title = excluded.title,
      description = excluded.description,
      starts_at = excluded.starts_at,
      access_duration_months = excluded.access_duration_months;

-- Two rows, as for «Васту для бизнеса»: the offer id (purchases through /buy/<offer> carry it via
-- lava_invoices) and the product id (a webhook without an invoice row maps by product.id).
insert into public.course_offers (course_id, lava_offer_id, access_months, access_from, price_rub)
values
  ((select id from public.courses where slug = 'son-2027'), '6b645982-0294-4646-8929-530c8686c0e3', 1, 'course_start', 9900),
  ((select id from public.courses where slug = 'son-2027'), '0b3e6d12-51fc-4dc1-b355-0be4fe04e338', 1, 'course_start', 9900)
on conflict (course_id, lava_offer_id) do update
  set access_months = excluded.access_months,
      access_from = excluded.access_from,
      price_rub = excluded.price_rub;

select c.slug, c.title, c.starts_at, o.lava_offer_id, o.access_months, o.access_from
from public.courses c join public.course_offers o on o.course_id = c.id
where c.slug = 'son-2027';
