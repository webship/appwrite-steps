'use strict';

// Console step definitions: the organization (its name, its projects, its members and their roles, an invitation a
// role may not send), a project and its sections (the project's menu), the heading and the tabs of a page, and the
// places of a section: a database, a table, a bucket, a user.
//
// The other step files: appwrite-session.steps.js (signing in and out) and appwrite-lists.steps.js (a page's list, its
// rows, the dialogs and the messages).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./appwrite-helpers');

/**
 * Open the organization's page (the console's home sends a signed-in account there, and a visitor to the sign-in
 * form: with `visitor` true that is no failure).
 */
async function goOrganization(world, visitor = false) {
  const page = world.page;
  await h.go(page, h.url(world, '/'));
  await h.until(() => /\/organizations\//.test(page.url()) || /\/sign-in/.test(page.url()), h.WAIT.page);
  if (visitor && /\/sign-in/.test(page.url())) return;
  await h.mainReady(page);
}

/** Open a link of the main area by its name (exactly, or a card whose heading is the name), and wait for the page. */
async function openLink(world, name, what) {
  const page = world.page;
  const m = h.main(page);
  let link = m.getByRole('link', { name: h.exactly(name) }).first();
  if (!(await link.isVisible().catch(() => false))) link = m.getByRole('link', { name: h.exactly(`Open ${name}`) }).first();
  if (!(await link.isVisible().catch(() => false))) link = m.getByRole('link').filter({ has: page.getByRole('heading', { name: h.exactly(name) }) }).first();
  if (!(await h.until(() => link.isVisible(), h.WAIT.element))) {
    const names = (await m.getByRole('link').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean).slice(0, 15);
    throw h.failure(page, `The page has no ${what} "${name}"; its links: ${h.quoted(names)}.`, { hint: `A ${what} is named as the console shows it.` });
  }
  // A project's card lays its link over the card, under its chart: follow the link as a person's click on the card does.
  const href = await link.getAttribute('href');
  const before = page.url();
  if (href && href.startsWith('/')) {
    await link.click({ trial: true, timeout: h.WAIT.lookup }).then(() => link.click(), () => h.go(page, h.url(world, href)));
  } else {
    await link.click();
  }
  await h.until(() => page.url() !== before, h.WAIT.page);
  await h.mainReady(page);
}

/**
 * Open the organization's page: its name, its projects and its members.
 *
 * Example #1: When I go to the organization
 * Example #2: When we go to the organization
 * Example #3: Given I go to the organization
 * Example #4: And I go to the organization
 * Example #5: When go to the organization
 *
 */
When(/^(I |we )*go to the organization$/, async function (pronounCase) {
  await goOrganization(this, true);
});

/**
 * Assert the name of the organization as its page shows it (the page's heading).
 *
 * Example #1: Then the organization should be named "Webship"
 * Example #2: And the organization should be named "Webship"
 * Example #3: Then the organization should be named "webship"
 * Example #4: Then the organization should be named "Webship"
 * Example #5: But the organization should be named "Webship"
 *
 * Fails with: The organization is named "Personal Projects", not "Webship".
 * Hint: Go to the organization first; the build of the site names it "Webship".
 */
Then(/^the organization should be named "([^"]*)"$/, async function (name) {
  if (!/\/organizations\//.test(this.page.url())) await goOrganization(this);
  const ok = await h.until(async () => h.same(await h.pageHeading(this.page), name), h.WAIT.element);
  if (!ok) throw h.failure(this.page, `The organization is named "${await h.pageHeading(this.page)}", not "${name}".`, { hint: 'Go to the organization first; the build of the site names it "Webship".' });
});

/**
 * Assert that the organization's page lists a project (a card with its name), or does not.
 *
 * Example #1: Then the organization should list the project "Shop"
 * Example #2: Then the organization should not list the project "Webship test project"
 * Example #3: And the organization should list the project "Shop"
 * Example #4: But the organization should not list the project "Blog"
 * Example #5: Then the organization should list the project "shop"
 *
 * Fails with: The organization does not list the project "Blog"; it lists "Shop".
 * Hint: The build of the site makes the project "Shop".
 */
