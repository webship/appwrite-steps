'use strict';

// List step definitions: the list of a page (a table's rows, the users of a project, the files of a bucket, the members
// of the organization), its rows and their cells, its search, a row's actions; the dialogs that create, update and
// delete (their fields, their buttons, their refusals), a file to upload, the confirmation of a deletion, the messages
// the site shows, and the buttons a role sees.
//
// What a scenario makes is removed at its end (appwrite-helpers.js): name it "Webship test ...", and a file
// "webship-test...".

const path = require('path');
const fs = require('fs');
const { When, Then } = require('@cucumber/cucumber');
const h = require('./appwrite-helpers');

/** The index of a column of the list by its header ("customer", "Role"), or a readable failure. */
async function columnIndex(page, title) {
  const headers = await h.tableHeaders(page);
  const i = headers.findIndex((t) => h.same(t, title));
  if (i < 0) throw h.failure(page, `The list has no column "${title}"; it has ${h.quoted(headers.filter(Boolean))}.`, { hint: 'A column is named by its header as the list shows it.' });
  return i;
}

/** The cells' texts of a row. */
async function cells(row) {
  return (await row.locator('td, [role="cell"], [role="gridcell"]').allInnerTexts()).map(h.fold);
}

/** A row of the list with a cell of this text, or a readable failure that lists the rows. */
async function needRow(page, text) {
  await h.tableReady(page);
  const row = h.rowWith(page, text);
  if (!(await h.until(() => row.isVisible(), h.WAIT.element))) {
    const rows = (await h.tableRows(page)).map((r) => r.filter(Boolean).slice(0, 4).join(' | '));
    throw h.failure(page, `The list has no row with "${text}"; its rows: ${h.quoted(rows)}.`, { hint: 'A row is found by the text of one of its cells.' });
  }
  return row;
}

/**
 * Assert that the list of the page has a row with a cell of this text, or has none.
 *
 * Example #1: Then the list should show a row with "Beta Foods"
 * Example #2: Then the list should not show a row with "Webship test Zeta"
 * Example #3: And the list should show a row with "Jane Customer"
 * Example #4: Then the list should show a row with "welcome.txt"
 * Example #5: But the list should not show a row with "Zeta Corp"
 *
 * Fails with: The list has no row with "Zeta Corp"; its rows: "1 | acme | Acme Corp | new" ….
 * Hint: A row is found by the text of one of its cells.
 */
Then(/^the list should( not)* show a row with "([^"]*)"$/, async function (not, text) {
  const page = this.page;
  await h.tableReady(page);
  const row = h.rowWith(page, text);
  const ok = await h.until(async () => (await row.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) {
    if (not) throw h.failure(page, `The list still shows a row with "${text}".`, { hint: 'Check that the scenario removed it.' });
    await needRow(page, text);
  }
});

/**
 * Assert how many rows the list shows on its page.
 *
 * Example #1: Then the list should show 5 rows
 * Example #2: Then the list should show 2 rows
 * Example #3: And the list should show 1 row
 * Example #4: Then the list should show 6 rows
 * Example #5: Then the list should show 0 rows
 *
 * Fails with: The list shows 6 rows, not 5.
 * Hint: The list counts the rows of its page (the pager shows more).
 */
Then(/^the list should show (\d+) rows?$/, async function (count) {
  const page = this.page;
  await h.tableReady(page);
  const n = Number(count);
  const ok = await h.until(async () => (await h.bodyRows(page).count()) === n, h.WAIT.element);
  if (!ok) throw h.failure(page, `The list shows ${await h.bodyRows(page).count()} rows, not ${n}.`, { hint: 'The list counts the rows of its page (the pager shows more).' });
});

/**
 * Assert the text of a cell: the one in the column as given (its header) of the row with a cell of a text.
 *
 * Example #1: Then the row with "Beta Foods" should show "paid" in the column "status"
 * Example #2: Then the row with "Cobalt Ltd" should show "300" in the column "total"
 * Example #3: And the row with "jane@example.org" should show "Email" in the column "Verification"
 * Example #4: Then the row with "welcome.txt" should show "text/plain" in the column "mimeType"
 * Example #5: Then the row with "Acme Corp" should show "new" in the column "status"
 *
 * Fails with: The row with "Beta Foods" shows "paid" in the column "status", not "new".
 * Hint: A column is named by its header as the list shows it.
 */
