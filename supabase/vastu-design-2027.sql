-- «Васту-дизайн», second stream, start 17 April 2027: two course rows + Lava offer mapping.
-- PRODUCTION WRITE: Tymur's yes first. Run in the Supabase SQL Editor. Idempotent.
-- Adds rows only; the 2026 stream is not touched.
--   Основной 55 000 ₽: cabinet for 6 months from the start (as in 2026).
--   Наставничество 175 000 ₽: 12 months. Its Lava PRODUCT 34229951-… stays mapped to 2026, so only the OFFER id is mapped here.
--   Бронь 10 000 ₽: cabinet until the start (access_months 0). After the full payment grant «Основной» on /grant,
--   or the buyer pays through /buy/95dc8c4d-…: the later date wins.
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
  ('vastu-design-2027',     '95dc8c4d-a70b-4a82-abb7-2231666701e7',  6,  55000),
  ('vastu-design-2027',     'd6a1aacb-974b-411c-8cee-3d353a44c852', 12, 175000),
  ('vastu-design-2027-pro', 'd6a1aacb-974b-411c-8cee-3d353a44c852', 12, 175000)
) as o(slug, offer, months, price)
join public.courses c on c.slug = o.slug
on conflict (course_id, lava_offer_id) do nothing;

commit;

select c.slug, c.starts_at, o.lava_offer_id, o.access_months, o.access_from, o.price_rub
from public.courses c join public.course_offers o on o.course_id = c.id
where c.slug like 'vastu-design-2027%' order by 1, 4;