Then(/^the organization should( not)* list the project "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  if (!/\/organizations\/[^/]+\/?$/.test(page.url().split('?')[0])) await goOrganization(this);
  const card = h.main(page).getByRole('heading', { name: h.exactly(name) }).first();
  const ok = await h.until(async () => (await card.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) {
    const names = (await h.main(page).getByRole('heading', { level: 3 }).allInnerTexts().catch(() => [])).map(h.fold);
    throw h.failure(page, not ? `The organization lists the project "${name}".` : `The organization does not list the project "${name}"; it lists ${h.quoted(names)}.`, { hint: 'The build of the site makes the project "Shop".' });
  }
});

/**
 * Open a project of the organization by its name (its card on the organization's page), and wait for its page.
 *
 * Example #1: When I open the project "Shop"
 * Example #2: When we open the project "Shop"
 * Example #3: Given I open the project "Shop"
 * Example #4: And I open the project "shop"
 * Example #5: When open the project "Shop"
 *
 * Fails with: The page has no project "Blog"; its links: "Open Shop", "View project".
 * Hint: A project is named as the console shows it.
 */
When(/^(I |we )*open the project "([^"]*)"$/, async function (pronounCase, name) {
  await goOrganization(this);
  await openLink(this, name, 'project');
  await h.until(() => /\/projects\//.test(this.page.url()), h.WAIT.page);
});

/**
 * Open a section of the project from the project's menu (the navigation at the left), by its name as the menu shows
 * it: "Overview", "Auth", "Databases", "Storage", "Functions", "Messaging", "Settings" …
 *
 * Example #1: When I open "Databases" in the project menu
 * Example #2: When I open "Auth" in the project menu
 * Example #3: And we open "Storage" in the project menu
 * Example #4: When I open "Settings" in the project menu
 * Example #5: When open "Overview" in the project menu
 *
 * Fails with: The project menu has no "Data"; it has "Overview", "Auth", "Databases", "Storage" …
 * Hint: Open a project first; a section is named as the menu shows it.
 */
When(/^(I |we )*open "([^"]*)" in the project menu$/, async function (pronounCase, name) {
  const page = this.page;
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).first();
  if (!(await h.until(() => nav.isVisible(), h.WAIT.page))) throw h.failure(page, 'The page has no project menu.', { hint: 'Open a project first: When I open the project "Shop".' });
  const link = nav.getByRole('link', { name: new RegExp(`^\\s*${h.fold(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s+New)?\\s*$`, 'i') }).first();
  if (!(await link.isVisible().catch(() => false))) {
    const names = (await nav.getByRole('link').allInnerTexts()).map(h.fold).filter(Boolean);
    throw h.failure(page, `The project menu has no "${name}"; it has ${h.quoted(names)}.`, { hint: 'Open a project first; a section is named as the menu shows it.' });
  }
  const before = page.url();
  await link.click();
  await h.until(() => page.url() !== before, h.WAIT.page);
  await h.mainReady(page);
});

/**
 * Assert the heading of the page (its main title), which starts with the text as given: a table's heading carries
 * its id after its name ("Orders orders").
 *
 * Example #1: Then the page heading should be "Databases"
 * Example #2: Then the page heading should be "Orders"
 * Example #3: And the page heading should be "Auth"
 * Example #4: Then the page heading should be "Shop"
 * Example #5: Then the page heading should be "Documents"
 *
 * Fails with: The page heading is "Auth", not "Databases".
 * Hint: The heading is the page's main title, as the console shows it.
 */
Then(/^the page heading should be "([^"]*)"$/, async function (title) {
  const page = this.page;
  const ok = await h.until(async () => h.startsWith(title).test(await h.pageHeading(page)), h.WAIT.element);
  if (!ok) throw h.failure(page, `The page heading is "${await h.pageHeading(page)}", not "${title}".`, { hint: 'The heading is the page\'s main title, as the console shows it.' });
});

/**
 * Open a tab of the page by its name ("Users", "Columns", "Settings" …), or assert which tab is selected.
 *
 * Example #1: When I open the tab "Users"
 * Example #2: When I open the tab "Columns"
 * Example #3: And I open the tab "Members"
 * Example #4: When open the tab "Files"
 * Example #5: When we open the tab "Settings"
 *
 * Fails with: The page has no tab "Members"; it has "Overview", "Users", "Teams" ….
 * Hint: A tab is named as the page shows it.
 */
