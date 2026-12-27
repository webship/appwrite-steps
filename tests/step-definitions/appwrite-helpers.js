'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only two hooks. Before a scenario it sets up what the steps note;
// after it, it removes what the scenario made on the site, through the site's own API as the manager account: the rows,
// the users, the files, the tables, the buckets and the databases named "Webship test ..." (a file: "webship-test...").
// It holds what the steps share, and what a project can require for steps of its own: the settings (worldParameters),
// the users registry, logging in with a session kept per account, the waits on the site's own signals, its API (for the
// clean-up and for reading only), the mail catcher, and the masking of every secret.
//
// The console is a single-page application. It talks to the back end's API (/v1/...) with the session in a cookie of the
// site's address, opens its forms in dialogs, and tells what an action did in a message (a toast) that shows for a few
// seconds; the page notes each one as it shows. A step waits for the page's load, for the requests it sends to come
// back, and for those signals, never on the clock. The console keeps a live connection open, so "no more requests" never
// comes: no step waits for it.

const { Before, After } = require('@cucumber/cucumber');
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text is masked.
let current = null;

// The budgets of the waits (milliseconds): each is a ceiling, not a pause, and each is webship-js's configured length
// (waitBudget: WEBSHIP_WAIT_<KIND>, then worldParameters.timeouts.<kind> of cucumber.js), read for the scenario that
// runs now. `element`: something on the page (the step length); `request`: an answer of the site's API, and `page`: a
// page that loads (the page length); `lookup`: a request a form may not send at all (the lookup length).
const WAIT = {
  get lookup() { return webship.waitBudget(current, 'lookup'); },
  get element() { return webship.waitBudget(current, 'step'); },
  get request() { return webship.waitBudget(current, 'page'); },
  get page() { return webship.waitBudget(current, 'page'); },
};

/** How long a settle waits for the page to go quiet: webship-js's minWaitTime.page of cucumber.js, else the lookup length. */
function settleLength() {
  const configured = Number(current && current.minWaitTime && current.minWaitTime.page);
  return configured > 0 ? configured : WAIT.lookup;
}

// What a scenario names the things it makes: they are removed at its end.
const PREFIX = 'Webship test';
const FILE_PREFIX = 'webship-test';

// The sessions of the accounts, by handle, for the run: an account goes through the sign-in form once, and its session
// (the site's cookies) is put back after that, while the site still accepts it.
const sessions = new Map();

// The site's API, signed in as the manager, through a request client of its own.
let apiClient = null;

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** webship-js's friendly error (a mistake in the feature or the configuration), its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** Every secret taken out of a text: the passwords of the registry and of the steps. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world && world.amSecrets) || []) if (s && s.length >= 6) out = out.split(s).join('…');
  return out;
}

/** The site's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const address = (world.parameters && world.parameters.launchUrl) || '';
  if (!address) throw friendly({ message: 'No launch URL is set, so the site has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(address).replace(/\/+$/, '');
}

/** An address of the site: a path (with a leading slash) on the launch URL. */
function url(world, path) {
  return `${base(world)}${path && path.startsWith('/') ? path : `/${path || ''}`}`;
}

/** The host name of the site (its cookies are set for it). */
function host(world) {
  return new URL(base(world)).hostname;
}

/**
 * The settings of the pack in worldParameters: `manager`, the handle of the users registry whose account removes what
 * a scenario made ("administrator" by default; an owner of the organization), and `mailUrl`, the address of the mail
 * catcher's API (Mailpit; by default the site's address on port 8026, as the container tool serves it).
 */
function settings(world) {
  const p = world.parameters || {};
  return { manager: p.manager || 'administrator', mailUrl: String(p.mailUrl || `${base(world)}:8026`).replace(/\/+$/, '') };
}

