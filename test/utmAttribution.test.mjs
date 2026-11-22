// End-to-end tests for UTM attribution on /api/lava/invoice and /api/getcourse/order.
// Spawns the real server.js against local fakes (test/fake-services.mjs).

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeServices } from './fake-services.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const BIZ_PRODUCT = '11111111-2222-4333-8444-555555555555';
const BIZ_SELF_OFFER = 'aaaaaaaa-1111-4111-8111-111111111111';
const BIZ_SUPPORT_OFFER = 'bbbbbbbb-2222-4222-8222-222222222222';
const DESIGN_PRODUCT = 'ed760ac8-79d2-4f9e-9255-baeba0bdd1ac';
const DESIGN_OFFER = '4d14d633-0578-4ce8-8ad6-2d85bc3e0c49';

const SECRET = {
    cron: 'utm-cron-secret',
    hook: 'utm-hook-key',
    access: 'utm-access-secret',
    gk: 'utm-gk-key',
};
const ALERTS = 'alerts@example.com';

let fake, serverProc, app, fakeUrl;

async function waitFor(fn, ms = 8000) {
    const end = Date.now() + ms;
    for (;;) {
        try { const v = await fn(); if (v) return v; } catch { /* wait */ }
        if (Date.now() > end) throw new Error('timed out');
        await new Promise((r) => setTimeout(r, 80));
    }
}

test.before(async () => {
    fake = createFakeServices({ lavaApiKey: 'lava-key' });
    const fakePort = await fake.listen();
    fakeUrl = `http://127.0.0.1:${fakePort}`;

    const biz = {
        id: crypto.randomUUID(),
        slug: 'vastu-2',
        title: 'Васту для бизнеса',
        starts_at: '2026-05-18T00:00:00+00:00',
        access_duration_months: 6,
        is_active: true,
    };
    const design = {
        id: crypto.randomUUID(),
        slug: 'vastu-design-2026',
        title: 'Васту-дизайн',
        starts_at: '2026-11-09T00:00:00+00:00',
        access_duration_months: 6,
        is_active: true,
    };
    fake.seed('courses', [biz, design]);
    fake.seed('course_offers', [
        { course_id: biz.id, lava_offer_id: BIZ_SELF_OFFER, access_months: 6, access_from: 'purchase', support_chat_months: null },
        { course_id: biz.id, lava_offer_id: BIZ_SUPPORT_OFFER, access_months: 6, access_from: 'purchase', support_chat_months: 6 },
        { course_id: design.id, lava_offer_id: DESIGN_OFFER, access_months: 6, access_from: 'course_start' },
        { course_id: design.id, lava_offer_id: DESIGN_PRODUCT, access_months: 6, access_from: 'course_start' },
    ]);
    fake.products.push(
        {
            id: BIZ_PRODUCT,
            title: 'Васту для бизнеса',
            type: 'COURSE',
            offers: [
                { id: BIZ_SELF_OFFER, name: 'Самостоятельно', prices: [{ currency: 'RUB', amount: 35000 }, { currency: 'EUR', amount: 390 }] },
                { id: BIZ_SUPPORT_OFFER, name: 'С поддержкой', prices: [{ currency: 'RUB', amount: 50000 }, { currency: 'EUR', amount: 550 }] },
            ],
        },
        {
            id: DESIGN_PRODUCT,
            title: 'Васту-дизайн',
            type: 'COURSE',
            offers: [
                { id: DESIGN_OFFER, name: 'Основной', prices: [{ currency: 'RUB', amount: 75000 }, { currency: 'EUR', amount: 817.5 }] },
            ],
        },
    );

    const port = 22000 + Math.floor(Math.random() * 20000);
    app = `http://127.0.0.1:${port}`;
    serverProc = spawn(process.execPath, ['server.js'], {
        cwd: root,
        env: {
            ...process.env,
            PORT: String(port),
            APP_URL: app,
            SUPABASE_URL: fakeUrl,
            SUPABASE_SERVICE_ROLE_KEY: 'service-role',
            LAVA_WEBHOOK_API_KEY: SECRET.hook,
            LAVA_API_KEY: 'lava-key',
            LAVA_API_BASE: fakeUrl,
            RESEND_API_KEY: 're_test',
            RESEND_API_BASE: fakeUrl,
            CRON_SECRET: SECRET.cron,
            ACCESS_LINK_SECRET: SECRET.access,
            ALERT_EMAIL: ALERTS,
            RECONCILE_SINCE: '2026-10-20T00:00:00Z',
            RECONCILE_INTERVAL_MIN: '600',
            GETCOURSE_WEBHOOK_KEY: SECRET.gk,
            BIZ_SELF_LAVA_OFFER: BIZ_SELF_OFFER,
            BIZ_SUPPORT_LAVA_OFFER: BIZ_SUPPORT_OFFER,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProc.output = '';
    serverProc.stdout.on('data', (d) => (serverProc.output += d));
    serverProc.stderr.on('data', (d) => (serverProc.output += d));
    await waitFor(async () => (await fetch(`${app}/health`)).ok);
    fake.control.webhook = { url: `${app}/api/lava/webhook`, key: SECRET.hook };
});

test.after(async () => {
    serverProc?.kill();
    await fake?.close();
});

const postInvoice = (body) =>
    fetch(`${app}/api/lava/invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });

const postGetcourseForm = (params) =>
    fetch(`${app}/api/getcourse/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ key: SECRET.gk, ...params }).toString(),
    });