When(/^(I |we )*open the tab "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  const tab = h.main(page).getByRole('tab', { name: h.exactly(name) }).first();
  if (!(await h.until(() => tab.isVisible(), h.WAIT.element))) {
    const names = (await h.main(page).getByRole('tab').allInnerTexts()).map(h.fold);
    throw h.failure(page, `The page has no tab "${name}"; it has ${h.quoted(names)}.`, { hint: 'A tab is named as the page shows it.' });
  }
  await tab.click();
  await h.until(async () => (await tab.getAttribute('aria-selected')) === 'true' || (await tab.getAttribute('data-state')) === 'active', h.WAIT.element);
  await h.settle(page);
});

/**
 * Assert that a tab of the page is the selected one.
 *
 * Example #1: Then the tab "Rows" should be selected
 * Example #2: And the tab "Files" should be selected
 * Example #3: Then the tab "Users" should be selected
 * Example #4: Then the tab "Projects" should be selected
 * Example #5: But the tab "Overview" should be selected
 *
 * Fails with: The tab "Users" is not selected; the selected one: "Overview".
 * Hint: Open it first: When I open the tab "…".
 */
Then(/^the tab "([^"]*)" should be selected$/, async function (name) {
  const page = this.page;
  const tab = h.main(page).getByRole('tab', { name: h.exactly(name) }).first();
  const ok = await h.until(async () => (await tab.getAttribute('aria-selected').catch(() => '')) === 'true', h.WAIT.element);
  if (!ok) {
    const selected = (await h.main(page).getByRole('tab', { selected: true }).allInnerTexts().catch(() => [])).map(h.fold);
    throw h.failure(page, `The tab "${name}" is not selected; the selected one: ${h.quoted(selected)}.`, { hint: 'Open it first: When I open the tab "…".' });
  }
});

/**
 * Open a place of the section by its name: a database (its card), a table (in the database's list of tables), a
 * bucket (in the list of buckets), or a user (in the list of users).
 *
 * Example #1: When I open the database "Store"
 * Example #2: When I open the table "Orders"
 * Example #3: When I open the bucket "Documents"
 * Example #4: When I open the user "Jane Customer"
 * Example #5: And we open the database "Store"
 *
 * Fails with: The page has no database "Archive"; its links: "Store store TablesDB …".
 * Hint: Open the section first (When I open "Databases" in the project menu); a place is named as the console shows it.
 */
When(/^(I |we )*open the (database|table|bucket|user) "([^"]*)"$/, async function (pronounCase, what, name) {
  const page = this.page;
  if (what === 'user') {
    await h.tableReady(page);
    const row = h.rowWith(page, name);
    if (!(await h.until(() => row.isVisible(), h.WAIT.element))) throw h.failure(page, `The list has no user "${name}".`, { hint: 'Open the users first: When I open "Auth" in the project menu, then the tab "Users".' });
    const before = page.url();
    await row.getByRole('link').first().click();
    await h.until(() => page.url() !== before, h.WAIT.page);
    await h.mainReady(page);
    return;
  }
  await openLink(this, name, what);
});

/**
 * Open the members of the organization (its settings' "Members"), a list of the accounts with their roles.
 *
 * Example #1: When I go to the members of the organization
 * Example #2: When we go to the members of the organization
 * Example #3: Given I go to the members of the organization
 * Example #4: And I go to the members of the organization
 * Example #5: When go to the members of the organization
 *
 */