Then(/^the row with "([^"]*)" should show "([^"]*)" in the column "([^"]*)"$/, async function (text, value, column) {
  const page = this.page;
  const i = await columnIndex(page, column);
  let row = await needRow(page, text);
  const ok = await h.until(async () => { row = h.rowWith(page, text); return h.same((await cells(row))[i], value); }, h.WAIT.element);
  if (!ok) throw h.failure(page, `The row with "${text}" shows "${(await cells(row))[i] || ''}" in the column "${column}", not "${value}".`, { hint: 'A column is named by its header as the list shows it.' });
});

/**
 * Assert the cells of a column from top to bottom, separated by commas.
 *
 * Example #1: Then the column "customer" should read "Echo Trading, Delta Shop, Cobalt Ltd, Beta Foods, Acme Corp"
 * Example #2: Then the column "total" should read "150, 45, 300, 80, 120"
 * Example #3: And the column "Role" should read "Owner, Developer"
 * Example #4: Then the column "name" should read "welcome.txt"
 * Example #5: Then the column "status" should read "paid, new, shipped, paid, new"
 *
 * Fails with: The column "total" reads "150, 45, 300, 80, 120", not "120, 80, 300, 45, 150".
 * Hint: The list shows its newest rows first unless it is sorted otherwise.
 */
Then(/^the column "([^"]*)" should read "([^"]*)"$/, async function (column, expected) {
  const page = this.page;
  const i = await columnIndex(page, column);
  const want = expected.split(',').map(h.fold);
  let got = [];
  const ok = await h.until(async () => {
    got = (await h.tableRows(page)).map((r) => r[i] || '');
    return got.length === want.length && got.every((g, k) => h.same(g, want[k]));
  }, h.WAIT.element);
  if (!ok) throw h.failure(page, `The column "${column}" reads "${got.join(', ')}", not "${want.join(', ')}".`, { hint: 'The list shows its newest rows first unless it is sorted otherwise.' });
});

/**
 * Search the list with its search box ("Search users...", "Search files..." …), and wait for the list again.
 *
 * Example #1: When I search the list for "Jane"
 * Example #2: When I search the list for "welcome"
 * Example #3: And we search the list for "example.org"
 * Example #4: When I search the list for "nobody"
 * Example #5: When search the list for "John"
 *
 * Fails with: The page has no search box for its list.
 * Hint: The lists of users, files and members have one.
 */
When(/^(I |we )*search the list for "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  const box = h.main(page).getByRole('textbox', { name: /^Search/ }).last();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) throw h.failure(page, 'The page has no search box for its list.', { hint: 'The lists of users, files and members have one.' });
  await Promise.all([
    page.waitForResponse((r) => /\/v1\//.test(r.url()) && r.request().method() === 'GET' && /search|queries/.test(decodeURIComponent(r.url())), { timeout: h.WAIT.request }).catch(() => null),
    box.fill(text),
  ]);
  await h.settle(page);
});

/**
 * Choose an action of a row from its "Actions" menu ("Update", "Duplicate", "Delete" …): the row with a cell of a text.
 *
 * Example #1: When I choose "Update" on the row with "Webship test Zeta"
 * Example #2: When I choose "Delete" on the row with "Webship test Zeta"
 * Example #3: And we choose "Update" on the row with "Webship test Zeta"
 * Example #4: When I choose "Delete" on the row with "webship-test-note.txt"
 * Example #5: When choose "Duplicate" on the row with "Webship test Zeta"
 *
 * Fails with: The actions of the row with "Acme Corp" have no "Archive"; they have "Update", "Duplicate", "Delete".
 * Hint: Open the row's "Actions" menu in a browser to see its actions.
 */
When(/^(I |we )*choose "([^"]*)" on the row with "([^"]*)"$/, async function (pronounCase, action, text) {
  const page = this.page;
  const row = await needRow(page, text);
  const menu = row.getByRole('button', { name: 'Actions', exact: true }).first();
  if (!(await menu.isVisible().catch(() => false))) throw h.failure(page, `The row with "${text}" has no "Actions" menu.`, { hint: 'Some lists open a row by its link instead: When I open the user "…".' });
  await menu.click();
  const item = page.getByRole('menuitem', { name: h.exactly(action) }).first();
  if (!(await h.until(() => item.isVisible(), h.WAIT.element))) {
    const names = (await page.getByRole('menuitem').allInnerTexts()).map(h.fold);
    await page.keyboard.press('Escape');
    throw h.failure(page, `The actions of the row with "${text}" have no "${action}"; they have ${h.quoted(names)}.`, { hint: 'Open the row\'s "Actions" menu in a browser to see its actions.' });
  }
  await item.click();
  await h.settle(page);
});

/**
 * Press a button of the page (outside any dialog) that opens a dialog ("Create row", "Create User", "Create file",
 * "Delete user" …), and wait for the dialog.
 *
 * Example #1: When I open the dialog "Create row"
 * Example #2: When I open the dialog "Create User"
 * Example #3: When I open the dialog "Create file"
 * Example #4: And I open the dialog "Delete user"
 * Example #5: When we open the dialog "Create row"
 *
 * Fails with: The page has no button "Create row".
 * Hint: A role that may not create sees no such button; open the place first.
 */
When(/^(I |we )*open the dialog "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  const button = h.main(page).getByRole('button', { name: h.exactly(name) }).first();
  if (!(await h.until(() => button.isVisible(), h.WAIT.element))) throw h.failure(page, `The page has no button "${name}".`, { hint: 'A role that may not create sees no such button; open the place first.' });
  this.amNotesAt = (await h.notes(page)).length;
  await button.click();
  await h.needDialog(page);
  await h.settle(page);
});

