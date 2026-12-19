'use strict';

// Session step definitions: logging in with the users registry, the sign-in form and its refusals, the sign-up form's
// refusal (a suite never completes a sign-up), the password recovery mail, signing out, and who the session is.
//
// The other step files: appwrite-console.steps.js (the organization, its projects and members, a project's sections)
// and appwrite-lists.steps.js (a page's list, its rows, the dialogs that create, update and delete, and the messages).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./appwrite-helpers');

/**
 * Log in with an account of the users registry in cucumber.js (`worldParameters.users`), by its handle, and make sure
 * the session is that account's. The first time in a run the account goes through the sign-in form; after that its
 * session is put back.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given I am a logged in user with the "developer" user
 * Example #3: Given we are a logged in user with the "administrator" user
 * Example #4: And I am a logged in user with the "developer" user
 * Example #5: When I am a logged in user with the "administrator" user
 *
 * Fails with: The "developer" user could not log in: Invalid credentials. Please check the email and password.
 * Hint: Check its email and password in worldParameters.users; the build of the site makes the account "developer@example.com".
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, async function (pronounCase, handle) {
  await h.signInAs(this, handle);
});

/**
 * Log in through the sign-in form with the email address and the password of an account of the users registry, and
 * assert nothing: the step to use when the scenario is about the sign-in itself.
 *
 * Example #1: When I log in with the "administrator" user
 * Example #2: When I log in with the "developer" user
 * Example #3: When we log in with the "administrator" user
 * Example #4: And I log in with the "developer" user
 * Example #5: When log in with the "administrator" user
 *
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitLogin(this, user.email, user.password);
});

/**
 * Fill in the sign-in form with an email address and a password as typed in the step, and send it. It asserts nothing.
 * An empty value leaves the field empty.
 *
 * Example #1: When I log in as "nobody@example.com" with the password "not-the-right-one"
 * Example #2: When I log in as "developer@example.com" with the password "whatever123"
 * Example #3: When we log in as "administrator@example.com" with the password "wrong-password"
 * Example #4: And I log in as "" with the password ""
 * Example #5: When log in as "nobody@example.org" with the password "nope12345"
 *
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, async function (pronounCase, email, password) {
  if (password && !this.amSecrets.includes(password)) this.amSecrets.push(password);
  await h.dropSession(this);
  await h.submitLogin(this, email, password);
});

/**
 * Forget the browser's session on the site (its cookies, for the site's address only): a visitor.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: When I am not logged in
 * Example #5: Given I am not logged in
 *
 */
Given(/^(I am|we are) not logged in$/, async function (pronounCase) {
  await h.dropSession(this);
});

/**
 * Assert that the site knows the browser's session as an account of the users registry (by its handle), asked from
 * the site's own API, not read from the page.
 *
 * Example #1: Then I should be logged in as "administrator"
 * Example #2: Then I should be logged in as "developer"
 * Example #3: Then we should be logged in as "administrator"
 * Example #4: And I should be logged in as "developer"
 * Example #5: Then should be logged in as "administrator"
 *
 * Fails with: The session is not the "developer" account's: the site knows it as administrator@example.com.
 * Hint: Log in as "developer" first, or check the account's email in worldParameters.users.
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  const me = await h.until(async () => { const m = await h.currentUser(this); return m && h.same(m.email, user.email) ? m : null; }, h.WAIT.element);
  if (!me) {
    const now = await h.currentUser(this);
    throw h.failure(this.page, `The session is not the "${handle}" account's: ${now ? `the site knows it as ${now.email}` : 'the site knows no session'}.`, { hint: `Log in as "${handle}" first, or check the account's email in worldParameters.users.` });
  }
});

/**
 * Assert that the site knows no session for the browser (a visitor), asked from the site's own API.
 *
 * Example #1: Then I should not be logged in
 * Example #2: Then we should not be logged in
 * Example #3: And I should not be logged in
 * Example #4: But I should not be logged in
 * Example #5: Then should not be logged in
 *
 * Fails with: The site still knows the session as administrator@example.com.
 * Hint: Sign out first, or check that the sign-in was refused.
 */
Then(/^(I |we )*should not be logged in$/, async function (pronounCase) {
  const gone = await h.until(async () => !(await h.currentUser(this)), h.WAIT.element);
  if (!gone) {
    const me = await h.currentUser(this);
    throw h.failure(this.page, `The site still knows the session as ${me ? me.email : 'an account'}.`, { hint: 'Sign out first, or check that the sign-in was refused.' });
  }
});

/**
 * Sign out through the account's menu of the top bar ("Sign out"), and wait for the sign-in page.
 *
 * Example #1: When I sign out
 * Example #2: When we sign out
 * Example #3: And I sign out
 * Example #4: Then I sign out
 * Example #5: When sign out
 *
 * Fails with: The top bar has no account menu to sign out from.
 * Hint: Log in first; the account's menu is the account's name at the right of the top bar.
 */
