<p align="center"><img src="https://raw.githubusercontent.com/webship/appwrite-steps/2.0.x/assets/logo.svg" alt="Appwrite logo" width="128"></p>

# appwrite-steps

[![Test](https://github.com/webship/appwrite-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/appwrite-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/appwrite-steps) · [GitHub](https://github.com/webship/appwrite-steps) · [Issues](https://github.com/webship/appwrite-steps/issues) · [Changelog](https://github.com/webship/appwrite-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing Appwrite, the open-source back end (its self-hosted console), with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack covers what people do in the console:

- **signing in and out**: an account of the users registry by its handle, the sign-in form and its refusals, who the
  session is, signing out, the sign-up's refusal, and the password recovery mail (read from the mail catcher);
- **the organization**: its name, its projects, its members and their roles, and the invitation a developer may not
  send;
- **a project**: its sections from the project menu, the heading and the tabs of a page, a database, a table, a
  bucket, a user;
- **a page's list**: its rows, a cell by its column, a column from top to bottom, its count, its search, a row's
  actions;
- **the dialogs** that create, update and delete (their fields, a file to upload, their buttons), the question of a
  confirmation, the messages the site shows, and the buttons a role sees.

The console is a single-page application. It keeps the session in a cookie of the site's address, opens its forms in
dialogs, and tells what an action did in a message that shows for a few seconds (the pack notes each one as it shows).
Every step waits for the page's load, for the requests it sends to come back, and for what it looks for. No step waits
on the clock.

What a scenario makes is removed at its end, even when it fails, through the site's own API by the manager account: the
rows, users, tables, buckets and databases named "Webship test ...", and the files named "webship-test...".

No step phrase names the platform: a scenario reads `When I choose "Update" on the row with "Webship test Zeta"` and
`Then I should see the success message "Row updated successfully"`.

The pack tests the self-hosted edition only, on your own machine: no hosted service and no account of the vendor.
Appwrite is under the BSD-3-Clause licence; the pack only runs it, and none of its code is in this repository.

CI builds a real site with [DDEV](https://ddev.com) on the runner (the official images of Appwrite 2.8.1, from the
compose file its own installer writes, with MariaDB, Redis and ClickHouse; the accounts and the project of the suite),
runs the whole suite against it twice on every push and pull request, checks after each run that the site holds what
it held before, then runs the assertions that must fail. See [The test site](#the-test-site) and
[`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "developer" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the form, then its session is put back |
| `When I log in with the "administrator" user` | Fills and sends the sign-in form, and asserts nothing: for scenarios about the sign-in itself |
| `When I log in as "developer@example.com" with the password "…"` | The sign-in form with an email address and a password as typed |
| `Given I am not logged in` | The browser forgets its session on the site: a visitor |
| `Then I should be logged in as "developer"` / `Then I should not be logged in` | The site's own API knows the session as that account, or none |
| `When I sign out` | The account's menu and its "Sign out" |
| `Then the login should be refused with "…"` / `Then the sign-up should be refused with "…"` | The form refused what it was sent |
| `Then I should see the sign-in form` / `should not see` | The sign-in form |

```gherkin
Scenario: The owner signs in and out
  Given I am not logged in
  When I log in with the "administrator" user
  Then I should be logged in as "administrator"
  When I sign out
  Then I should not be logged in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site runs
in the containers of one DDEV project, each capped in memory; together they use about 2 GB. Their images take about
6 GB on disk (the console's image alone is 2 GB).

**1. The site.** Either way makes the same site: Appwrite 2.8.1, the accounts `administrator` and `developer` (each
`@example.com`), and the project "Shop" (see [The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password `dD.123123ddd`:

```bash
git clone https://github.com/webship/appwrite-steps.git
SITE_DIR="$PWD/appwrite-site" appwrite-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://appwritesteps.ddev.site`, its mail catcher at `https://appwritesteps.ddev.site:8026`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for
this platform builds the same site in a sites folder and wires this pack into the testing setup of the site. Its
accounts are the same two, with the workspace's shared password. A new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-appwrite --with-needs
bash core/scripts/plugins.sh --activate appwrite --with-needs
bash core/scripts/plugins.sh --install appwrite
bash dev/cmd-appwrite-project.sh appwritesite --install --add-users
bash dev/cmd-tools-testing.sh appwritesite --run
```

That site answers at `https://appwritesite.ddev.site`.

**2. A test project.**

```bash
mkdir site-tests && cd site-tests
npm init -y
npm install --save-dev webship-js @webship-js/appwrite-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/appwrite-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // Browser messages that are not the app's fault (see "What the site does that a suite meets").
  javascript: { mode: 'warn', levels: ['error'], ignore: 'status of (400|401|404|409|501)|Sign (in|up) error' },
  launchUrl: process.env.LAUNCH_URL || 'https://appwritesteps.ddev.site',
  // The mail catcher's API (Mailpit): by default the site's address on port 8026.
  mailUrl: process.env.MAIL_URL || 'https://appwritesteps.ddev.site:8026',
  // The account that removes what a scenario made, through the site's API: an owner of the organization.
  manager: 'administrator',
  users: {
    administrator: { name: 'administrator', email: 'administrator@example.com', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd' },
    developer: { name: 'developer', email: 'developer@example.com', password: process.env.CMS_DEVELOPER_PASSWORD || 'dD.123123ddd' },
  },
  // How long the steps wait, in ms (webship-js's waitBudget): `step` for something on the page, `page` for a page or an
  // answer of the site's API, `lookup` for a request a form may not send. WEBSHIP_WAIT_<KIND> changes one.
  timeouts: { lookup: 5000, step: 10000, page: 30000 },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

The pack needs webship-js 2.0.23 or later: its waits are webship-js's `waitBudget`, `readUntil` and `smartSettle`.

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/appwrite-steps/tests/features/`, with the file the storage feature uploads in
`tests/fixtures/`) into your `tests/`, or write one:

```gherkin
Feature: The orders
  Scenario: A developer reads an order
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"
    Then the row with "Beta Foods" should show "paid" in the column "status"
```

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://appwritesteps.ddev.site npx cucumber-js
LAUNCH_URL=https://appwritesite.ddev.site npx cucumber-js       # the Workspace's site
npx cucumber-js tests/features/databases.feature                # one feature
CUCUMBER_TAGS=@storage npx cucumber-js                          # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/appwrite-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-appwrite`](https://github.com/webship/workspace-appwrite) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-appwrite#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Signing in and the account

| Step | What it does |
| --- | --- |
| `When I sign up as "Webship test outsider" with the email of the "developer" user` | The sign-up form, with an address the site has already: a site must refuse it |
| `When I ask for a password recovery link for "developer@example.com"` | The recovery form; the password does not change |
| `Then a mail "Password Reset" should reach "developer@example.com"` | A mail sent during the scenario, read from the mail catcher's API |

### The organization and a project

| Step | What it does |
| --- | --- |
| `When I go to the organization` / `Then the organization should be named "Webship"` | The organization's page and its heading |
| `Then the organization should list the project "Shop"` / `should not list` | The project cards |
| `When I go to the members of the organization` / `Then the member "developer" should have the role "Developer"` | The members and their roles |
| `When I invite "newcomer@example.com" to the organization` / `Then the invitation should be refused with "…"` | The "Invite" dialog, sent only by a role that may not invite |
| `When I open the project "Shop"` / `When I open "Databases" in the project menu` | A project, and a section of its menu |
| `Then the page heading should be "Orders"` | The page's main title (it starts with the text) |
| `When I open the tab "Users"` / `Then the tab "Rows" should be selected` | A page's tabs |
| `When I open the database "Store"` / `the table "Orders"` / `the bucket "Documents"` / `the user "Jane Customer"` | A place of a section |

### A list and its dialogs

| Step | What it does |
| --- | --- |
| `Then the list should show a row with "Beta Foods"` / `should not show` / `Then the list should show 5 rows` | The rows of the page's list |
| `Then the row with "Beta Foods" should show "paid" in the column "status"` | A cell, by the row and the column's header |
| `Then the column "total" should read "150, 45, 300, 80, 120"` | A column from top to bottom |
| `When I search the list for "Jane"` | The list's search box |
| `When I choose "Update" on the row with "Webship test Zeta"` | A row's "Actions" menu |
| `When I open the dialog "Create row"` / `Then the dialog "Create row" should be open` / `Then no dialog should be open` | A dialog opened from a button of the page |
| `When I fill in the dialog field "customer" with "…"` / `When I choose the file "webship-test-note.txt" in the dialog` | A field of the open dialog, by its label; a file of `tests/fixtures/` |
| `When I press "Create row" in the dialog` / `When I close the dialog` | A button of the dialog, and the site's answer |
| `Then the dialog should ask "Are you sure you want to delete 1 row?"` | The confirmation of a deletion |
| `Then I should see the success message "Row created successfully"` / `the error message` / `should not see` | A message shown since the page loaded |
| `Then I should see the button "Create row"` / `should not see` | A button a role sees (enabled) |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one. The sign-up and the
  invitation are tested through their refusals only: the steps refuse to send a sign-up for an address the site does
  not hold, and an invitation from an owner.
- **What a scenario makes, it removes**, at its end and even when it fails: name its rows and users "Webship test ...",
  and its files "webship-test...".
- **The manager is an owner of the organization**: the clean-up uses the site's API with its account, never a step.
- **The test data is read, never changed**: a scenario that updates or deletes a row adds one of its own first.

## What the site does that a suite meets

- A self-hosted console holds one organization, and once its first account exists it refuses every sign-up ("Sign up
  to the console is restricted"); other accounts join by an invitation of an owner. The roles it gives: Owner and
  Developer. A developer may not invite.
- The session is a cookie of the site's address. The pack forgets it by that address only, never the browser's other
  cookies.
- A project's card lays its link over the card, under a chart: the step follows the link the card names.
- The console keeps a hidden navigation dialog in the page; the steps only read a dialog that shows.
- A message shows for a few seconds: the page notes each one as it shows. The upload of a file shows none.
- The value of a choice column is typed in a text field; the site refuses a value the column does not allow when the
  dialog is sent.
- The browser logs errors that are not the app's fault, which `cucumber.js` leaves out: a visitor's page asks who is
  signed in (401), every page of a self-hosted console asks for its plans (404), a database page for its migrations
  (404), and the refusals a suite tests answer 400, 401, 409 or 501 and log "Sign in error" or "Sign up error".

## Users and roles

The accounts this suite signs in as, each with a real role of the organization (the build makes them with the site's
own API).

| User | Role in the organization | What they can do |
| --- | --- | --- |
| `administrator` | Owner (the first account of the console) | Everything, the members and the invitations among it |
| `developer` | Developer | Every project and its resources; no invitations and no member management |

Roles as Appwrite documents them: https://appwrite.io/docs/advanced/security/roles

## Test users

| Handle | Role | Used for |
| --- | --- | --- |
| `administrator` | Owner | the organization and its members, and the clean-up through the site's API |
| `developer` | Developer | the project's databases, users and files, and the refused invitation |

## The test site

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`generic`, no
database container of DDEV's own):

1. Appwrite's own installer (its image, run with `--no-start`) writes the compose file and the settings of the release
   (MariaDB, the combined workers), with new secrets for each build, and starts nothing;
2. [`site/appwrite-compose.py`](site/appwrite-compose.py) turns them into services of the project, each capped in
   memory, and leaves out what a test site does not need: the installer's own proxy, the MQTT gateway, the runtimes of
   functions and sites (so a function or a site cannot be deployed), and the optional AI services. The site sends its
   mail to the project's mail catcher, and its abuse limits are off (a suite signs in many times);
3. the project's web server passes the requests on ([`site/nginx-site.conf`](site/nginx-site.conf)): the live
   connection at `/v1/realtime`, the API at `/v1`, the console at every other address;
4. through the site's own API, by the site script ([`site/appwrite-site.py`](site/appwrite-site.py)): the first account
   `administrator` and the organization "Webship", the account `developer` invited with the role Developer (the
   invitation accepted through the mail the site sent), and the project "Shop": its users Jane Customer and John
   Customer, the database "Store" with the table "Orders" (customer, status, total) and five rows, and the bucket
   "Documents" with the file "welcome.txt".

The site script reads the password on stdin, never on a command line. `COUNTS_ONLY=1` prints what the site holds
(members, projects, users, tables and their rows, buckets and their files); `ACCOUNTS_ONLY=1` puts the accounts and the
test data back; `TIDY_ONLY=1` removes what a stopped run may leave.

## Learned from the platform's own tests

The console's own Playwright suite (`apps/console/e2e` of the appwrite/appwrite repository: its sign-in set-up, its
smoke tests and its TablesDB tests) gave these flows and their signals: the sign-in that waits on the session request,
the databases list, a table's rows, columns and their kinds, and the readiness of each page by its heading. The pack's
code is its own.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the site is not (an account the
session is not, a name the organization does not have, a project it does not list, a role a member does not have, a
section the project menu does not have, a row the list does not show, a value a cell does not hold, a mail that was not
sent …). `npm run test:must-fail` runs them and checks that each one fails with its message and a hint, so a step that
would pass anywhere is caught.

## Logo

The logo is the Appwrite icon from [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), in the brand colour the
set lists (#FD366E). Appwrite and its logo are trademarks of their owner; the logo is shown only to name the software
the pack tests, and is not covered by the pack's licence.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).