const entitlements = (email) => {
    const u = [...fake.users.values()].find((x) => x.email === email);
    if (!u) return [];
    return fake.db.user_entitlements
        .filter((e) => e.user_id === u.id)
        .map((e) => fake.db.courses.find((c) => c.id === e.course_id).slug)
        .sort();
};

test('a. /api/lava/invoice with all three UTM tags: stored on lava_invoices, encoded in failure/cancel return URLs, works with lang=uk and extend', async () => {
    const r = await postInvoice({
        email: 'utm-all@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        method: 'sbp',
        utm_source: 'telegram',
        utm_medium: 'bot',
        utm_campaign: 'офис бот 2026',
    });
    assert.equal(r.status, 200);
    const { paymentUrl } = await r.json();
    const contractId = paymentUrl.split('/').pop();

    const row = fake.db.lava_invoices.find((x) => x.contract_id === contractId);
    assert.ok(row);
    assert.equal(row.offer_id, BIZ_SELF_OFFER);
    assert.equal(row.email, 'utm-all@example.com');
    assert.equal(row.utm_source, 'telegram');
    assert.equal(row.utm_medium, 'bot');
    assert.equal(row.utm_campaign, 'офис бот 2026');

    const sent = fake.control.lastInvoiceRequest;
    const expectedTail = `&utm_source=telegram&utm_medium=bot&utm_campaign=${encodeURIComponent('офис бот 2026')}`;
    assert.equal(sent.successful_return_url, `${app}/buy/thanks?offer=${BIZ_SELF_OFFER}`);
    assert.equal(sent.failure_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1${expectedTail}`);
    assert.equal(sent.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB${expectedTail}`);
    assert.equal(sent.utm_source, undefined, 'no utm fields in Lava body');
    assert.equal(sent.utm_medium, undefined);
    assert.equal(sent.utm_campaign, undefined);

    // Combined with lang=uk and extend=true: utm params come after extend and lang.
    const r2 = await postInvoice({
        email: 'utm-uk-ext@example.com',
        offerId: DESIGN_OFFER,
        currency: 'EUR',
        method: 'card',
        lang: 'uk',
        extend: true,
        utm_source: 'telegram',
        utm_medium: 'bot',
        utm_campaign: 'ofis',
    });
    assert.equal(r2.status, 200);
    const sent2 = fake.control.lastInvoiceRequest;
    assert.equal(sent2.successful_return_url, `${app}/buy/thanks?offer=${DESIGN_OFFER}&extend=1&lang=uk`);
    assert.equal(
        sent2.failure_return_url,
        `${app}/buy/${DESIGN_OFFER}?currency=EUR&failed=1&extend=1&lang=uk&utm_source=telegram&utm_medium=bot&utm_campaign=ofis`,
    );
    assert.equal(
        sent2.cancel_return_url,
        `${app}/buy/${DESIGN_OFFER}?currency=EUR&extend=1&lang=uk&utm_source=telegram&utm_medium=bot&utm_campaign=ofis`,
    );
});

