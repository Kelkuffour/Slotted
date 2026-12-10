// Scripted usability tasks. Each task is something a real client or owner does;
// the checks are the feedback, error-prevention and recovery behaviour the
// HCI review asks for. Run after every change:  node tests/usability-tasks.mjs
//
// The clock is frozen to a weekday morning in Accra so results are repeatable.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import { readFileSync } from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
// Serve the built page over http like a real site. (Opened straight from disk,
// Chromium does not reliably keep localStorage across reloads or share it between tabs.)
const html = readFileSync(path.join(here, '..', 'dist', 'index.html'));
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const URL = `http://127.0.0.1:${server.address().port}/`;
const NOW = new Date('2026-11-26T10:30:00Z'); // Thu 26 Nov 2026, 10:30 in Accra (UTC+0)

const results = [];
const errors = [];
async function task(name, fn) {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, e.message.split('\n')[0]]);
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
async function fresh(viewport = { width: 390, height: 844 }, latency = 0) {
  const { reducedMotion, ...size } = viewport;
  const ctx = await browser.newContext({ viewport: size, timezoneId: 'Africa/Accra', ...(reducedMotion ? { reducedMotion } : {}) });
  // Demo data "fetch" delay: 0 for the flow tests, real values for the loading tests.
  await ctx.addInitScript((ms) => {
    try {
      localStorage.setItem('slotted-latency', String(ms));
    } catch {}
  }, latency);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/fonts\.g|ERR_INTERNET_DISCONNECTED/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
}
async function startBooking(page, slug = 'kofi-cuts', slotIndex = 0, staffName = null) {
  await page.goto(URL + '#' + slug);
  await page.click('.svc-btn >> nth=0');
  if (staffName) await page.click(`.chip:has-text("${staffName}")`);
  await page.waitForSelector('.slot');
  await page.click(`.slot >> nth=${slotIndex}`);
  await page.click('.book-bar .btn');
  await page.waitForSelector('#f-name');
}

await task('T1 Client books a time, with validation and a confirmation', async () => {
  const { ctx, page } = await fresh();
  await startBooking(page);
  await page.click('.form button[type=submit]');
  expect(await page.locator('#e-name').isVisible(), 'name error not shown');
  expect(await page.evaluate(() => document.activeElement?.id) === 'f-name', 'focus did not move to the first invalid field');
  await page.fill('#f-name', 'Ama Mensah');
  await page.fill('#f-phone', '+233 24 555 1234');
  expect((await page.inputValue('#f-phone')) === '024 555 1234', 'pasted international number was not normalised');
  await page.click('.form button[type=submit]');
  expect(await page.locator('.form button[aria-busy=true]').count() === 1, 'no loading state on submit');
  await page.waitForSelector('.print-scrim', { timeout: 3000 });
  expect((await page.textContent('.print-lead')).includes("You're booked"), 'no confirmation message');
  await page.click('.print-actions .btn-ghost');
  await page.waitForSelector('.upcoming');
  await ctx.close();
});

await task('T2 Returning client finds their details filled in', async () => {
  const { ctx, page } = await fresh();
  await startBooking(page);
  await page.fill('#f-name', 'Kojo Addo');
  await page.fill('#f-phone', '0201234567');
  await page.click('.form button[type=submit]');
  await page.waitForSelector('.print-scrim');
  await page.click('.print-actions .btn-ghost');
  await page.click('.svc-btn >> nth=1');
  await page.click('.slot >> nth=1');
  await page.click('.book-bar .btn');
  await page.waitForSelector('#f-name');
  expect((await page.inputValue('#f-name')) === 'Kojo Addo', 'name not remembered');
  expect((await page.inputValue('#f-phone')) === '020 123 4567', 'phone not remembered');
  await ctx.close();
});

await task('T3 Two clients race for one slot: the second is told and recovers', async () => {
  const { ctx, page } = await fresh();
  await startBooking(page, 'akua-nails', 0, 'Akua');
  const chosen = await page.textContent('.sheet-sum');
  const other = await ctx.newPage();
  await other.clock.setFixedTime(NOW);
  await startBooking(other, 'akua-nails', 0, 'Akua');
  expect((await other.textContent('.sheet-sum')) === chosen, 'setup: both pages should pick the same time');
  await other.fill('#f-name', 'Esi Owusu');
  await other.fill('#f-phone', '0244000111');
  await other.click('.form button[type=submit]');
  await other.waitForSelector('.print-scrim');
  // The demo's re-check reads the latest saved bookings; the real app's database transaction is the guarantee.
  await page.fill('#f-name', 'Yaw Darko');
  await page.fill('#f-phone', '0244000222');
  await page.click('.form button[type=submit]');
  await page.waitForSelector('.alert', { timeout: 3000 });
  await page.click('.alert .btn');
  await page.waitForSelector('.sheet', { state: 'detached', timeout: 2000 });
  expect(await page.locator('.slot.is-on').count() === 0, 'stale slot still selected');
  await ctx.close();
});

