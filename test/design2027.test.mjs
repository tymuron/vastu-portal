import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWelcomeEmail, computeExpiresAt, availableGrantTiers, resolveGrantTier, getcourseTier } from '../fulfilment.js';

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
});

test('GetCourse installments reach stream 2027 only when the process names the tier', () => {
    assert.equal(getcourseTier({ tier: 'design27-base', positions: 'Основной тариф' }), 'design27-base');
    assert.equal(getcourseTier({ tier: '', positions: 'Основной тариф' }), 'design-base');
});
