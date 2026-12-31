import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWelcomeEmail, welcomeContent, computeExpiresAt, availableGrantTiers, resolveGrantTier, getcourseTier } from '../fulfilment.js';

const start = '2027-04-16T21:00:00.000Z';
const course = { slug: 'vastu-design-2027', title: 'x', starts_at: start, access_duration_months: 6 };
const now = '2026-12-30T15:00:00.000Z';

test('2027: a booking opens the cabinet until the start, a full payment for 6 months after it', () => {
    assert.equal(computeExpiresAt({ access_months: 0, access_from: 'course_start', courses: course }, now), start);
    assert.equal(computeExpiresAt({ access_months: 6, access_from: 'course_start', courses: course }, now), '2027-10-16T21:00:00.000Z');
});

test('2027: the letter carries the channel and chat of the new stream only', () => {
    const mail = buildWelcomeEmail({
        email: 'a@b.ru', courses: [course, { slug: 'vastu-design-2027-pro', title: 'y' }],
        accessUrl: 'https://x/access', loginUrl: 'https://x/login', returning: false,
    });
    for (const body of [mail.html, mail.text]) {
        assert.match(body, /\+wSoUEJpwYgVlODU8/);
        assert.match(body, /\+X5ysWBQYJ29lNGM0/);
        assert.match(body, /17 апреля/);
        assert.doesNotMatch(body, /hphCpJ038x81MzU0|HTc2SwoPYRkwYTBk/);
    }
});

test('2027 tiers are on /grant and do not change what the old names mean', () => {
    assert.deepEqual(availableGrantTiers({}).filter((t) => t.key.startsWith('design27')).length, 3);
    assert.equal(resolveGrantTier('Васту-дизайн 2027 · Основной')?.key, 'design27-base');
    assert.equal(resolveGrantTier('основной')?.key, 'design-base');
    assert.equal(resolveGrantTier('наставничество')?.key, 'design-pro');
    assert.equal(resolveGrantTier('Васту-дизайн 2027 основной')?.key, 'design27-base');
    assert.equal(resolveGrantTier('наставничество, апрель')?.key, 'design27-pro');
    assert.equal(resolveGrantTier('бронь апрель 2027')?.key, 'design27-booking');
    assert.equal(resolveGrantTier('васту-дизайн 2027'), null);
});

test('a student of both streams can tell the two channels apart', () => {
    const c = welcomeContent([{ slug: 'vastu-design-2026', title: 'x' }, course]);
    assert.deepEqual(c.links.map((l) => l.label), ['Канал курса', 'Чат курса', 'Канал курса · апрель 2027', 'Чат курса · апрель 2027']);
    assert.deepEqual(welcomeContent([course]).links.map((l) => l.label), ['Канал курса', 'Чат курса']);
});

test('GetCourse installments reach stream 2027 only when the process names the tier', () => {
    assert.equal(getcourseTier({ tier: 'design27-base', positions: 'Основной тариф' }), 'design27-base');
    assert.equal(getcourseTier({ tier: '', positions: 'Основной тариф' }), 'design-base');
});

test('every 2027 tier is in the SQL, and no id of the 2026 stream is mapped to 2027', () => {
    const sql = readFileSync(new URL('../supabase/vastu-design-2027.sql', import.meta.url), 'utf8');
    const rows = [...sql.matchAll(/^\s+\('(vastu-design-2027(?:-pro)?)',\s+'([0-9a-f-]{36})',\s+(\d+),\s+(\d+)\)/gm)].map((m) => m.slice(1));
    assert.equal(rows.length, 10);
    for (const t of availableGrantTiers({}).filter((t) => t.key.startsWith('design27'))) {
        const slugs = rows.filter((r) => r[1] === t.lavaId).map((r) => r[0]).sort();
        assert.deepEqual(slugs, t.key === 'design27-pro' ? ['vastu-design-2027', 'vastu-design-2027-pro'] : ['vastu-design-2027']);
    }
    // Offer and product of the 2026 «Наставничество» and «Основной»: a 2027 buyer would land in both streams.
    for (const old of ['d6a1aacb', '34229951', 'c6380628', 'df420ef4', 'ed760ac8', '13b60773']) {
        assert.ok(!rows.some((r) => r[1].startsWith(old)), old);
    }
});