test('b. /api/lava/invoice without UTM tags: identical stored keys and byte-identical return URLs', async () => {
    const r = await postInvoice({
        email: 'no-utm@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        method: 'sbp',
    });
    assert.equal(r.status, 200);
    const { paymentUrl } = await r.json();
    const contractId = paymentUrl.split('/').pop();

    const row = fake.db.lava_invoices.find((x) => x.contract_id === contractId);
    assert.deepEqual(Object.keys(row).sort(), ['contract_id', 'created_at', 'email', 'offer_id']);
    assert.equal('utm_source' in row, false);
    assert.equal('utm_medium' in row, false);
    assert.equal('utm_campaign' in row, false);

    const sent = fake.control.lastInvoiceRequest;
    assert.equal(sent.successful_return_url, `${app}/buy/thanks?offer=${BIZ_SELF_OFFER}`);
    assert.equal(sent.failure_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1`);
    assert.equal(sent.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB`);
});

test('c. /api/lava/invoice sanitizes or drops junk UTM tags and never 400/500s', async () => {
    // Non-strings: number, object, array -> all dropped.
    const r1 = await postInvoice({
        email: 'junk1@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: 12345,
        utm_medium: { nested: 'bot' },
        utm_campaign: ['ofis'],
    });
    assert.equal(r1.status, 200);
    const id1 = (await r1.json()).paymentUrl.split('/').pop();
    const row1 = fake.db.lava_invoices.find((x) => x.contract_id === id1);
    assert.deepEqual(Object.keys(row1).sort(), ['contract_id', 'created_at', 'email', 'offer_id']);
    assert.equal(fake.control.lastInvoiceRequest.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB`);

    // Empty, whitespace, unsubstituted { ... }, control chars, and 300-char truncation.
    const longVal = 'x'.repeat(300);
    const r2 = await postInvoice({
        email: 'junk2@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: '   \t\r\n  ',
        utm_medium: '  bot\x00\x07\n  ',
        utm_campaign: longVal,
    });
    assert.equal(r2.status, 200);
    const id2 = (await r2.json()).paymentUrl.split('/').pop();
    const row2 = fake.db.lava_invoices.find((x) => x.contract_id === id2);
    assert.equal('utm_source' in row2, false);
    assert.equal(row2.utm_medium, 'bot');
    assert.equal(row2.utm_campaign, 'x'.repeat(100));
    assert.equal(row2.utm_campaign.length, 100);

    // Unsubstituted curly-brace placeholders dropped.
    const r3 = await postInvoice({
        email: 'junk3@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: '{object.gc_system_deal_utm_source}',
        utm_medium: 'bad}val',
        utm_campaign: '',
    });
    assert.equal(r3.status, 200);
    const id3 = (await r3.json()).paymentUrl.split('/').pop();
    const row3 = fake.db.lava_invoices.find((x) => x.contract_id === id3);
    assert.deepEqual(Object.keys(row3).sort(), ['contract_id', 'created_at', 'email', 'offer_id']);
});

test('d & e. Migration not yet run (PGRST204): invoice retries without UTM and returns 200; paid webhook still matches offer and grants access', async () => {
    fake.control.missingColumns = { lava_invoices: ['utm_source', 'utm_medium', 'utm_campaign'] };
    let paymentUrl, contractId;
    try {
        const r = await postInvoice({
            email: 'pre-migration@example.com',
            offerId: BIZ_SELF_OFFER,
            currency: 'RUB',
            utm_source: 'telegram',
            utm_medium: 'bot',
            utm_campaign: 'ofis',
        });
        assert.equal(r.status, 200);
        ({ paymentUrl } = await r.json());
        assert.ok(paymentUrl);
        contractId = paymentUrl.split('/').pop();

        const row = fake.db.lava_invoices.find((x) => x.contract_id === contractId);
        assert.ok(row, 'fallback insert stored the invoice row');
        assert.equal(row.offer_id, BIZ_SELF_OFFER);
        assert.equal(row.email, 'pre-migration@example.com');
        assert.equal('utm_campaign' in row, false);
    } finally {
        fake.control.missingColumns = null;
    }

    // e. Paid webhook for that contract (carries only product id) matches offer_id from lava_invoices and grants access.
    const paidPage = await (await fetch(paymentUrl, { method: 'POST' })).text();
    assert.match(paidPage, /webhook 200/);
    assert.deepEqual(entitlements('pre-migration@example.com'), ['vastu-2']);
    const purchase = fake.db.purchases.find((p) => p.contract_id === contractId);
    assert.equal(purchase.status, 'granted');
    assert.equal(purchase.matched_lava_id, BIZ_SELF_OFFER);
    assert.equal(fake.sent.filter((m) => m.to === 'pre-migration@example.com').length, 1);
});

test('f. GetCourse form POST: stores UTM on lava_invoices (deduped), skips unsubstituted/empty tags, dry=1 includes utm and writes nothing', async () => {
    // 1. With utm_campaign=ofis -> granted and lava_invoices has gk-<order>.
    const r1 = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-utm@example.com',
        order: '7001',
        cost: '35000',
        paid: '8750 руб.',
        utm_source: 'telegram',
        utm_medium: 'bot',
        utm_campaign: 'ofis',
    });
    assert.equal(r1.status, 200);
    const body1 = await r1.json();
    assert.equal(body1.granted, true);
    assert.deepEqual(entitlements('gk-utm@example.com'), ['vastu-2']);

    const rows1 = fake.db.lava_invoices.filter((x) => x.contract_id === 'gk-7001');
    assert.equal(rows1.length, 1);
    assert.equal(rows1[0].offer_id, BIZ_SELF_OFFER);
    assert.equal(rows1[0].email, 'gk-utm@example.com');
    assert.equal(rows1[0].utm_source, 'telegram');
    assert.equal(rows1[0].utm_medium, 'bot');
    assert.equal(rows1[0].utm_campaign, 'ofis');

    // 2. Posting the same order again («завершён»): still 200, still one row.
    const r1Again = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-utm@example.com',
        order: '7001',
        cost: '35000',
        paid: '35000',
        utm_source: 'telegram',
        utm_medium: 'bot',
        utm_campaign: 'ofis',
    });
    assert.equal(r1Again.status, 200);
    assert.equal((await r1Again.json()).granted, true);
    assert.equal(fake.db.lava_invoices.filter((x) => x.contract_id === 'gk-7001').length, 1);

    // 3. Unsubstituted GetCourse variable: granted, no lava_invoices row.
    const rUnsubs = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-unsubs@example.com',
        order: '7002',
        cost: '35000',
        paid: '35000',
        utm_campaign: '{object.gc_system_deal_utm_campaign}',
    });
    assert.equal(rUnsubs.status, 200);
    assert.equal((await rUnsubs.json()).granted, true);
    assert.deepEqual(entitlements('gk-unsubs@example.com'), ['vastu-2']);
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-7002'), undefined);

    // 4. Without tags: granted, no lava_invoices row.
    const rNoUtm = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-noutm@example.com',
        order: '7003',
        cost: '35000',
        paid: '35000',
    });
    assert.equal(rNoUtm.status, 200);
    assert.equal((await rNoUtm.json()).granted, true);
    assert.deepEqual(entitlements('gk-noutm@example.com'), ['vastu-2']);
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-7003'), undefined);

    // 5. Dry run (dry=1): response includes utm, nothing written.
    const rDry = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-dry-utm@example.com',
        order: '7004',
        cost: '35000',
        paid: '35000',
        utm_source: 'telegram',
        utm_medium: '{object.gc_system_deal_utm_medium}',
        utm_campaign: 'ofis',
        dry: '1',
    });
    assert.equal(rDry.status, 200);
    const dryBody = await rDry.json();
    assert.equal(dryBody.dryRun, true);
    assert.deepEqual(dryBody.utm, { utm_source: 'telegram', utm_campaign: 'ofis' });
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-7004'), undefined);
    assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-7004'), undefined);

    // 6. Best-effort when migration not yet run: GetCourse still grants and sends no alert email.
    const alertsBefore = fake.sent.filter((m) => m.to === ALERTS).length;
    fake.control.missingColumns = { lava_invoices: ['utm_source', 'utm_medium', 'utm_campaign'] };
    try {
        const rPreMig = await postGetcourseForm({
            tier: 'biz-self',
            email: 'gk-premig@example.com',
            order: '7005',
            cost: '35000',
            paid: '35000',
            utm_campaign: 'ofis',
        });
        assert.equal(rPreMig.status, 200);
        assert.equal((await rPreMig.json()).granted, true);
        assert.deepEqual(entitlements('gk-premig@example.com'), ['vastu-2']);
        assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-7005'), undefined);
        assert.equal(fake.sent.filter((m) => m.to === ALERTS).length, alertsBefore, 'no alert email on UTM insert error');
    } finally {
        fake.control.missingColumns = null;
    }
});