/**
 * Assert that a dialog with this title is open, or that no dialog is open.
 *
 * Example #1: Then the dialog "Create row" should be open
 * Example #2: Then the dialog "Update row" should be open
 * Example #3: Then the dialog "Delete rows" should be open
 * Example #4: And the dialog "Delete user" should be open
 * Example #5: Then the dialog "Create User" should be open
 *
 * Fails with: The open dialog is "Update row", not "Create row".
 * Hint: A dialog is named by its title.
 */
Then(/^the dialog "([^"]*)" should be open$/, async function (title) {
  const page = this.page;
  const ok = await h.until(async () => h.same(await h.dialogTitle(page), title), h.WAIT.element);
  if (!ok) {
    const now = await h.dialogTitle(page);
    throw h.failure(page, now ? `The open dialog is "${now}", not "${title}".` : `No dialog is open, not "${title}".`, { hint: 'A dialog is named by its title.' });
  }
});

/**
 * Assert that no dialog is open (a dialog that saved closes itself).
 *
 * Example #1: Then no dialog should be open
 * Example #2: And no dialog should be open
 * Example #3: Then no dialog should be open
 * Example #4: But no dialog should be open
 * Example #5: Then no dialog should be open
 *
 * Fails with: The dialog "Create row" is still open.
 * Hint: A dialog the site refused stays open; read its messages.
 */
Then(/^no dialog should be open$/, async function () {
  const page = this.page;
  const ok = await h.until(async () => !(await h.openDialog(page)), h.WAIT.element);
  if (!ok) throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" is still open.`, { hint: 'A dialog the site refused stays open; read its messages.' });
});

/**
 * Fill in a field of the open dialog, by its label as the dialog shows it ("customer", "Name", "Email" …): a text, a
 * number or a password field.
 *
 * Example #1: When I fill in the dialog field "customer" with "Webship test Zeta"
 * Example #2: When I fill in the dialog field "total" with "99"
 * Example #3: When I fill in the dialog field "Email" with "jane@example.org"
 * Example #4: And I fill in the dialog field "Name" with "Webship test Kim"
 * Example #5: When we fill in the dialog field "status" with "paid"
 *
 * Fails with: The dialog "Create row" has no field "price"; it has "customer", "status", "total".
 * Hint: A field is named by its label, without its "*".
 */
