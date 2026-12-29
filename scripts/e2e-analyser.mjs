#!/usr/bin/env node
// End-to-end checks for the built analyser (site/analyser/index.html) in a real
// browser, served locally. Loads the example files (CSV and an Excel copy),
// checks the figures the website quotes, downloads every PDF and Excel export
// and records every network request: the site promises that meter data never
// leaves the computer, so any request to another host fails the run.
//
// Needs Playwright and the analyser's npm packages (for reading the Excel
// exports): run `npm ci` in analyser/ first.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const XLSX = createRequire(path.resolve('analyser/package.json'))('xlsx');

const PORT = 8766;
const base = `http://127.0.0.1:${PORT}/`;
const app = base + 'analyser/';
const shots = 'site-screenshots';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hhi-e2e-'));
const errors = [];
const passed = [];
const check = (ok, msg) => (ok ? passed.push(msg) : errors.push(msg));

// Test files: the published office and hospital examples, an Excel copy of the office file and a junk file.
const officeCsv = 'site/samples/example-office.csv';
const hospitalCsv = 'site/samples/example-hospital.csv';
const officeXlsx = path.join(tmp, 'example-office-copy.xlsx');
{
  const rows = fs.readFileSync(officeCsv, 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
  const aoa = rows.map((r, i) => (i === 0 ? r : [r[0], ...r.slice(1).map(Number)]));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Readings');
  XLSX.writeFile(wb, officeXlsx);
}
const junk = path.join(tmp, 'notes.csv');
fs.writeFileSync(junk, 'Meeting notes\nNothing to see here,really\n');

fs.mkdirSync(shots, { recursive: true });
const server = spawn('python3', ['scripts/serve.py', String(PORT)], { stdio: 'ignore' });
async function waitForServer() {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) return; } catch {} await delay(200); }
  throw new Error('local server did not start');
}