When(/^(I |we )*go to the members of the organization$/, async function (pronounCase) {
  await goOrganization(this);
  const id = (this.page.url().match(/\/organizations\/([^/?#]+)/) || [])[1];
  await h.go(this.page, h.url(this, `/organizations/${id}/settings/members`));
  await h.tableReady(this.page);
});

/**
 * Assert the role of a member of the organization, by the account's handle in the users registry (its email address
 * in the list of members).
 *
 * Example #1: Then the member "administrator" should have the role "Owner"
 * Example #2: Then the member "developer" should have the role "Developer"
 * Example #3: And the member "developer" should have the role "developer"
 * Example #4: Then the member "administrator" should have the role "Owner"
 * Example #5: But the member "developer" should have the role "Developer"
 *
 * Fails with: The member "developer" has the role "Developer", not "Owner".
 * Hint: Go to the members of the organization first; the roles a self-hosted console gives: Owner and Developer.
 */
Then(/^the member "([^"]*)" should have the role "([^"]*)"$/, async function (handle, role) {
  const page = this.page;
  const user = h.resolveUser(this, handle);
  if (!/\/settings\/members/.test(page.url())) {
    await goOrganization(this);
    const id = (page.url().match(/\/organizations\/([^/?#]+)/) || [])[1];
    await h.go(page, h.url(this, `/organizations/${id}/settings/members`));
  }
  const headers = await h.tableHeaders(page);
  const col = headers.findIndex((t) => h.same(t, 'Role'));
  const row = h.bodyRows(page).filter({ hasText: user.email }).first();
  if (!(await h.until(() => row.isVisible(), h.WAIT.element))) throw h.failure(page, `The organization has no member "${handle}" (${user.email}).`, { hint: 'The build of the site invites the members.' });
  const cells = (await row.locator('td, [role="cell"]').allInnerTexts()).map(h.fold);
  const has = col >= 0 ? cells[col] : cells.join(' ');
  if (!(col >= 0 ? h.same(has, role) : h.holds(has, role))) throw h.failure(page, `The member "${handle}" has the role "${has}", not "${role}".`, { hint: 'Go to the members of the organization first; the roles a self-hosted console gives: Owner and Developer.' });
});

/**
 * Invite an email address to the organization through the "Invite" dialog, as an account whose role may not invite,
 * and assert nothing. The step refuses to send an invitation as an owner: the site would send it, and make an account.
 *
 * Example #1: When I invite "newcomer@example.com" to the organization
 * Example #2: When we invite "Webship-test@example.com" to the organization
 * Example #3: And I invite "newcomer@example.org" to the organization
 * Example #4: When invite "newcomer@example.com" to the organization
 * Example #5: When I invite "someone@example.com" to the organization
 *
 * Fails with: The account signed in is an owner of the organization: its invitation would make an account.
 * Hint: Log in as an account whose role may not invite (the "developer" user) to test the refusal.
 */
When(/^(I |we )*invite "([^"]*)" to the organization$/, async function (pronounCase, email) {
  const page = this.page;
  const me = await h.currentUser(this);
  const org = await h.organization(this);
  const members = await h.all(this, `/v1/teams/${org.id}/memberships`, 'memberships');
  const mine = members.find((m) => me && m.userId === me.id);
  if (!mine || (mine.roles || []).includes('owner')) throw h.friendly({ message: 'The account signed in is an owner of the organization (or no member): its invitation would make an account.', hint: 'Log in as an account whose role may not invite (the "developer" user) to test the refusal.' });
  await goOrganization(this);
  this.amNotesAt = (await h.notes(page)).length;
  await h.main(page).getByRole('button', { name: 'Invite', exact: true }).first().click();
  const dialog = await h.needDialog(page);
  await dialog.getByRole('textbox').first().fill(email);
  const send = dialog.getByRole('button', { name: /^Invite \d+ member/ }).first();
  await h.until(() => send.isEnabled(), h.WAIT.element);
  await h.clickAndAwait(page, send, h.WAIT.request, (r) => /\/memberships/.test(r.url()) && r.request().method() === 'POST');
});

/**
 * Assert that the invitation was refused with the message as given, in part.
 *
 * Example #1: Then the invitation should be refused with "not allowed to send invitations"
 * Example #2: Then the invitation should be refused with "Failed to invite 1 member"
 * Example #3: And the invitation should be refused with "User is not allowed to send invitations for this team"
 * Example #4: Then the invitation should be refused with "not allowed"
 * Example #5: Then the invitation should be refused with "Failed to invite"
 *
 * Fails with: The invitation was not refused with "not allowed": the site said nothing.
 * Hint: A member with the role Developer may not invite; an owner's invitation is sent.
 */
Then(/^the invitation should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const said = await h.until(async () => { const r = await h.refusal(page, this.amNotesAt); return h.holds(r, expected) ? r : ''; }, h.WAIT.element);
  if (!said) {
    const r = await h.refusal(page, this.amNotesAt);
    throw h.failure(page, `The invitation was not refused with "${expected}": ${r ? `the site said "${r}"` : 'the site said nothing'}.`, { hint: 'A member with the role Developer may not invite; an owner\'s invitation is sent.' });
  }
});
