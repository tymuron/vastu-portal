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
    // Item 2a: Cyrillic/spaces value ('офис бот 2026') is stored above, not echoed in return URLs.
    const expectedTail = '&utm_source=telegram&utm_medium=bot';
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

    // 5. Dry run (&dry=1 in the process URL, as when testing a process): response includes utm, nothing written.
    const rDry = await fetch(`${app}/api/getcourse/order?dry=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            key: SECRET.gk,
            tier: 'biz-self',
            email: 'gk-dry-utm@example.com',
            order: '7004',
            cost: '35000',
            paid: '35000',
            utm_source: 'telegram',
            utm_medium: '{object.gc_system_deal_utm_medium}',
            utm_campaign: 'ofis',
        }).toString(),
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

test('g. Item 1: readUtm never splits surrogate pairs and cleans lone UTF-16 surrogates', async () => {
    const emojiVal = `${'a'.repeat(99)}😀tail`;
    const r1 = await postInvoice({
        email: 'emoji-cut@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_campaign: emojiVal,
    });
    assert.equal(r1.status, 200);
    const id1 = (await r1.json()).paymentUrl.split('/').pop();
    const row1 = fake.db.lava_invoices.find((x) => x.contract_id === id1);
    assert.ok(row1);
    assert.equal(row1.utm_campaign, `${'a'.repeat(99)}😀`);
    assert.equal(Array.from(row1.utm_campaign).length, 100);
    assert.equal(row1.utm_campaign.isWellFormed(), true, 'no lone surrogate left after truncation');
    assert.doesNotThrow(() => encodeURIComponent(row1.utm_campaign));

    // Lone surrogates in a raw JSON body ("\ud83d...", "\udc00...") -> 200 and cleaned out.
    const rawJson = JSON.stringify({
        email: 'lone-surr@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
    }).replace(/\}$/, ',"utm_source":"\\ud83dhello","utm_medium":"\\ud83d","utm_campaign":"ok\\udc00end"}');
    const r2 = await fetch(`${app}/api/lava/invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: rawJson,
    });
    assert.equal(r2.status, 200);
    const id2 = (await r2.json()).paymentUrl.split('/').pop();
    const row2 = fake.db.lava_invoices.find((x) => x.contract_id === id2);
    assert.ok(row2);
    assert.equal(row2.utm_source, 'hello');
    assert.equal('utm_medium' in row2, false, 'lone surrogate only becomes empty and is dropped');
    assert.equal(row2.utm_campaign, 'okend');
    assert.equal(row2.utm_source.isWellFormed(), true);
    assert.equal(row2.utm_campaign.isWellFormed(), true);
});