When(/^(I |we )*sign out$/, async function (pronounCase) {
  const page = this.page;
  if (!page.url().startsWith(h.base(this)) || /\/sign-(in|up)|\/recovery/.test(page.url())) await h.go(page, h.url(this, '/'));
  await h.mainReady(page);
  const trigger = page.locator('[data-analytics="user-menu"], header button[aria-haspopup="menu"]').last();
  if (!(await h.until(() => trigger.isVisible(), h.WAIT.element))) throw h.failure(page, 'The top bar has no account menu to sign out from.', { hint: 'Log in first; the account\'s menu is the account\'s name at the right of the top bar.' });
  await trigger.click();
  const item = page.getByRole('menuitem', { name: 'Sign out', exact: true });
  await item.waitFor({ state: 'visible', timeout: h.WAIT.element });
  await h.clickAndAwait(page, item, h.WAIT.request, (r) => /\/v1\/account\/sessions/.test(r.url()));
  await h.until(() => /\/sign-in/.test(page.url()), h.WAIT.page);
  this.amSignedIn = '';
});

/**
 * Assert that the sign-in was refused: the browser stays on the sign-in form and the site shows the message (or the
 * form shows the field error) as given, in part.
 *
 * Example #1: Then the login should be refused with "Invalid credentials"
 * Example #2: Then the login should be refused with "Please check the email and password"
 * Example #3: Then the login should be refused with "Please enter a valid email address"
 * Example #4: And the login should be refused with "Password is required"
 * Example #5: Then the login should be refused with "Invalid credentials. Please check the email and password."
 *
 * Fails with: The sign-in was not refused with "Invalid credentials": the site said "Password is required".
 * Hint: The refusals of the sign-in: "Invalid credentials. Please check the email and password." and the form's field errors.
 */
Then(/^the login should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const said = await h.until(async () => { const r = await h.refusal(page, this.amNotesAt); return h.holds(r, expected) ? r : ''; }, h.WAIT.element);
  if (!said) {
    const r = await h.refusal(page, this.amNotesAt);
    throw h.failure(page, `The sign-in was not refused with "${expected}": ${r ? `the site said "${r}"` : (/\/sign-in/.test(page.url()) ? 'the site said nothing' : 'the browser left the sign-in form')}.`, { hint: 'The refusals of the sign-in: "Invalid credentials. Please check the email and password." and the form\'s field errors.' });
  }
  if (!/\/sign-in/.test(page.url())) throw h.failure(page, 'The browser left the sign-in form: the sign-in was not refused.', { hint: 'Check the account and the password the scenario sent.' });
});

/**
 * Assert that the page shows the sign-in form (its email and password fields and its "Login" button), or not.
 *
 * Example #1: Then I should see the sign-in form
 * Example #2: Then I should not see the sign-in form
 * Example #3: And we should see the sign-in form
 * Example #4: Then should see the sign-in form
 * Example #5: But I should not see the sign-in form
 *
 * Fails with: The page shows no sign-in form.
 * Hint: A visitor who opens a page of the console is sent to /sign-in.
 */
Then(/^(I |we )*should( not)* see the sign-in form$/, async function (pronounCase, not) {
  const form = h.loginForm(this.page);
  const shown = async () => (await form.email.isVisible().catch(() => false)) && (await form.button.isVisible().catch(() => false));
  const ok = await h.until(async () => (not ? !(await shown()) : await shown()), h.WAIT.element);
  if (!ok) throw h.failure(this.page, not ? 'The page still shows the sign-in form.' : 'The page shows no sign-in form.', { hint: not ? 'Log in first.' : 'A visitor who opens a page of the console is sent to /sign-in.' });
});

/**
 * Fill in the sign-up form with a name, the email address of an account of the users registry (one the site has
 * already, so the site must refuse it) and a password, and send it. It asserts nothing. The step refuses to send a form
 * for an address the registry does not hold: a sign-up the site accepted would make an account, and a suite never makes
 * one.
 *
 * Example #1: When I sign up as "Webship test outsider" with the email of the "developer" user
 * Example #2: When I sign up as "Webship test newcomer" with the email of the "administrator" user
 * Example #3: When we sign up as "Webship test outsider" with the email of the "developer" user
 * Example #4: And I sign up as "Webship test outsider" with the email of the "administrator" user
 * Example #5: When sign up as "Someone else" with the email of the "developer" user
 *
 */