When(/^(I |we )*fill in the dialog field "([^"]*)" with "([^"]*)"$/, async function (pronounCase, label, value) {
  const page = this.page;
  const dialog = await h.needDialog(page);
  const field = dialog.locator('input:not([type="file"]):not([type="checkbox"]), textarea').filter({ visible: true });
  const named = dialog.getByRole('textbox', { name: h.startsWith(label) }).or(dialog.getByRole('spinbutton', { name: h.startsWith(label) })).first();
  if (!(await h.until(() => named.isVisible(), h.WAIT.element))) {
    const labels = await field.evaluateAll((es) => es.map((e) => (e.labels && e.labels[0] ? e.labels[0].innerText : e.getAttribute('aria-label') || e.id || '').replace(/\s*\*\s*$/, '').trim()));
    throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" has no field "${label}"; it has ${h.quoted(labels.filter(Boolean))}.`, { hint: 'A field is named by its label, without its "*".' });
  }
  await named.fill(value);
});

/**
 * Choose a file of the test suite for the open dialog's file field (a file of tests/fixtures/, named
 * "webship-test..." so that the scenario's end removes it from the bucket).
 *
 * Example #1: When I choose the file "webship-test-note.txt" in the dialog
 * Example #2: And I choose the file "webship-test-note.txt" in the dialog
 * Example #3: When we choose the file "webship-test-note.txt" in the dialog
 * Example #4: When choose the file "webship-test-note.txt" in the dialog
 * Example #5: When I choose the file "webship-test-note.txt" in the dialog
 *
 * Fails with: The test suite has no file "note.txt" in tests/fixtures/.
 * Hint: Put the file in tests/fixtures/ and name it "webship-test...".
 */
When(/^(I |we )*choose the file "([^"]*)" in the dialog$/, async function (pronounCase, name) {
  const page = this.page;
  const candidates = [path.resolve('tests/fixtures', name), path.resolve(__dirname, '..', 'fixtures', name)];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) throw h.friendly({ message: `The test suite has no file "${name}" in tests/fixtures/.`, hint: 'Put the file in tests/fixtures/ and name it "webship-test...".' });
  if (!name.startsWith(h.FILE_PREFIX)) throw h.friendly({ message: `The file "${name}" is not named "${h.FILE_PREFIX}...", so the end of the scenario would not remove it.`, hint: `Name it "${h.FILE_PREFIX}-…".` });
  const dialog = await h.needDialog(page);
  const input = dialog.locator('input[type="file"]').first();
  if (!(await input.count())) throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" has no file field.`, { hint: 'Open the dialog "Create file" of a bucket first.' });
  await input.setInputFiles(file);
  await h.until(() => dialog.getByText(name).first().isVisible(), h.WAIT.element);
  this.amMade = true;
});

/**
 * Press a button of the open dialog ("Create row", "Update", "Create User", "Create", "Delete", "Cancel" …), and wait
 * for the site's answer to what it sends (if it sends anything).
 *
 * Example #1: When I press "Create row" in the dialog
 * Example #2: When I press "Update" in the dialog
 * Example #3: When I press "Delete" in the dialog
 * Example #4: And I press "Cancel" in the dialog
 * Example #5: When we press "Create User" in the dialog
 *
 * Fails with: The dialog "Create row" has no button "Save"; it has "Close", "Create row", "Cancel".
 * Hint: A button is named by its text in the dialog.
 */
When(/^(I |we )*press "([^"]*)" in the dialog$/, async function (pronounCase, name) {
  const page = this.page;
  const dialog = await h.needDialog(page);
  const button = dialog.getByRole('button', { name: h.exactly(name) }).last();
  if (!(await button.isVisible().catch(() => false))) {
    const names = (await dialog.getByRole('button').allInnerTexts()).map(h.fold).filter(Boolean);
    throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" has no button "${name}"; it has ${h.quoted(names)}.`, { hint: 'A button is named by its text in the dialog.' });
  }
  if (!/^(cancel|close)$/i.test(name)) this.amMade = true;
  if (!this.amNotesAt) this.amNotesAt = (await h.notes(page)).length;
  await h.until(() => button.isEnabled(), h.WAIT.element);
  if (/^(cancel|close)$/i.test(name)) {
    await button.click();
    await h.until(async () => !(await h.openDialog(page)), h.WAIT.element);
    return;
  }
  await h.clickAndAwait(page, button, h.WAIT.request);
});

/**
 * Close the open dialog with Escape, without sending it.
 *
 * Example #1: When I close the dialog
 * Example #2: And I close the dialog
 * Example #3: When we close the dialog
 * Example #4: Then I close the dialog
 * Example #5: When close the dialog
 *
 */