test('h. Item 2a: return URLs echo only /^[A-Za-z0-9._~-]{1,64}$/; other tags are stored only', async () => {
    const over64 = 'a'.repeat(65);
    const exact64 = 'z'.repeat(64);

    // 1. Cyrillic, spaces, and >64-char tags: all stored, none echoed.
    const rNonPlain = await postInvoice({
        email: 'nonplain@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: 'телеграм',
        utm_medium: 'my bot',
        utm_campaign: over64,
    });
    assert.equal(rNonPlain.status, 200);
    const idNonPlain = (await rNonPlain.json()).paymentUrl.split('/').pop();
    const rowNonPlain = fake.db.lava_invoices.find((x) => x.contract_id === idNonPlain);
    assert.equal(rowNonPlain.utm_source, 'телеграм');
    assert.equal(rowNonPlain.utm_medium, 'my bot');
    assert.equal(rowNonPlain.utm_campaign, over64);
    assert.equal(fake.control.lastInvoiceRequest.failure_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1`);
    assert.equal(fake.control.lastInvoiceRequest.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB`);

    // 2. Plain tags (up to 64 chars with allowed punctuation): all stored and echoed.
    const rPlain = await postInvoice({
        email: 'plain@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: 'telegram',
        utm_medium: 'bot_1.2~a-b',
        utm_campaign: exact64,
    });
    assert.equal(rPlain.status, 200);
    const idPlain = (await rPlain.json()).paymentUrl.split('/').pop();
    const rowPlain = fake.db.lava_invoices.find((x) => x.contract_id === idPlain);
    assert.equal(rowPlain.utm_source, 'telegram');
    assert.equal(rowPlain.utm_medium, 'bot_1.2~a-b');
    assert.equal(rowPlain.utm_campaign, exact64);
    const tailPlain = `&utm_source=telegram&utm_medium=bot_1.2~a-b&utm_campaign=${exact64}`;
    assert.equal(fake.control.lastInvoiceRequest.failure_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1${tailPlain}`);
    assert.equal(fake.control.lastInvoiceRequest.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB${tailPlain}`);

    // 3. Mix of plain and non-plain: all stored, only plain echoed.
    const rMix = await postInvoice({
        email: 'mix@example.com',
        offerId: BIZ_SELF_OFFER,
        currency: 'RUB',
        utm_source: 'telegram',
        utm_medium: 'бот канал',
        utm_campaign: over64,
    });
    assert.equal(rMix.status, 200);
    const idMix = (await rMix.json()).paymentUrl.split('/').pop();
    const rowMix = fake.db.lava_invoices.find((x) => x.contract_id === idMix);
    assert.equal(rowMix.utm_source, 'telegram');
    assert.equal(rowMix.utm_medium, 'бот канал');
    assert.equal(rowMix.utm_campaign, over64);
    assert.equal(fake.control.lastInvoiceRequest.failure_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1&utm_source=telegram`);
    assert.equal(fake.control.lastInvoiceRequest.cancel_return_url, `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&utm_source=telegram`);
});

test('i. Item 2b: Lava 400/422 on tagged return URLs retries once with plain URLs and keeps stored UTM; no retry when untagged or control off', async () => {
    const plainFail = `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB&failed=1`;
    const plainCancel = `${app}/buy/${BIZ_SELF_OFFER}?currency=RUB`;

    // 1. Rejecting tagged return URLs with 400: 200 with paymentUrl, 2 Lava requests, second has plain URLs, DB row keeps tags.
    fake.control.lavaRejectInvoice = (body) =>
        body.failure_return_url.includes('utm_') || body.cancel_return_url.includes('utm_');
    try {
        const before = fake.control.invoiceRequests.length;
        const r = await postInvoice({
            email: 'retry-400@example.com',
            offerId: BIZ_SELF_OFFER,
            currency: 'RUB',
            utm_source: 'telegram',
            utm_medium: 'bot',
            utm_campaign: 'ofis',
        });
        assert.equal(r.status, 200);
        const { paymentUrl } = await r.json();
        assert.ok(paymentUrl);
        const reqs = fake.control.invoiceRequests.slice(before);
        assert.equal(reqs.length, 2, 'exactly two Lava requests');
        assert.match(reqs[0].failure_return_url, /utm_source=telegram/);
        assert.equal(reqs[1].failure_return_url, plainFail);
        assert.equal(reqs[1].cancel_return_url, plainCancel);

        const contractId = paymentUrl.split('/').pop();
        const row = fake.db.lava_invoices.find((x) => x.contract_id === contractId);
        assert.ok(row);
        assert.equal(row.utm_source, 'telegram');
        assert.equal(row.utm_medium, 'bot');
        assert.equal(row.utm_campaign, 'ofis');

        // Also check 422 triggers the same single retry.
        fake.control.lavaRejectInvoice = (body) =>
            (body.failure_return_url.includes('utm_') || body.cancel_return_url.includes('utm_')) ? 422 : false;
        const before422 = fake.control.invoiceRequests.length;
        const r422 = await postInvoice({
            email: 'retry-422@example.com',
            offerId: BIZ_SELF_OFFER,
            currency: 'RUB',
            utm_source: 'telegram',
        });
        assert.equal(r422.status, 200);
        const reqs422 = fake.control.invoiceRequests.slice(before422);
        assert.equal(reqs422.length, 2);
        assert.equal(reqs422[1].failure_return_url, plainFail);
        assert.equal(reqs422[1].cancel_return_url, plainCancel);
    } finally {
        fake.control.lavaRejectInvoice = null;
    }

    // 2. Control off: exactly one request.
    {
        const before = fake.control.invoiceRequests.length;
        const r = await postInvoice({
            email: 'no-retry@example.com',
            offerId: BIZ_SELF_OFFER,
            currency: 'RUB',
            utm_source: 'telegram',
        });
        assert.equal(r.status, 200);
        assert.equal(fake.control.invoiceRequests.length - before, 1);
    }

    // 3. A 400 on an untagged request: no retry, error passed through as now.
    fake.control.lavaRejectInvoice = () => true;
    try {
        const before = fake.control.invoiceRequests.length;
        const r = await postInvoice({
            email: 'untagged-400@example.com',
            offerId: BIZ_SELF_OFFER,
            currency: 'RUB',
        });
        assert.equal(r.status, 502);
        const errBody = await r.json();
        assert.equal(errBody.status, 400);
        assert.equal(fake.control.invoiceRequests.length - before, 1, 'no retry on untagged 400');
    } finally {
        fake.control.lavaRejectInvoice = null;
    }
});

test('j. Item 3: GetCourse duplicate critical field injection blocked with 400 + alert; duplicate utm_* uses first value; wrong key gets 401 without alert', async () => {
    // 1. Wrong key with duplicates -> 401, no alert, nothing granted.
    {
        const alertsBefore = fake.sent.filter((m) => m.to === ALERTS).length;
        const outBefore = serverProc.output.length;
        const r = await fetch(`${app}/api/getcourse/order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'key=wrong-key&email=badkey@example.com&order=8000&tier=biz-self&paid=8750&cost=35000&utm_campaign=x&tier=design-pro&paid=35000',
        });
        assert.equal(r.status, 401);
        assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-8000'), undefined);
        assert.deepEqual(entitlements('badkey@example.com'), []);
        assert.equal(fake.sent.filter((m) => m.to === ALERTS).length, alertsBefore, 'no alert email on wrong key');
        assert.doesNotMatch(serverProc.output.slice(outBefore), /повторяются поля/);
    }

    // 2. Raw unencoded form body with injected duplicate tier & paid -> 400, no purchase, no entitlement, one alert without secret.
    {
        const alertsBefore = fake.sent.filter((m) => m.to === ALERTS).length;
        const r = await fetch(`${app}/api/getcourse/order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `key=${SECRET.gk}&email=inj-body@example.com&order=8001&tier=biz-self&paid=8750&cost=35000&utm_campaign=x&tier=design-pro&paid=35000`,
        });
        assert.equal(r.status, 400);
        assert.deepEqual(await r.json(), { error: 'duplicate fields' });
        assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-8001'), undefined);
        assert.deepEqual(entitlements('inj-body@example.com'), []);
        assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8001'), undefined);

        const newAlerts = fake.sent.filter((m) => m.to === ALERTS).slice(alertsBefore);
        assert.equal(newAlerts.length, 1);
        assert.match(newAlerts[0].subject, /GetCourse: в заказе повторяются поля — доступ не выдан, проверьте вручную/);
        assert.match(newAlerts[0].text, /"order": "8001"/);
        assert.match(newAlerts[0].text, /"tier"/);
        assert.match(newAlerts[0].text, /"paid"/);
        assert.ok(!newAlerts[0].text.includes(SECRET.gk), 'alert never includes webhook secret');
        assert.ok(!newAlerts[0].text.includes('design-pro'), 'alert never includes field values');
    }

    // 3. Duplicate tier in URL query -> 400, no purchase, no entitlement, alert triggered (logged even if email deduped by 30m window).
    {
        const outBefore = serverProc.output.length;
        const r = await fetch(
            `${app}/api/getcourse/order?key=${SECRET.gk}&email=inj-url@example.com&order=8002&tier=biz-self&paid=35000&cost=35000&tier=design-pro`,
        );
        assert.equal(r.status, 400);
        assert.deepEqual(await r.json(), { error: 'duplicate fields' });
        assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-8002'), undefined);
        assert.deepEqual(entitlements('inj-url@example.com'), []);
        const chunk = serverProc.output.slice(outBefore);
        assert.match(chunk, /\[ALERT\] GetCourse: в заказе повторяются поля — доступ не выдан, проверьте вручную/);
        assert.match(chunk, /8002/);
        assert.match(chunk, /tier/);
        assert.ok(!chunk.includes(SECRET.gk));
    }

    // 4. Normal body (and key once in URL + once in body: body overrides URL, not a duplicate) -> granted as before.
    {
        const rNormal = await postGetcourseForm({
            tier: 'biz-self',
            email: 'gk-normal@example.com',
            order: '8003',
            cost: '35000',
            paid: '35000',
            utm_campaign: 'ofis',
        });
        assert.equal(rNormal.status, 200);
        assert.equal((await rNormal.json()).granted, true);
        assert.deepEqual(entitlements('gk-normal@example.com'), ['vastu-2']);

        const rOverride = await fetch(`${app}/api/getcourse/order?key=${SECRET.gk}&tier=design-base`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'email=gk-override@example.com&order=8003b&tier=biz-self&cost=35000&paid=35000',
        });
        assert.equal(rOverride.status, 200);
        assert.equal((await rOverride.json()).tier, 'biz-self');
        assert.deepEqual(entitlements('gk-override@example.com'), ['vastu-2']);
    }

    // 5. Body whose only duplicate is utm_campaign -> granted, first value stored.
    {
        const r = await fetch(`${app}/api/getcourse/order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `key=${SECRET.gk}&email=dup-utm@example.com&order=8004&tier=biz-self&paid=35000&cost=35000&utm_campaign=ofis&utm_campaign=second-val`,
        });
        assert.equal(r.status, 200);
        assert.equal((await r.json()).granted, true);
        assert.deepEqual(entitlements('dup-utm@example.com'), ['vastu-2']);
        const row = fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8004');
        assert.ok(row);
        assert.equal(row.utm_campaign, 'ofis', 'first utm_campaign value wins');
    }
});