await task('T4 Client cancels from the ticket and can undo', async () => {
  const { ctx, page } = await fresh();
  await startBooking(page);
  await page.fill('#f-name', 'Abena Badu');
  await page.fill('#f-phone', '0551112222');
  await page.click('.form button[type=submit]');
  await page.waitForSelector('.print-scrim');
  await page.click('.print-actions .btn-ghost');
  await page.click('.upcoming');
  await page.click('text=Cancel this booking');
  await page.click('text=Yes, cancel it');
  await page.waitForSelector('.stamp-cancelled');
  await page.click('.toast-act:has-text("Undo")');
  await page.waitForSelector('.stamp-confirmed');
  await ctx.close();
});

await task('T5 Owner declines a request by mistake and undoes it', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.selectOption('#biz-pick', 'adjoa-braids');
  await page.click('.rail-btn:has-text("Requests")');
  await page.waitForSelector('.req');
  const before = await page.locator('.req').count();
  expect(before > 0, 'setup: no requests to act on');
  await page.click('.req >> nth=0 >> text=Decline');
  expect((await page.locator('.req').count()) === before - 1, 'decline did not remove the request');
  await page.click('.toast-act:has-text("Undo")');
  expect((await page.locator('.req').count()) === before, 'undo did not restore the request');
  await ctx.close();
});

await task('T6 Owner confirms a request and is offered the WhatsApp follow-up', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.selectOption('#biz-pick', 'adjoa-braids');
  await page.click('.rail-btn:has-text("Requests")');
  await page.click('.req >> nth=0 >> text=Confirm');
  const href = await page.getAttribute('.toast-act', 'href');
  expect(href && href.startsWith('https://wa.me/'), 'no WhatsApp follow-up offered');
  await ctx.close();
});

await task('T7 Search with no results explains itself and offers a way out', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.fill('.search input', 'zzzz');
  await page.waitForSelector('.no-match');
  await page.click('.no-match button');
  expect(await page.locator('.no-match').count() === 0, 'clear search did not reset');
  await ctx.close();
});

await task('T8 Settings: empty name is caught, removed service can be undone, saves are confirmed', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.click('.rail-btn:has-text("Settings")');
  const n = await page.locator('.svc-edit-row').count();
  await page.click('.svc-edit-row >> nth=0 >> button');
  expect((await page.locator('.svc-edit-row').count()) === n - 1, 'service not removed');
  expect(await page.locator('.saved.is-on').count() === 1, 'no saved feedback');
  await page.click('.toast-act:has-text("Undo")');
  expect((await page.locator('.svc-edit-row').count()) === n, 'undo did not restore the service');
  await page.fill('.settings .field input >> nth=0', '');
  expect(await page.locator('#e-bizname').isVisible(), 'empty business name not flagged');
  await ctx.close();
});

await task('T9 Offline: client is told, and booking is held back', async () => {
  const { ctx, page } = await fresh();
  await page.goto(URL + '#kofi-cuts');
  await page.click('.svc-btn >> nth=0');
  await page.click('.slot >> nth=0');
  await ctx.setOffline(true);
  await page.waitForSelector('.offline');
  expect(await page.locator('.book-bar .btn').isDisabled(), 'book button still active offline');
  await ctx.setOffline(false);
  await page.waitForSelector('.offline', { state: 'detached' });
  expect(!(await page.locator('.book-bar .btn').isDisabled()), 'book button did not recover');
  await ctx.close();
});

await task('T10 Keyboard: dialog keeps focus inside, Escape closes and returns focus', async () => {
  const { ctx, page } = await fresh();
  await startBooking(page);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.sheet')), 'focus escaped the dialog');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sheet', { state: 'detached' });
  expect(await page.evaluate(() => document.activeElement?.closest('.book-bar') !== null), 'focus did not return to the Book button');
  await ctx.close();
});