const external = [];
// Google Analytics is the one outside service on the analyser. It is served a stand-in, so test
// runs are never counted as visits, and everything the page hands to it is kept for checking.
const GA = /^https:\/\/(www\.googletagmanager\.com|([a-z0-9-]+\.)*google-analytics\.com)\//;
const gaCalls = [];
const pageErrors = [];
async function newPage(browser, opts = {}) {
  const context = await browser.newContext({ acceptDownloads: true, locale: 'en-GB', viewport: { width: 1366, height: 900 }, ...opts });
  await context.route(GA, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await context.exposeBinding('__gaCall', (_, json) => { gaCalls.push(JSON.parse(json)); });
  await context.addInitScript(() => {
    const push = Array.prototype.push;
    window.dataLayer = [];
    window.dataLayer.push = function (...items) {
      for (const a of items) window.__gaCall(JSON.stringify(Array.from(a)));
      return push.apply(this, items);
    };
  });
  context.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob):/.test(u) && !GA.test(u)) external.push(u); });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.goto(app, { waitUntil: 'load' });
  await page.waitForSelector('input[type=file][multiple]', { state: 'attached', timeout: 20000 });
  return { context, page };
}
const upload = (page, files) => page.locator('input[type=file][multiple]').setInputFiles(files);
const text = (page) => page.locator('body').innerText();
// Every site starts as a 24-hour hospital site with no closed hours, so the
// office sample shows its closed-hours figures (the £2,776 the sample report
// quotes) only once it is set to the office preset, as a user would.
async function setAllToOffice(page) {
  await page.getByRole('button', { name: 'Set building type and hours for all sites' }).click();
  await page.locator('select', { has: page.locator('option', { hasText: 'Admin, offices and HQ' }) }).selectOption('office');
  await page.getByRole('button', { name: /^Apply to all \d+ sites?$/ }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
}
async function uploadOffice(page, files) {
  await upload(page, files);
  await page.getByText(/^example-office/).first().waitFor({ timeout: 30000 });
  await setAllToOffice(page);
}

async function download(page, buttonName, label) {
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  const file = path.join(tmp, `${label}-${dl.suggestedFilename()}`);
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename(), bytes: fs.readFileSync(file) };
}
function checkPdf(d, label) {
  const head = d.bytes.subarray(0, 5).toString();
  const pages = (d.bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  check(head === '%PDF-' && d.bytes.length > 20000 && pages >= 1, `${label}: valid PDF (${d.name}, ${Math.round(d.bytes.length / 1024)} KB, ${pages} pages)`);
  check(/hospitalenergy\.co\.uk\/terms/.test(d.bytes.toString('latin1')), `${label}: carries the Hospital Energy Insights attribution and licence note`);
}
function checkXlsx(d, label, mustContain) {
  let wb;
  try { wb = XLSX.read(d.bytes, { type: 'buffer' }); } catch (e) { check(false, `${label}: Excel file opens (${e.message})`); return; }
  const all = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n');
  check(wb.SheetNames.length > 0, `${label}: Excel file opens (${d.name}; sheets: ${wb.SheetNames.join(', ')})`);
  check(wb.SheetNames.every((n) => /^Made with Hospital Energy Insights/.test(String(wb.Sheets[n].A1?.v ?? ''))), `${label}: every sheet starts with the Hospital Energy Insights attribution`);
  for (const [what, re] of mustContain) check(re.test(all), `${label}: Excel contains ${what}`);
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch();

  // 1. Office CSV: figures match the sample report, every export downloads.
  {
    const { context, page } = await newPage(browser);
    await uploadOffice(page, officeCsv);
    await page.getByText('£2,776').first().waitFor({ timeout: 30000 });
    const t = await text(page);
    check(/£2,776/.test(t) && /£19,798/.test(t) && /79,191/.test(t) && /33%/.test(t), 'office CSV: portfolio shows £2,776, £19,798, 79,191 kWh and 33%, as the sample report says');
    check(/not a guaranteed saving/i.test(t), 'office CSV: closed-hours cost labelled as not a guaranteed saving');
    const stored = await page.evaluate(async () => ({ idb: (await indexedDB.databases()).length, ls: localStorage.length, ss: sessionStorage.length, cookie: document.cookie }));
    check(stored.idb === 0 && stored.ls === 0 && stored.ss === 0 && stored.cookie === '', `nothing stored in the browser, as the privacy notice says (${JSON.stringify(stored)})`);
    await page.screenshot({ path: `${shots}/analyser-portfolio.png` });

    checkPdf(await download(page, 'Portfolio report (PDF)', 'portfolio'), 'portfolio report');
    checkXlsx(await download(page, 'Export to Excel', 'portfolio'), 'portfolio Excel', [['annual kWh 79,191', /79,?191/], ['the site name', /example-office/]]);
    checkXlsx(await download(page, 'Table to Excel', 'table'), 'sites table Excel', [['£2,776 excess', /2,?776/]]);

    await page.getByText('example-office', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Site summary (PDF)' }).waitFor();
    const s = await text(page);
    check(/2\.6 kW/.test(s) && /25\.5 kW/.test(s) && /99\.5%/.test(s), 'office CSV: site view shows base load 2.6 kW, peak 25.5 kW, 99.5% coverage');
    check(/£629/.test(s) && /£5,698/.test(s) && /7 bank holidays/.test(s), 'office CSV: findings match the sample report (£629, £5,698, 7 bank holidays)');
    await page.screenshot({ path: `${shots}/analyser-site.png`, fullPage: false });
    checkPdf(await download(page, 'Site summary (PDF)', 'site'), 'site summary');
    await page.locator('button', { hasText: /^Data review/ }).first().click();
    await page.getByText('Clock changes').first().waitFor({ timeout: 10000 });
    check(/2 clock-change days \(2024-10-27, 2025-03-30\)/.test(await text(page)), 'office CSV: both clock-change days held back and shown on the data review tab');
    checkXlsx(await download(page, 'Export to Excel', 'site'), 'site Excel', [['annual kWh 79,191', /79,?191/]]);
    // Solar: the Solar tab estimates self-consumption and links to this site's solar calculator with a summary after the #.
    await page.locator('button', { hasText: /^Overview/ }).first().click();
    check(/Solar:.*kWp system would supply about/.test(await text(page)), 'site overview shows a one-line solar estimate pointing to the Solar tab');
    await page.getByRole('button', { name: 'See the Solar tab →' }).click();
    await page.getByText('Solar: how much would you use?').waitFor({ timeout: 10000 });
    const solarHref = await page.getByRole('link', { name: /Size solar for this site/ }).getAttribute('href');
    check(/^\.\.\/solar-calculator\.html#hhi=1&y=905&use=\d+&sc=[\d.:,]+$/.test(solarHref || '') && solarHref.length < 300,
      `solar hand-off link carries only a short summary after the # (${(solarHref || '').slice(0, 70)}...)`);
    await page.getByLabel('Site postcode').fill('ex1 1aa');
    await page.getByLabel('Site postcode').press('Enter');
    await page.locator('option', { hasText: 'South West England (1043 kWh/kWp)' }).waitFor({ state: 'attached', timeout: 5000 });
    const pcHref = await page.getByRole('link', { name: /Size solar for this site/ }).getAttribute('href');
    check(/#hhi=1&y=1043&.*&pc=EX1%201AA$/.test(pcHref || ''), 'a postcode sets the sunshine region and is passed to the calculator');
    await page.screenshot({ path: `${shots}/analyser-solar.png`, fullPage: false });
    await context.close();
  }

  // 1b. The All sites page points to solar, and its button opens the Solar tab.
  {
    const { context, page } = await newPage(browser);
    await uploadOffice(page, officeCsv);
    await page.getByText('£2,776').first().waitFor({ timeout: 30000 });
    check(/Thinking about solar\?/.test(await text(page)), 'All sites page has a solar pointer');
    await page.getByRole('button', { name: 'Open the Solar tab →' }).click();
    await page.getByText('Solar: how much would you use?').waitFor({ timeout: 10000 });
    check(true, 'solar pointer opens the site on its Solar tab');
    await context.close();
  }

  // 1c. Customer edition: asks who you are, sends only those details (EmailJS mocked), then builds the file.
  {
    const { context, page } = await newPage(browser);
    let sent = null;
    await page.route('https://api.emailjs.com/**', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ status: 200, body: 'OK' }); });
    await uploadOffice(page, officeCsv);
    await page.getByText('£2,776').first().waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Customer edition…' }).click();
    const create = page.getByRole('button', { name: 'Create file' });
    await page.getByPlaceholder('e.g. Compleat Foods').fill('Test Customer');
    check(await create.isDisabled(), 'customer edition: Create is disabled until your name, organisation and email are given');
    await page.getByLabel('Your name').fill('Test Consultant');
    await page.getByLabel('Your organisation').fill('Test Energy Ltd');
    await page.getByLabel('Work email').fill('test@example.com');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), create.click()]);
    const html = fs.readFileSync(await dl.path(), 'utf8');
    const msg = sent?.template_params?.message ?? '';
    check(/Test Consultant/.test(msg) && /Test Energy Ltd/.test(msg) && /Sites in the edition: 1/.test(msg)
      && !/example-office|79,?191|2,?776|Test Customer/.test(JSON.stringify(sent)),
      'customer edition: sends only your name, organisation, email and site count (no site names, customer name or figures)');
    check(/made with Hospital Energy Insights/i.test(html), 'customer edition file carries the Hospital Energy Insights attribution');
    external.splice(0, external.length, ...external.filter((u) => !u.startsWith('https://api.emailjs.com/')));
    await context.close();
  }

  // 2. The same readings as Excel give the same answer; a second meter adds to the estate.
  {
    const { context, page } = await newPage(browser);
    await uploadOffice(page, [officeXlsx, hospitalCsv]);
    await page.getByText('example-office-copy', { exact: true }).first().waitFor({ timeout: 30000 });
    await page.getByText(/2 meters/).first().waitFor({ timeout: 30000 }).catch(() => {});
    const t = await text(page);
    check(/example-office-copy/.test(t) && /£2,776/.test(t) && /79,191/.test(t), 'Excel copy of the office file: same £2,776 and 79,191 kWh as the CSV');
    check(/example-hospital/.test(t) && /2 meters/.test(t), 'hospital CSV loads alongside as a second meter');
    check(await page.getByRole('button', { name: 'Solar for example-hospital →' }).count() === 1
      && await page.getByRole('button', { name: 'Solar for example-office-copy →' }).count() === 1, 'solar pointer offers every site');
    await page.getByRole('button', { name: 'Solar for example-hospital →' }).click();
    await page.getByText('Solar: how much would you use?').waitFor({ timeout: 10000 });
    check(/example-hospital/.test(await page.locator('h1').first().innerText()), "a site's solar button opens that site's Solar tab");
    await context.close();
  }

  // 3. The same file twice is refused, so totals cannot double.
  {
    const { context, page } = await newPage(browser);
    await uploadOffice(page, officeCsv);
    await page.getByText('£2,776').first().waitFor({ timeout: 30000 });
    await upload(page, officeCsv);
    await delay(2500);
    const t = await text(page);
    check(/already loaded/.test(t) && /not doubled/.test(t) && /1 meter\b/.test(t) && !/2 meters/.test(t), 'loading the same file twice is refused with a message, one meter kept (no double counting)');
    await context.close();
  }

  // 4. A file that is not meter data gives a message, not a crash.
  {
    const { context, page } = await newPage(browser);
    const before = pageErrors.length;
    await upload(page, junk);
    await delay(2500);
    const t = await text(page);
    check(/notes\.csv/.test(t) && /Drag and drop/.test(t), 'a non-meter file is rejected with a message naming it');
    check(pageErrors.length === before, 'a non-meter file causes no script error');
    await context.close();
  }

  // 4b. No file to hand: the sample data button loads a year of made-up readings as one site.
  {
    const { context, page } = await newPage(browser);
    const before = pageErrors.length;
    await page.getByRole('button', { name: 'Try it with sample data' }).click();
    await page.getByText('Sample site (made-up data)').first().waitFor({ timeout: 30000 });
    const t = await text(page);
    check(!/Drag and drop HH meter files here/.test(t), 'sample data button loads a site and leaves the start screen');
    check(pageErrors.length === before, 'sample data loads with no script error');
    await page.screenshot({ path: `${shots}/analyser-sample-data.png` });
    await context.close();
  }

  // 5. Phone width: loads a file and fits the screen.
  {
    const { context, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await uploadOffice(page, officeCsv);
    await page.getByText('£2,776').first().waitFor({ timeout: 30000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, `phone: results fit the screen width (overflow ${overflow}px)`);
    await page.screenshot({ path: `${shots}/analyser-mobile.png` });
    await context.close();
  }
} catch (e) {
  errors.push(`test run failed: ${e.message}`);
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}

// Events may carry only short fixed identifiers: no results, meter data, file or site names.
const gaEvents = gaCalls.filter((c) => c[0] === 'event');
const FIXED = /^[a-z0-9_.-]{1,60}$/;
const PARAMS = ['tool_id', 'calculator_id', 'tool_category', 'action', 'analysis_source', 'report_type', 'method', 'form_id',
  'file_extension', 'link_type', 'link_domain', 'social', 'transport_type', 'event_timeout'];
const badEvents = gaEvents.filter(([, , p]) => Object.entries(p || {}).some(([k, v]) => !PARAMS.includes(k) || !FIXED.test(String(v))));
const leaks = gaCalls.filter((c) => /example-office|example-hospital|notes\.csv|79,?191|2,?776/i.test(JSON.stringify(c)));
check(gaEvents.some((e) => e[1] === 'analysis_complete'), `analytics events were captured for checking (${gaEvents.length})`);
check(badEvents.length === 0 && leaks.length === 0, `analytics never carries meter data, results or file names${badEvents.length + leaks.length ? ': ' + JSON.stringify([...badEvents, ...leaks]) : ''}`);
check(external.length === 0, `no network requests to any other site during upload, analysis and export${external.length ? ': ' + [...new Set(external)].join(', ') : ''}`);
check(pageErrors.length === 0, `no script errors${pageErrors.length ? ': ' + pageErrors.join(' | ') : ''}`);
console.log(JSON.stringify({ passed: passed.length, failed: errors.length, errors, passedChecks: passed }, null, 2));
process.exit(errors.length ? 1 : 0);