test('k. Item 4: unsubstituted GetCourse UTM variables grant access, store nothing, warn once with names only, send no alert', async () => {
    const alertsBefore = fake.sent.filter((m) => m.to === ALERTS).length;
    const outBefore = serverProc.output.length;

    const r = await postGetcourseForm({
        tier: 'biz-self',
        email: 'gk-warn@example.com',
        order: '8005',
        cost: '35000',
        paid: '35000',
        utm_source: '{object.gc_system_deal_utm_source}',
        utm_campaign: '{object.gc_system_deal_utm_campaign}',
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).granted, true);
    assert.deepEqual(entitlements('gk-warn@example.com'), ['vastu-2']);
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8005'), undefined);
    assert.equal(fake.sent.filter((m) => m.to === ALERTS).length, alertsBefore, 'no alert email');

    const chunk = serverProc.output.slice(outBefore);
    const matches = chunk.match(/GetCourse order 8005: UTM variables not substituted: utm_source, utm_campaign/g) || [];
    assert.equal(matches.length, 1, 'warned once with field names only');
    assert.ok(!chunk.includes('{object.gc_system_deal_utm_campaign}'), 'raw placeholder value not logged');
});

test('l. GetCourse: an unencoded UTM value cannot smuggle dry / paid_at / payed_at into a tagged form body', async () => {
    const raw = (tail) => fetch(`${app}/api/getcourse/order?key=${SECRET.gk}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        // Written raw, as GetCourse would if it substituted the deal's UTM without encoding it.
        body: `email=smuggle@example.com&order=8101&positions=x&offers=y&cost=35000&paid=35000&tier=biz-self&utm_source=telegram&utm_medium=bot&utm_campaign=x${tail}`,
    });
    for (const [tail, field] of [['&dry=1', 'dry'], ['&paid_at=2031-01-01T00:00:00Z', 'paid_at'], ['&payed_at=2031-01-01', 'payed_at']]) {
        const outBefore = serverProc.output.length;
        const r = await raw(tail);
        assert.equal(r.status, 400, `${field} smuggled through utm_campaign is refused`);
        assert.deepEqual(await r.json(), { error: 'duplicate fields' });
        // alert() always logs; its email is throttled per subject (30 min), and test j already sent one.
        await waitFor(() => /\[ALERT\] GetCourse: в заказе повторяются поля/.test(serverProc.output.slice(outBefore)));
        const logged = serverProc.output.slice(outBefore);
        assert.match(logged, new RegExp(`fields: \\[ '${field}' \\]`), `the alert names ${field}`);
        assert.match(logged, /order: '8101'/);
        assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-8101'), undefined, 'nothing granted');
        assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8101'), undefined, 'nothing stored');
    }

    // The same order without the smuggled field is granted as usual.
    const ok = await raw('');
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).granted, true);
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8101')?.utm_campaign, 'x');

    // Without any utm_* in the body nothing changes: dry=1 in the body is still a dry run.
    const plainDry = await postGetcourseForm({ tier: 'biz-self', email: 'plain-dry@example.com', order: '8102', cost: '35000', paid: '35000', dry: '1' });
    assert.equal(plainDry.status, 200);
    assert.equal((await plainDry.json()).dryRun, true);
});

test('m. GetCourse: tags cannot override a URL field from the body, ride a tagged GET with paid_at / dry, or slip in a second key', async () => {
    const refusedWith = async (r, field, order) => {
        assert.equal(r.status, 400);
        assert.deepEqual(await r.json(), { error: 'duplicate fields' });
        assert.equal(fake.db.purchases.find((p) => p.contract_id === `gk-${order}`), undefined, 'nothing granted');
        assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === `gk-${order}`), undefined, 'nothing stored');
    };
    const logAfter = async (outBefore, field, order) => {
        await waitFor(() => /\[ALERT\] GetCourse: в заказе повторяются поля/.test(serverProc.output.slice(outBefore)));
        const logged = serverProc.output.slice(outBefore);
        assert.match(logged, new RegExp(`'${field}'`), `the alert names ${field}`);
        assert.match(logged, new RegExp(`order: '${order}'`));
        assert.ok(!logged.includes(SECRET.gk), 'no secret in the log');
    };

    // 1. Split layout: tier in the URL, a second tier smuggled into the tagged body.
    let out = serverProc.output.length;
    await refusedWith(await fetch(`${app}/api/getcourse/order?key=${SECRET.gk}&tier=biz-self`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'email=split@example.com&order=8201&cost=35000&paid=35000&utm_campaign=x&tier=design-pro',
    }), 'tier', '8201');
    await logAfter(out, 'tier', '8201');
    assert.deepEqual(entitlements('split@example.com'), []);

    // 2. A tagged GET (everything in the URL) carrying paid_at or dry next to the tags.
    for (const [extra, field, order] of [['&paid_at=2099-01-01', 'paid_at', '8202'], ['&dry=1', 'dry', '8203']]) {
        out = serverProc.output.length;
        await refusedWith(await fetch(`${app}/api/getcourse/order?key=${SECRET.gk}&email=get-${field}@example.com&order=${order}&tier=biz-self&cost=35000&paid=35000&utm_campaign=x${extra}`), field, order);
        await logAfter(out, field, order);
    }

    // 3. A second key smuggled into the tagged body: the URL's key is checked, then the repeat is refused with an alert.
    out = serverProc.output.length;
    await refusedWith(await fetch(`${app}/api/getcourse/order?key=${SECRET.gk}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'email=key2@example.com&order=8204&tier=biz-self&cost=35000&paid=35000&utm_campaign=x&key=wrong',
    }), 'key', '8204');
    await logAfter(out, 'key', '8204');

    // 4. The live biz layout (key in the URL, everything else plus tags in the body) is granted.
    const live = await fetch(`${app}/api/getcourse/order?key=${SECRET.gk}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'email=live-layout@example.com&order=8205&positions=x&offers=y&cost=35000&paid=35000&tier=biz-self&utm_source=telegram&utm_medium=bot&utm_campaign=ofis',
    });
    assert.equal(live.status, 200);
    assert.equal((await live.json()).granted, true);
    assert.equal(fake.db.lava_invoices.find((x) => x.contract_id === 'gk-8205')?.utm_campaign, 'ofis');

    // 5. A wrong key in the URL still answers 401 with no alert, even with a valid key smuggled into the body.
    out = serverProc.output.length;
    const wrong = await fetch(`${app}/api/getcourse/order?key=wrong`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `email=wrongkey@example.com&order=8206&tier=biz-self&cost=35000&paid=35000&utm_campaign=x&key=${SECRET.gk}`,
    });
    assert.equal(wrong.status, 401);
    assert.doesNotMatch(serverProc.output.slice(out), /повторяются поля/);
    assert.equal(fake.db.purchases.find((p) => p.contract_id === 'gk-8206'), undefined);
});