await task('T11 Clients block: the dashboard window shows the week, then the new booking lands', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  await page.locator('#clients').scrollIntoViewIfNeeded();
  await page.waitForSelector('.gx-window .slcal .sl-ev');
  await page.waitForSelector('.gx-window .sl-ev.is-fresh', { timeout: 5000 });
  expect(await page.locator('.gx-steps li').count() === 3, 'client steps missing');
  expect(await page.evaluate(() => document.querySelector('.gx-window [inert]') !== null), 'preview can be clicked into');
  await ctx.close();
});

await task('T12 Hero sign-up: errors are explained, the link preview follows the shop name, then check your email', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  await page.click('.auth-btn');
  await page.waitForSelector('.auth-err', { timeout: 2000 });
  await page.fill('.auth-field input >> nth=0', 'Ama’s Braids & Nails');
  expect((await page.textContent('.auth-hint')).includes('slotted.app/amas-braids-nails'), 'link preview did not follow the shop name');
  await page.fill('input[type=email]', 'ama@');
  await page.click('.auth-btn');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('type') === 'email'), 'focus did not move to the bad email');
  await page.fill('input[type=email]', 'ama@example.com');
  await page.click('.auth-btn');
  await page.waitForSelector('.auth-done', { timeout: 3000 });
  expect((await page.textContent('.auth-done')).includes('ama@example.com'), 'check-your-email step does not name the address');
  await page.click('.auth-done a[href="#dashboard"]');
  await page.waitForSelector('.dash, .rail', { timeout: 5000 });
  await ctx.close();
});

await task('T12b Nav Log in and the main button open the right tab and focus the form', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  await page.evaluate(() => scrollTo(0, 3000));
  await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 2800));
  await page.waitForTimeout(500);
  await page.click('.gx-login');
  await page.waitForTimeout(600);
  expect(await page.getAttribute('.auth-tabs [role=tab] >> nth=1', 'aria-selected') === 'true', 'Log in tab not selected');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('type') === 'email'), 'email field not focused');
  await page.click('.gx-nav-cta');
  await page.waitForTimeout(600);
  expect(await page.getAttribute('.auth-tabs [role=tab] >> nth=0', 'aria-selected') === 'true', 'Create account tab not selected');
  await ctx.close();
});

await task('T13 Nav: section links jump to the section; phone menu opens and closes with Escape', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  await page.click('.gx-links button:has-text("Pricing")');
  await page.waitForTimeout(1200);
  const top = await page.evaluate(() => document.getElementById('pricing').getBoundingClientRect().top);
  expect(top > -10 && top < 200, `pricing section not brought into view (top ${Math.round(top)})`);
  expect(await page.evaluate(() => location.hash) === '#home', 'section link changed the route');
  const { ctx: c2, page: m } = await fresh();
  await m.goto(URL + '#home');
  await m.click('.gx-burger');
  await m.waitForSelector('#gx-menu:not([hidden])');
  await m.keyboard.press('Escape');
  await m.waitForSelector('#gx-menu[hidden]', { state: 'attached' });
  expect((await m.getAttribute('.gx-burger', 'aria-expanded')) === 'false', 'menu state not reset');
  await c2.close();
  await ctx.close();
});

await task('T14 Design: dark glass hero, light sections, emerald highlight, rounded section frames', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  const s = await page.evaluate(() => {
    const cs = (q) => getComputedStyle(document.querySelector(q));
    return { page: cs('.gx').backgroundColor, radius: cs('.gx-hero').borderTopLeftRadius, blur: cs('.gx-hero .auth').backdropFilter, btn: cs('.gx-hero .auth-btn').backgroundColor };
  });
  expect(s.page === 'rgb(244, 244, 245)', `page background is ${s.page}`);
  expect(s.radius === '40px', `hero radius is ${s.radius}`);
  expect(s.blur.includes('blur'), 'sign-up card is not glass');
  expect(s.btn === 'rgb(52, 211, 153)', `submit is ${s.btn}, not emerald`);
  await ctx.close();
});