When(/^(I |we )*sign up as "([^"]*)" with the email of the "([^"]*)" user$/, async function (pronounCase, name, handle) {
  const page = this.page;
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.go(page, h.url(this, '/sign-up'));
  const field = (label) => page.getByRole('textbox', { name: label, exact: true });
  if (!(await h.until(() => field('Email').isVisible(), h.WAIT.page))) throw h.failure(page, 'The site shows no sign-up form at /sign-up.', { hint: 'Open /sign-up in a browser.' });
  this.amNotesAt = (await h.notes(page)).length;
  await field('Name').fill(name);
  await field('Email').fill(user.email);
  await field('Password').fill(`${user.password}-x`);
  await h.clickAndAwait(page, page.getByRole('button', { name: 'Sign up', exact: true }), h.WAIT.request, (r) => /\/v1\/account$/.test(r.url().split('?')[0]));
});

/**
 * Assert that the sign-up was refused: the site shows the message as given, in part, and the browser stays on the
 * sign-up form.
 *
 * Example #1: Then the sign-up should be refused with "Sign up to the console is restricted"
 * Example #2: Then the sign-up should be refused with "restricted"
 * Example #3: And the sign-up should be refused with "Sign up to the console is restricted"
 * Example #4: Then the sign-up should be refused with "already exists"
 * Example #5: Then the sign-up should be refused with "contact an administrator"
 *
 * Fails with: The sign-up was not refused with "already exists": the site said "Sign up to the console is restricted. ...".
 * Hint: A console whose first account exists refuses every other sign-up; another site may refuse a taken address instead.
 */
Then(/^the sign-up should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const said = await h.until(async () => { const r = await h.refusal(page, this.amNotesAt); return h.holds(r, expected) ? r : ''; }, h.WAIT.element);
  if (!said) {
    const r = await h.refusal(page, this.amNotesAt);
    throw h.failure(page, `The sign-up was not refused with "${expected}": ${r ? `the site said "${r}"` : 'the site said nothing'}.`, { hint: 'A console whose first account exists refuses every other sign-up; another site may refuse a taken address instead.' });
  }
  if (!/\/sign-up/.test(page.url())) throw h.failure(page, 'The browser left the sign-up form.', { hint: 'Check that the site refused the sign-up.' });
});

/**
 * Ask for a password recovery link on the recovery form (/recovery) for an email address, and wait for the site's
 * answer. The link only arrives by mail: the password does not change.
 *
 * Example #1: When I ask for a password recovery link for "developer@example.com"
 * Example #2: When we ask for a password recovery link for "administrator@example.com"
 * Example #3: And I ask for a password recovery link for "developer@example.com"
 * Example #4: When ask for a password recovery link for "developer@example.com"
 * Example #5: When I ask for a password recovery link for "nobody@example.com"
 *
 * Fails with: The site shows no recovery form at /recovery.
 * Hint: Open /recovery in a browser; the sign-in form links to it as "Forgot your password?".
 */
When(/^(I |we )*ask for a password recovery link for "([^"]*)"$/, async function (pronounCase, email) {
  const page = this.page;
  await h.dropSession(this);
  await h.go(page, h.url(this, '/recovery'));
  const field = page.getByRole('textbox', { name: 'Email', exact: true });
  if (!(await h.until(() => field.isVisible(), h.WAIT.page))) throw h.failure(page, 'The site shows no recovery form at /recovery.', { hint: 'Open /recovery in a browser; the sign-in form links to it as "Forgot your password?".' });
  this.amNotesAt = (await h.notes(page)).length;
  this.amMailSince = Date.now() - 2000;
  await field.fill(email);
  await h.clickAndAwait(page, page.getByRole('button', { name: /recovery link/i }).first(), h.WAIT.request, (r) => /\/v1\/account\/recovery/.test(r.url()));
});

/**
 * Assert that the mail catcher holds a mail to an address, sent during the scenario, whose subject holds the text as
 * given (letter case ignored). The mail catcher is the one worldParameters.mailUrl names (Mailpit's API).
 *
 * Example #1: Then a mail "Password Reset" should reach "developer@example.com"
 * Example #2: Then a mail "Password Reset" should reach "administrator@example.com"
 * Example #3: And a mail "Invitation" should reach "developer@example.com"
 * Example #4: Then a mail "Reset" should reach "developer@example.com"
 * Example #5: Then a mail "password" should reach "developer@example.com"
 *
 * Fails with: No mail "Password Reset" reached "developer@example.com" during the scenario; the mails to it: "Invitation to Webship Team".
 * Hint: Check that the site sends its mail to the mail catcher (its SMTP settings) and worldParameters.mailUrl.
 */
Then(/^a mail "([^"]*)" should reach "([^"]*)"$/, async function (subject, address) {
  const since = this.amMailSince || this.amStarted || 0;
  let last = [];
  const found = await h.until(async () => {
    last = await h.mails(this, address);
    return last.some((m) => m.created >= since - 5000 && h.holds(m.subject, subject));
  }, h.WAIT.request);
  if (!found) throw h.failure(this.page, `No mail "${subject}" reached "${address}" during the scenario; the mails to it: ${h.quoted(last.map((m) => m.subject))}.`, { hint: 'Check that the site sends its mail to the mail catcher (its SMTP settings) and worldParameters.mailUrl.' });
});
