-- «Васту-дизайн», second stream, start 17 April 2027: two course rows + Lava mapping.
-- PRODUCTION WRITE: Tymur's yes first. Run in the Supabase SQL Editor. Idempotent.
-- Adds rows only; the 2026 stream is not touched.
--   Бронь 10 000 ₽: cabinet until the start (access_months 0). After the full payment grant «Основной» on /grant,
--   or the buyer pays through a /buy link: the later date wins.
--   Основной 55 000 ₽ (until 8 January 2027) and 75 000 ₽ (from 9 January): cabinet for 6 months from the start (as in 2026).
--   Наставничество 175 000 ₽: 12 months. The old Lava product 34229951 and its offer d6a1aacb map to the 2026 stream,
--   so a 2027 buyer would land in both streams. That is why 2027 has its own product (31 December 2026).
-- Both ids of each Lava page are mapped, the offer and the product, as for 2026.
-- Buy links: https://lk.annaromeovastu.com/buy/<offer id> (never app.lava.top: no webhook, no letter).

begin;

insert into public.courses (slug, title, description, is_active, order_index, starts_at, access_duration_months)
values
  ('vastu-design-2027', 'Васту-дизайн · Апрель 2027', 'Второй поток курса «Васту-дизайн». Старт 17 апреля 2027.', true, 21, '2027-04-17 00:00:00+03', 6),
  ('vastu-design-2027-pro', 'Васту-дизайн · Наставничество · Апрель 2027', 'Тариф «Наставничество», второй поток. Старт 17 апреля 2027.', true, 22, '2027-04-17 00:00:00+03', 12)
on conflict (slug) do nothing;

insert into public.course_offers (course_id, lava_offer_id, access_months, access_from, price_rub)
select c.id, o.offer, o.months, 'course_start', o.price
from (values
  ('vastu-design-2027',     '7785b6c1-1905-438b-b833-48d47bbffd7e',  0,  10000),
  ('vastu-design-2027',     '0958967c-655f-4feb-9312-871b04f4c5ec',  0,  10000),
  ('vastu-design-2027',     '95dc8c4d-a70b-4a82-abb7-2231666701e7',  6,  55000),
  ('vastu-design-2027',     '608cdf43-4892-45e4-95d1-a4fb389d1bad',  6,  55000),
  ('vastu-design-2027',     '263622eb-8fe4-44fc-a057-962059acf304',  6,  75000),
  ('vastu-design-2027',     '37b72334-59fd-409b-97a2-1d18969071f9',  6,  75000),
  ('vastu-design-2027',     'cf1227f1-22cb-43d5-be62-19158e306f51', 12, 175000),
  ('vastu-design-2027',     'b58fba72-361e-4314-92f6-21a856630ba7', 12, 175000),
  ('vastu-design-2027-pro', 'cf1227f1-22cb-43d5-be62-19158e306f51', 12, 175000),
  ('vastu-design-2027-pro', 'b58fba72-361e-4314-92f6-21a856630ba7', 12, 175000)
) as o(slug, offer, months, price)
join public.courses c on c.slug = o.slug
on conflict (course_id, lava_offer_id) do nothing;

commit;

-- Every id above must lead to the 2027 rows only: 10 rows, no other slug.
select c.slug, c.starts_at, o.lava_offer_id, o.access_months, o.access_from, o.price_rub
from public.course_offers o join public.courses c on c.id = o.course_id
where o.lava_offer_id in (select x.lava_offer_id from public.course_offers x join public.courses y on y.id = x.course_id where y.slug like 'vastu-design-2027%')
order by 1, 4, 3;