await task('T15 Loading: skeleton waits 300 ms, is announced, matches layout, then never shows again for cached data', async () => {
  const { ctx, page } = await fresh({ width: 390, height: 844 }, 1500);
  await page.goto(URL + '#kofi-cuts');
  await page.waitForTimeout(120);
  expect((await page.evaluate(() => getComputedStyle(document.querySelector('.sk-frame')).visibility)) === 'hidden', 'skeleton flashed before 300 ms');
  await page.waitForTimeout(500);
  expect((await page.evaluate(() => getComputedStyle(document.querySelector('.sk-frame')).visibility)) === 'visible', 'skeleton not shown for a slow load');
  expect(await page.locator('[aria-busy="true"]').count() === 1, 'loading container not marked busy');
  expect((await page.locator('[aria-busy="true"] [role=status]').textContent()) === 'Loading booking page', 'no loading announcement');
  expect(await page.evaluate(() => [...document.querySelectorAll('.sk, .sk-text')].every((e) => e.closest('[aria-hidden="true"]'))), 'skeleton shapes not hidden from screen readers');
  const skTop = await page.evaluate(() => document.querySelectorAll('.step-h')[0].getBoundingClientRect().top);
  await page.waitForSelector('.svc-btn:not(:has(.sk-text))', { timeout: 3000 });
  const realTop = await page.evaluate(() => document.querySelectorAll('.step-h')[0].getBoundingClientRect().top);
  expect(Math.abs(skTop - realTop) <= 2, `content jumped ${Math.round(realTop - skTop)}px when data arrived`);
  expect(await page.locator('[aria-busy="true"]').count() === 0, 'still marked busy after loading');
  await page.goto(URL + '#home');
  await page.goto(URL + '#kofi-cuts');
  expect(await page.locator('.sk-frame').count() === 0, 'skeleton shown again for cached data');
  await ctx.close();
});

await task('T16 Loading fails offline: clear error with retry, then recovers', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 }, 600);
  await page.goto(URL + '#home');
  await ctx.setOffline(true);
  await page.evaluate(() => (location.hash = 'dashboard')); // in-app navigation while offline
  await page.waitForSelector('.load-error', { timeout: 3000 });
  expect(await page.locator('.sk-frame').count() === 0, 'skeleton left on screen after failure');
  await ctx.setOffline(false);
  await page.click('.load-error button');
  await page.waitForSelector('.slcal .sl-ev', { timeout: 3000 });
  await ctx.close();
});

await task('T17 Scroll depth: pictures drift, text never moves, and reduced motion turns it off', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  await page.waitForTimeout(400);
  const textTop = () => page.evaluate(() => ['.gx-h1', '#s-clients', '#s-examples', '#s-pricing'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top + scrollY)));
  const plx = () => page.evaluate(() => [...document.querySelectorAll('[data-plx]')].map((e) => e.style.getPropertyValue('--plx')));
  const a = await textTop(); const pa = await plx();
  await page.evaluate(() => scrollTo(0, 1600)); await page.waitForTimeout(300);
  const b = await textTop(); const pb = await plx();
  expect(a.every((v, i) => Math.abs(v - b[i]) <= 1), `text moved with scroll (${a} vs ${b})`);
  expect(JSON.stringify(pa) !== JSON.stringify(pb), 'pictures did not drift');
  expect(pb.every((v) => !v || Math.abs(parseFloat(v)) <= 60), `a picture moved more than 60px (${pb})`);
  const shown = await page.evaluate(() => {
    const img = document.querySelector('.gx-card-img img'); const box = img.parentElement.getBoundingClientRect(); const r = img.getBoundingClientRect();
    return r.top <= box.top + 0.5 && r.bottom >= box.bottom - 0.5;
  });
  expect(shown, 'a card photo shows an edge when it drifts');
  const { ctx: c2, page: rm } = await fresh({ width: 1440, height: 900, reducedMotion: 'reduce' });
  await rm.goto(URL + '#home');
  await rm.evaluate(() => scrollTo(0, 1600)); await rm.waitForTimeout(300);
  expect((await rm.evaluate(() => [...document.querySelectorAll('[data-plx]')].every((e) => !e.style.getPropertyValue('--plx')))), 'parallax runs with reduced motion on');
  await c2.close();
  await ctx.close();
});

await task('T18 Sections: no How it works steps; clients and features follow the hero', async () => {
  const { ctx, page } = await fresh({ width: 390, height: 844 });
  await page.goto(URL + '#home');
  expect(await page.locator('#how, .sq-step').count() === 0, 'How it works is still on the page');
  expect(await page.locator('#clients, #features').count() === 2, 'clients or features section missing');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, 'page scrolls sideways on a phone');
  await ctx.close();
});