When(/^(I |we )*close the dialog$/, async function (pronounCase) {
  const page = this.page;
  if (!(await h.openDialog(page))) return;
  await page.keyboard.press('Escape');
  const closed = await h.until(async () => !(await h.openDialog(page)), h.WAIT.element);
  if (!closed) throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" did not close.`, { hint: 'Press its "Cancel" button instead.' });
});

/**
 * Assert that the open dialog asks a question (its text holds the one as given): the confirmation of a deletion.
 *
 * Example #1: Then the dialog should ask "Are you sure you want to delete 1 row?"
 * Example #2: Then the dialog should ask "This action cannot be undone"
 * Example #3: And the dialog should ask "Are you sure you want to delete Webship test Kim"
 * Example #4: Then the dialog should ask "delete 1 row"
 * Example #5: Then the dialog should ask "cannot be undone"
 *
 * Fails with: The dialog "Delete rows" does not ask "delete 2 rows"; it says "Are you sure you want to delete 1 row? …".
 * Hint: The confirmation names what it deletes.
 */
Then(/^the dialog should ask "([^"]*)"$/, async function (text) {
  const page = this.page;
  const dialog = await h.needDialog(page);
  const ok = await h.until(async () => h.holds(await dialog.innerText(), text), h.WAIT.element);
  if (!ok) throw h.failure(page, `The dialog "${await h.dialogTitle(page)}" does not ask "${text}"; it says "${h.fold(await dialog.innerText()).slice(0, 200)}".`, { hint: 'The confirmation names what it deletes.' });
});

/**
 * Assert that the site showed a message since the page loaded (a success, an error, or any kind), whose text holds
 * the one as given; or that it showed none such. A message shows for a few seconds: the page notes each one.
 *
 * Example #1: Then I should see the success message "Row created successfully"
 * Example #2: Then I should see the error message "A user with the same id, email, or phone already exists"
 * Example #3: Then I should see the message "Successfully deleted 1 row"
 * Example #4: And I should not see the error message "Invalid document structure"
 * Example #5: Then we should see the success message "User created successfully"
 *
 * Fails with: The site showed no success message "Row created successfully"; it showed: "error: Invalid document structure …".
 * Hint: Messages show a few seconds after the action; check what the action sent.
 */
Then(/^(I |we )*should( not)* see the( success| error)* message "([^"]*)"$/, async function (pronounCase, not, kind, text) {
  const page = this.page;
  const want = (kind || '').trim();
  const match = (n) => (!want || n.kind === want) && h.holds(n.text, text);
  if (not) {
    const all = await h.notes(page);
    const bad = all.find(match);
    if (bad) throw h.failure(page, `The site showed the ${want || ''} message "${bad.text}".`, { hint: 'Check what the action sent.' });
    return;
  }
  const ok = await h.until(async () => (await h.notes(page)).some(match), h.WAIT.request);
  if (!ok) {
    const all = await h.notes(page);
    throw h.failure(page, `The site showed no ${want ? `${want} ` : ''}message "${text}"; it showed: ${h.quoted(all.map((n) => `${n.kind}: ${n.text}`))}.`, { hint: 'Messages show a few seconds after the action; check what the action sent.' });
  }
});

/**
 * Assert that the page (outside any dialog) shows a button, enabled; or that it shows none, or only a disabled one:
 * what a role may do.
 *
 * Example #1: Then I should see the button "Create row"
 * Example #2: Then I should not see the button "Delete user"
 * Example #3: And I should see the button "Invite"
 * Example #4: Then we should see the button "Create User"
 * Example #5: But I should not see the button "Create database"
 *
 * Fails with: The page shows the button "Create row", enabled.
 * Hint: A button is named by its text.
 */
Then(/^(I |we )*should( not)* see the button "([^"]*)"$/, async function (pronounCase, not, name) {
  const page = this.page;
  await h.settle(page);
  const button = h.main(page).getByRole('button', { name: h.exactly(name) }).first();
  const usable = async () => (await button.isVisible().catch(() => false)) && (await button.isEnabled().catch(() => false));
  const ok = await h.until(async () => (await usable()) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, not ? `The page shows the button "${name}", enabled.` : `The page shows no button "${name}" (or only a disabled one).`, { hint: 'A button is named by its text.' });
});
