// The payment check and the letters around it:
//   - a minute of silence from lava.top is nobody's business, half an hour is;
//   - a buyer's letter refused because the day's letters are used up still goes out later;
//   - one payment that can't be processed makes one letter, not two.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createFakeServices } from './fake-services.mjs';
import { createFulfilment } from '../fulfilment.js';

const ALERTS = 'alerts@example.com';
const OFFER = 'aaaaaaaa-1111-4111-8111-111111111111';
const MIN = 60 * 1000;

function makeWorld(t) {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T12:00:00Z') });
    t.mock.method(console, 'error', () => {});
    t.mock.method(console, 'warn', () => {});
    const fake = createFakeServices();
    const w = { fake, lavaDown: false, dbRefuses: null, mailError: null, mailTries: 0 };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const urlOf = (input) => String(input?.url || input);
    const sb = createClient('http://fake.test', 'service-role', {
        global: { fetch: async (input, init) => (w.dbRefuses && urlOf(input).includes(w.dbRefuses) ? reply(500, { message: 'fake refusal' }) : fake.fetch(input, init)) },
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const course = { id: crypto.randomUUID(), slug: 'vastu-2', title: 'Васту для бизнеса', starts_at: '2026-05-18T00:00:00+00:00', access_duration_months: 6, is_active: true };
    fake.seed('courses', [course]);
    fake.seed('course_offers', [{ course_id: course.id, lava_offer_id: OFFER, access_months: 6, access_from: 'purchase' }]);
    w.fulfilment = createFulfilment({
        getSupabase: () => sb,
        sendEmail: async (mail) => {
            if (mail.to !== ALERTS) {
                w.mailTries += 1;
                if (w.mailError) throw new Error(w.mailError);
            }
            const resp = await fake.fetch('http://fake.test/emails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mail) });
            return (await resp.json()).id;
        },
        appUrl: 'https://lk.annaromeovastu.com',
        accessSecret: 'acc-secret',
        alertEmail: ALERTS,
        lavaApiKey: 'lava-test-key',
        lavaBase: 'http://fake.test',
        reconcileSince: '2026-11-01T00:00:00Z',
        env: {},
        fetchFn: fake.fetch,
    });
    // The calls to lava.top go through the global fetch.
    t.mock.method(globalThis, 'fetch', async (input, init) => (w.lavaDown ? reply(502, { message: 'Bad gateway' }) : fake.fetch(input, init)));
    w.letters = (to) => fake.sent.filter((m) => m.to === to).map((m) => m.subject);
    // The server runs the check every three minutes.
    w.run = async (times = 1) => {
        let last;
        for (let i = 0; i < times; i++) {
            t.mock.timers.tick(3 * MIN);
            last = await w.fulfilment.reconcile();
        }
        return last;
    };
    w.buy = (email) => w.fulfilment.fulfil({ contractId: `c-${email}`, email, lavaIds: [OFFER], source: 'webhook', paidAt: '2026-12-31T12:00:00.000Z' });
    w.purchase = (email) => fake.db.purchases.find((p) => p.contract_id === `c-${email}`);
    return w;
}

test('a short break at lava.top writes to nobody', async (t) => {
    const w = makeWorld(t);
    for (let i = 0; i < 10; i++) {
        w.lavaDown = true;
        assert.equal((await w.run(2)).errors.length, 1);
        w.lavaDown = false;
        assert.equal((await w.run(1)).errors.length, 0);
    }
    assert.deepEqual(w.letters(ALERTS), []);
});

test('half an hour without lava.top: one letter, and one more when it works again', async (t) => {
    const w = makeWorld(t);
    w.lavaDown = true;
    await w.run(10); // 27 minutes since the first failure
    assert.deepEqual(w.letters(ALERTS), []);
    await w.run(1);
    assert.equal(w.letters(ALERTS).length, 1);
    assert.match(w.letters(ALERTS)[0], /не работает больше получаса/);
    await w.run(40);
    assert.equal(w.letters(ALERTS).length, 1, 'the same break is not reported again');
    w.lavaDown = false;
    await w.run(5);
    assert.equal(w.letters(ALERTS).length, 2);
    assert.match(w.letters(ALERTS)[1], /снова работает/);
});

test("the day's letters are used up: the buyer's letter waits and goes out when it can", async (t) => {
    const w = makeWorld(t);
    w.mailError = 'Resend 429: {"name":"daily_quota_exceeded"}';
    assert.equal((await w.buy('late@example.com')).email.sent, false);
    await w.run(60); // three hours
    assert.deepEqual(w.letters('late@example.com'), []);
    assert.equal(w.purchase('late@example.com').status, 'granted');
    w.mailError = null;
    await w.run(3);
    assert.equal(w.letters('late@example.com').length, 1);
    assert.ok(w.purchase('late@example.com').email_sent_at);
    assert.equal(w.purchase('late@example.com').email_error, null);
});

test('a letter refused for its own fault is still given up after eight tries', async (t) => {
    const w = makeWorld(t);
    w.mailError = 'Resend 422: invalid to';
    await w.buy('bad@example.com');
    await w.run(20);
    assert.equal(w.mailTries, 8);
});

test('a payment that cannot be processed makes one letter, not two', async (t) => {
    const w = makeWorld(t);
    w.dbRefuses = '/user_entitlements';
    await assert.rejects(w.buy('stuck@example.com'));
    const run = await w.run(1);
    assert.equal(run.errors.length, 1);
    assert.equal(run.errors[0].reported, true);
    await w.run(7);
    assert.equal(w.letters(ALERTS).length, 1);
    assert.match(w.letters(ALERTS)[0], /оплата не обработана \(stuck@example\.com\)/);
});