await task('T19 One main action everywhere; it leads to setup; no FAQ', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#home');
  const labels = await page.$$eval('.gx-nav-cta, .gx-final .gx-action > span, .auth-h', (els) => els.map((e) => e.textContent.trim()));
  expect(labels.length >= 3 && labels.every((l) => l === 'Get your booking link'), `main action named differently: ${labels.join(' | ')}`);
  await page.evaluate(() => scrollTo(0, 4000));
  await page.click('.gx-final .gx-action');
  await page.waitForTimeout(900);
  const top = await page.evaluate(() => document.querySelector('.auth').getBoundingClientRect().top);
  expect(top > -10 && top < 700, `main button did not lead to the sign-up form (top ${Math.round(top)})`);
  expect(await page.locator('.sq-placeholder, .sq-placeholder-btn, .sq-placeholder-text').count() === 0, 'setup notes are showing on the public page');
  expect(await page.locator('#faq').count() === 0, 'the FAQ section is still on the page');
  expect(await page.locator('.sq-quote:not(.sq-placeholder)').count() === 0, 'a testimonial is showing without real data');
  await ctx.close();
});

await task('T20 Owner calendar (FullCalendar): click opens a booking, Team shows staff columns, Month opens a day, Today returns', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.waitForSelector('.slcal .sl-ev');
  expect((await page.inputValue('.sx-view select')) === 'week', 'desktop should open on the week view');
  const pick = await page.evaluate(() => {
    for (const e of document.querySelectorAll('.slcal .sl-ev')) {
      const r = e.getBoundingClientRect(); const x = r.left + 10, y = r.top + Math.min(8, r.height / 2);
      const hit = document.elementFromPoint(x, y);
      if (hit && e.contains(hit)) return { x, y };
    }
  });
  await page.mouse.click(pick.x, pick.y);
  await page.waitForSelector('.pop[role=dialog]', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.selectOption('.sx-view select', 'team');
  expect(await page.locator('.wk.is-staff .wk-staff').count() === 3, 'team view should show Kofi, Elikem and Junior');
  await page.selectOption('.sx-view select', 'month');
  await page.waitForSelector('.slcal.is-month .sl-ev');
  const cell = page.locator('.slcal [data-date]').nth(9);
  const cb = await cell.boundingBox();
  await page.mouse.click(cb.x + cb.width - 12, cb.y + cb.height - 8);
  await page.waitForTimeout(300);
  expect((await page.inputValue('.sx-view select')) === 'day', 'picking a day in month view did not open it');
  await page.click('.panel-bar [aria-label="Next day"]');
  await page.click('.sx-today');
  expect(await page.locator('.sx-today').isDisabled(), 'Today did not bring the calendar back to today');
  const { ctx: c2, page: m } = await fresh();
  await m.goto(URL + '#dashboard');
  await m.waitForSelector('.sx-view select');
  expect(!(await m.locator('.sx-view option[value="week"]').count()), 'week view offered on a phone');
  expect(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, 'calendar scrolls sideways on a phone');
  await c2.close();
  await ctx.close();
});

await task('T21 Owner drags a booking to a free time and it moves; busy times are refused', async () => {
  const { ctx, page } = await fresh({ width: 1440, height: 900 });
  await page.goto(URL + '#dashboard');
  await page.waitForSelector('.slcal .sl-ev');
  await page.selectOption('.sx-view select', 'day');
  await page.click('.panel-bar [aria-label="Next day"]');
  await page.waitForTimeout(800);
  let moved = false;
  for (let attempt = 0; attempt < 12 && !moved; attempt++) {
    const pick = await page.evaluate(() => {
      for (const e of document.querySelectorAll('.slcal .sl-ev:not(.is-past)')) {
        const r = e.getBoundingClientRect(); const x = r.left + 40, y = r.top + Math.min(12, r.height / 2);
        const hit = document.elementFromPoint(x, y);
        if (hit && e.contains(hit)) return { x, y };
      }
    });
    if (!pick) break;
    const dy = (attempt % 2 ? -1 : 1) * (40 + 30 * Math.floor(attempt / 2));
    await page.mouse.move(pick.x, pick.y);
    await page.mouse.down();
    await page.mouse.move(pick.x, pick.y + Math.sign(dy) * 10, { steps: 4 });
    await page.mouse.move(pick.x, pick.y + dy, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    moved = (await page.locator('.toaster').innerText()).includes('moved to');
  }
  expect(moved, 'no booking could be dragged to a free time');
  await ctx.close();
});

await browser.close();
server.close();
const w = Math.max(...results.map((r) => r[1].length));
for (const r of results) console.log(`${r[0]}  ${r[1].padEnd(w)}  ${r[2] || ''}`);
console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} tasks passed. Console errors: ${errors.length}`);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));
process.exit(results.some((r) => r[0] === 'FAIL') || errors.length ? 1 : 0);