/**
 * An account of the users registry (worldParameters.users) by its handle; its password is noted as a secret. An
 * account has `email` (it signs in with it), `password`, and `name` (how the console shows it; the handle by default).
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw friendly({ message: `The users registry has no account "${handle}".`, hint: `Add it to worldParameters.users in cucumber.js; it has ${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none'}.` });
  }
  if (!user.email || !user.password) throw friendly({ message: `The account "${handle}" of the users registry has no email or password.`, hint: 'Give it both in worldParameters.users.' });
  if (!world.amSecrets.includes(user.password)) world.amSecrets.push(user.password);
  return { email: user.email, password: user.password, name: user.name || handle };
}

/**
 * Wait until fn() gives a truthy value within the budget; returns that value, else the last value read. The reading
 * is webship-js's readUntil (its eventually, bounded by the step's time limit); a read that throws counts as "not yet".
 */
async function until(fn, budget = WAIT.element) {
  return webship.readUntil(current, fn, Boolean, budget);
}

/** A text with its white space folded. */
function fold(s) {
  return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
}

/** Whether a text holds another, letter case and white space ignored. */
function holds(haystack, needle) {
  return fold(haystack).toLowerCase().includes(fold(needle).toLowerCase());
}

/** Whether two texts are the same, letter case and white space ignored. */
function same(a, b) {
  return fold(a).toLowerCase() === fold(b).toLowerCase();
}

/** A text made safe for a regular expression, its white space folded. */
function escaped(text) {
  return fold(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
}

/** A regular expression that matches a text exactly, white space folded (for Playwright's hasText and names). */
function exactly(text) {
  return new RegExp(`^\\s*${escaped(text)}\\s*$`, 'i');
}

/** A regular expression that matches a text at the start of a name ("customer" of "customer Required field"). */
function startsWith(text) {
  return new RegExp(`^\\s*${escaped(text)}(\\s|$)`, 'i');
}

/** A list of quoted texts, for a message: "a", "b" or none. */
function quoted(list) {
  return list.length ? list.map((t) => `"${fold(t)}"`).join(', ') : 'none';
}

/** Whether the console still draws its first screen (no main area, no sign-in form yet). */
async function loading(page) {
  return page.evaluate(() => !document.querySelector('main, form, input[type="email"], h1')).catch(() => true);
}

/** Wait until the page has loaded, its requests have come back (webship-js's settle), and the console has drawn. */
async function settle(page, budget = WAIT.page) {
  await page.waitForLoadState('load', { timeout: budget }).catch(() => {});
  await webship.smartSettle(page, Math.min(budget, settleLength()));
  const drawn = await until(async () => !(await loading(page)), budget);
  if (!drawn) throw failure(page, 'The console kept drawing its first screen.', { hint: 'Open the page in a browser; the site may still be starting, or its scripts failed to load.' });
}

/** Open an address of the site and wait until its page has settled; returns the response. */
async function go(page, address) {
  let response = null;
  for (let i = 0; ; i += 1) {
    try {
      response = await page.goto(address, { waitUntil: 'domcontentloaded', timeout: WAIT.page });
      break;
    } catch (e) {
      // A redirect of the console's own (after a sign-in or a sign-out) cuts the first navigation short.
      if (i >= 2 || !/ERR_ABORTED|interrupted|ERR_NETWORK_CHANGED/i.test(e.message)) throw e;
    }
  }
  await settle(page);
  return response;
}

/** Whether a response is one of the site's API (/v1/...) that changes something (not a read). */
function isWrite(r) {
  return /\/v1\//.test(r.url()) && r.request().method() !== 'GET' && r.request().method() !== 'OPTIONS';
}

/**
 * Click something and wait for the response of the site's API to the first request that changes something (a POST,
 * PATCH, PUT or DELETE), then for the page to settle. Returns the response, or null when none went out in the budget.
 */
async function clickAndAwait(page, locator, budget = WAIT.request, match = isWrite) {
  const [response] = await Promise.all([
    page.waitForResponse(match, { timeout: budget }).catch(() => null),
    locator.click(),
  ]);
  await settle(page);
  return response;
}

/** The account the site knows this browser's session as ({ name, email }), asked from its API, or null. */
async function currentUser(world) {
  const r = await world.page.context().request.get(url(world, '/v1/account'), {
    failOnStatusCode: false, ignoreHTTPSErrors: true, headers: { 'X-Appwrite-Project': 'console', Accept: 'application/json' },
  }).catch(() => null);
  if (!r || r.status() !== 200) return null;
  const me = await r.json().catch(() => ({}));
  return me && me.$id ? { name: me.name || '', email: me.email || '', id: me.$id } : null;
}

/** The cookies the browser holds for the site (its session). */
async function storedSession(world) {
  const h = host(world);
  return (await world.page.context().cookies()).filter((c) => c.domain.replace(/^\./, '') === h || h.endsWith(c.domain.replace(/^\./, '')));
}

/** Forget the browser's session on the site (its cookies, by the site's domain only): a visitor. */
async function dropSession(world) {
  const h = host(world);
  await world.page.context().clearCookies({ domain: h }).catch(() => {});
  await world.page.context().clearCookies({ domain: `.${h}` }).catch(() => {});
  world.amSignedIn = '';
}

/** The sign-in form on the page: its fields and its button. */
function loginForm(page) {
  return {
    email: page.getByRole('textbox', { name: 'Email', exact: true }),
    password: page.getByRole('textbox', { name: 'Password', exact: true }),
    button: page.getByRole('button', { name: 'Login', exact: true }),
  };
}

/** The errors the page's form shows under its fields (the fields marked invalid, and their messages). */
async function fieldErrors(page, scope) {
  const where = scope || page.locator('body');
  return where.locator('[aria-invalid="true"]').evaluateAll((fields) => fields.map((f) => {
    const ids = (f.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    return ids.map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').replace(/\s+/g, ' ').trim();
  }).filter(Boolean)).catch(() => []);
}

/**
 * The messages (toasts) the site has shown since the page loaded, oldest first: [{ text, kind }] where kind is
 * success, error, warning, info or ''. A message shows for a few seconds only; the page notes each one as it shows.
 */
async function notes(page) {
  const seen = await page.evaluate(() => (window.amNotes || []).slice()).catch(() => []);
  const now = await page.locator('[data-sonner-toast]').evaluateAll((ns) => ns.map((n) => ({
    text: (n.textContent || '').replace(/\s+/g, ' ').trim(), kind: n.getAttribute('data-type') || '',
  }))).catch(() => []);
  const out = seen.slice();
  for (const n of now) if (n.text && !out.some((o) => o.text === n.text)) out.push(n);
  return out;
}

/** The refusal a form shows (its error messages since a count of notes, or its field errors), or ''. */
async function refusal(page, since = 0) {
  const said = (await notes(page)).slice(since).filter((n) => n.kind === 'error' || n.kind === 'warning').map((n) => n.text);
  const errors = await fieldErrors(page);
  return [...said, ...errors].filter(Boolean).join(' / ');
}

/**
 * Fill in the sign-in form with an email address and a password, and send it. It asserts nothing. A form the page
 * refuses by itself (an empty field) sends no request.
 */
async function submitLogin(world, email, password) {
  const page = world.page;
  await go(page, url(world, '/sign-in'));
  const form = loginForm(page);
  if (!(await until(() => form.email.isVisible(), WAIT.page))) {
    if (await currentUser(world)) throw failure(page, 'The site shows no sign-in form: the browser is signed in already.', { hint: 'Sign out first ("Given I am not logged in").' });
    throw failure(page, 'The site shows no sign-in form.', { hint: 'Open /sign-in in a browser; its scripts may have failed to load.' });
  }
  world.amNotesAt = (await notes(page)).length;
  await form.email.fill(email);
  await form.password.fill(password);
  await clickAndAwait(page, form.button, WAIT.lookup, (r) => /\/v1\/account\/sessions/.test(r.url()));
  await until(async () => !/\/sign-in/.test(page.url()) || Boolean(await refusal(page, world.amNotesAt)), WAIT.page);
  await settle(page);
}

/**
 * Log in with an account of the users registry: the first time in a run through the sign-in form, after that by
 * putting its session back. Either way the site must then know the session as that account's.
 */
async function signInAs(world, handle) {
  const page = world.page;
  const user = resolveUser(world, handle);
  const check = async () => { const me = await currentUser(world); return Boolean(me && same(me.email, user.email)); };
  if (world.amSignedIn === handle && (await check())) return;
  await dropSession(world);
  const kept = sessions.get(handle);
  if (kept) {
    await page.context().addCookies(kept);
    if (await check()) {
      world.amSignedIn = handle;
      if (page.url().startsWith(base(world)) && !/\/sign-in/.test(page.url())) await go(page, page.url());
      return;
    }
    sessions.delete(handle);
    await dropSession(world);
  }
  await submitLogin(world, user.email, user.password);
  if (!(await until(check, WAIT.element))) {
    const said = await refusal(page, world.amNotesAt);
    throw failure(page, `The "${handle}" user could not log in${said ? `: ${said}` : '.'}`, { hint: `Check its email and password in worldParameters.users; the build of the site makes the account "${user.email}".` });
  }
  sessions.set(handle, await storedSession(world));
  world.amSignedIn = handle;
}

/** The main area of the page. */
function main(page) {
  return page.locator('main').first();
}

/** The main heading of the page (its h1), white space folded, or ''. */
async function pageHeading(page) {
  return fold(await main(page).getByRole('heading', { level: 1 }).first().innerText({ timeout: WAIT.lookup }).catch(() => ''));
}

/** Wait until the page's main area has drawn its heading; fails when the site asks to sign in instead. */
async function mainReady(page) {
  const ready = await until(async () => {
    if (/\/sign-in/.test(page.url())) return 'signin';
    return (await pageHeading(page)) ? 'main' : '';
  }, WAIT.page);
  if (ready === 'signin') throw failure(page, 'The site asks to sign in instead of showing the console.', { hint: 'Log in first ("Given I am a logged in user with the "administrator" user").' });
  if (!ready) throw failure(page, 'The console did not draw the heading of its page.', { hint: 'Open the page in a browser; its scripts may have failed to load.' });
  await settle(page);
}

/** The open dialog (a visible one: the console keeps a hidden navigation dialog in the page), or null. */
async function openDialog(page) {
  const d = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').last();
  return (await d.isVisible().catch(() => false)) ? d : null;
}

/** The heading of the open dialog, or ''. */
async function dialogTitle(page) {
  const d = await openDialog(page);
  return d ? fold(await d.getByRole('heading').first().innerText().catch(() => '')) : '';
}

/** The open dialog, or a readable failure. */
async function needDialog(page) {
  const d = await until(() => openDialog(page), WAIT.element);
  if (!d) throw failure(page, 'No dialog is open.', { hint: 'Open one first, for example: When I open the dialog "Create row".' });
  return d;
}

/** The first table of the main area. */
function table(page) {
  return main(page).locator('table').first();
}

/** Wait until the main area's table has drawn (its header row, and its rows or none). */
async function tableReady(page) {
  const ready = await until(async () => (await table(page).isVisible().catch(() => false)) && (await table(page).getByRole('columnheader').count()) > 0, WAIT.page);
  if (!ready) throw failure(page, 'The page shows no list (no table in its main area).', { hint: 'Open a page with a list first: a table\'s rows, the users, a bucket\'s files, the members.' });
  await settle(page);
}

/** The rows of the main area's table (not its header row). */
function bodyRows(page) {
  return table(page).getByRole('row').filter({ hasNot: page.getByRole('columnheader') });
}

/** The rows of the main area's table: their cells' texts. */
async function tableRows(page) {
  await tableReady(page);
  return bodyRows(page).evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td,[role="cell"],[role="gridcell"]')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim())));
}

/** The headers of the main area's table's columns. */
async function tableHeaders(page) {
  await tableReady(page);
  return table(page).getByRole('columnheader').evaluateAll((ths) => ths.map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim()));
}

/** A row of the main area's table that has a cell with this text (or a cell's first line, such as a user's name). */
function rowWith(page, text) {
  return bodyRows(page).filter({ has: page.locator('td, [role="cell"], [role="gridcell"], p').filter({ hasText: exactly(text) }) }).first();
}

/** The site's API, as the manager (worldParameters.manager), through a request client of its own. */
async function api(world, method, path, { project = 'console', organization = '', body } = {}, retried = false) {
  if (!apiClient) {
    const { request } = require('playwright');
    const manager = resolveUser(world, settings(world).manager);
    const client = await request.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
    const r = await client.post('/v1/account/sessions/email', {
      data: { email: manager.email, password: manager.password }, failOnStatusCode: false,
      headers: { 'X-Appwrite-Project': 'console', Origin: base(world) },
    });
    if (r.status() !== 201) {
      await client.dispose();
      throw failure(world.page, 'The manager could not sign in to the site\'s API.', { hint: 'Check the email and password of the manager in worldParameters.users.' });
    }
    apiClient = client;
  }
  const headers = { 'X-Appwrite-Project': project, Accept: 'application/json', Origin: base(world) };
  if (project !== 'console') headers['X-Appwrite-Mode'] = 'admin';
  if (organization) headers['X-Appwrite-Organization'] = organization;
  const r = await apiClient.fetch(path, { method, data: body, failOnStatusCode: false, headers });
  // The session of the client ends when the site restarts or signs it out: sign in again, once.
  if (r.status() === 401 && !retried) {
    await apiClient.dispose().catch(() => {});
    apiClient = null;
    return api(world, method, path, { project, organization, body }, true);
  }
  const out = r.status() === 204 ? {} : await r.json().catch(() => ({}));
  if (r.status() >= 400) throw failure(world.page, `The site's API refused ${method} ${path} (${r.status()}): ${out.message || ''}`, { hint: 'Read the site\'s log.' });
  return out;
}

/** Every item of a list of the site's API (100 a page). */
async function all(world, path, key, options = {}) {
  const out = [];
  for (let offset = 0; ;) {
    const q = `queries[0]=${encodeURIComponent(JSON.stringify({ method: 'limit', values: [100] }))}&queries[1]=${encodeURIComponent(JSON.stringify({ method: 'offset', values: [offset] }))}`;
    const page = await api(world, 'GET', `${path}${path.includes('?') ? '&' : '?'}${q}`, options);
    const items = page[key] || [];
    out.push(...items);
    offset += items.length;
    if (!items.length || offset >= (page.total || 0)) return out;
  }
}

/** The organization of the console (a self-hosted console has one): { id, name }. */
async function organization(world) {
  const teams = await all(world, '/v1/teams', 'teams');
  if (!teams.length) throw failure(world.page, 'The console has no organization.', { hint: 'Build the site with its accounts: the build makes the organization.' });
  return { id: teams[0].$id, name: teams[0].name };
}

/** The projects of the organization: [{ id, name }]. */
async function projects(world) {
  const org = await organization(world);
  return (await all(world, '/v1/organization/projects', 'projects', { organization: org.id })).map((p) => ({ id: p.$id, name: p.name }));
}

/** The id of a project by its name, or a readable failure. */
async function projectId(world, name) {
  const list = await projects(world);
  const found = list.find((p) => same(p.name, name));
  if (!found) throw failure(world.page, `The organization has no project "${name}"; it has ${quoted(list.map((p) => p.name))}.`, { hint: 'The build of the site makes the project "Shop".' });
  return found.id;
}

/**
 * The mails the mail catcher (Mailpit) holds for an address, newest first: [{ id, subject, created, text }].
 */
async function mails(world, address) {
  const { request } = require('playwright');
  const client = await request.newContext({ ignoreHTTPSErrors: true });
  try {
    const r = await client.get(`${settings(world).mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`, { failOnStatusCode: false });
    if (r.status() !== 200) throw friendly({ message: `The mail catcher did not answer at ${settings(world).mailUrl} (${r.status()}).`, hint: 'Set worldParameters.mailUrl to the address of the mail catcher\'s API (Mailpit).' });
    const found = ((await r.json()) || {}).messages || [];
    return found.map((m) => ({ id: m.ID, subject: m.Subject || '', created: Date.parse(m.Created || 0) }));
  } finally {
    await client.dispose();
  }
}

Before(async function () {
  current = this;
  this.amSecrets = [];
  this.amSignedIn = '';
  this.amNotesAt = 0;
  this.amStarted = Date.now();
  // Whether the scenario may have made something on the site: the clean-up runs after it.
  this.amMade = false;
  // The messages (toasts) the site shows stay a few seconds only: each page notes every one.
  if (this.page && !this.page.amNotesNoted) {
    this.page.amNotesNoted = true;
    await this.page.addInitScript(() => {
      window.amNotes = [];
      const seen = new WeakSet();
      const scan = () => {
        for (const n of document.querySelectorAll('[data-sonner-toast]')) {
          if (seen.has(n)) continue;
          const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          seen.add(n);
          window.amNotes.push({ text: t, kind: n.getAttribute('data-type') || '' });
        }
      };
      new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
    }).catch(() => {});
  }
});

After(async function () {
  if (!this.page || !this.amMade) return;
  const named = (t) => String(t || '').startsWith(PREFIX);
  const list = await projects(this).catch(() => []);
  for (const p of list) {
    const o = { project: p.id };
    for (const u of await all(this, '/v1/users', 'users', o).catch(() => [])) {
      if (named(u.name)) await api(this, 'DELETE', `/v1/users/${u.$id}`, o).catch(() => {});
    }
    for (const d of await all(this, '/v1/tablesdb', 'databases', o).catch(() => [])) {
      if (named(d.name)) { await api(this, 'DELETE', `/v1/tablesdb/${d.$id}`, o).catch(() => {}); continue; }
      for (const t of await all(this, `/v1/tablesdb/${d.$id}/tables`, 'tables', o).catch(() => [])) {
        if (named(t.name)) { await api(this, 'DELETE', `/v1/tablesdb/${d.$id}/tables/${t.$id}`, o).catch(() => {}); continue; }
        for (const r of await all(this, `/v1/tablesdb/${d.$id}/tables/${t.$id}/rows`, 'rows', o).catch(() => [])) {
          if (Object.entries(r).some(([k, v]) => !k.startsWith('$') && named(v))) await api(this, 'DELETE', `/v1/tablesdb/${d.$id}/tables/${t.$id}/rows/${r.$id}`, o).catch(() => {});
        }
      }
    }
    for (const b of await all(this, '/v1/storage/buckets', 'buckets', o).catch(() => [])) {
      if (named(b.name)) { await api(this, 'DELETE', `/v1/storage/buckets/${b.$id}`, o).catch(() => {}); continue; }
      for (const f of await all(this, `/v1/storage/buckets/${b.$id}/files`, 'files', o).catch(() => [])) {
        if (named(f.name) || String(f.name || '').startsWith(FILE_PREFIX)) await api(this, 'DELETE', `/v1/storage/buckets/${b.$id}/files/${f.$id}`, o).catch(() => {});
      }
    }
  }
});

module.exports = {
  WAIT, PREFIX, FILE_PREFIX, failure, friendly, hide, base, url, host, settings, resolveUser, until, fold, holds, same,
  exactly, startsWith, quoted, loading, settle, go, isWrite, clickAndAwait, currentUser, storedSession, dropSession,
  loginForm, fieldErrors, notes, refusal, submitLogin, signInAs, main, pageHeading, mainReady, openDialog, dialogTitle,
  needDialog, table, tableReady, bodyRows, tableRows, tableHeaders, rowWith, api, all, organization, projects, projectId,
  mails,
};
