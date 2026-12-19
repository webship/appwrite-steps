#!/usr/bin/env python3
"""The test site's accounts and test data, through the back end's own API (its console API, as the console does).

  appwrite-site.py <command> <site address> [<mail catcher address>]   (the password on standard input)

Commands:
  first     the first account (administrator) and the organization only
  accounts  the accounts and the test data (each part is skipped when it is there already):
              - administrator: the first account of the console, owner of the organization "Webship";
              - developer: invited to the organization with the role Developer, the invitation accepted through the
                mail the site sent (read from the mail catcher), the password then set;
              - the project "Shop" with a web app for the site's address, its users "Jane Customer" and "John Customer",
                the database "Store" with the table "Orders" (Customer, Status, Total) and five rows, and the bucket
                "Documents" with the file "welcome.txt".
  counts    what the site holds, one line per kind (a run of the suite must leave it as it found it)
  tidy      remove what a stopped run of the suite may leave: what is named "Webship test ..."
  cancel    remove the account developer from the organization and from the console

Only the standard library: it runs on the host or in the project's web container. The password is read from standard
input and never printed. The mail catcher is Mailpit's API (default http://127.0.0.1:8025, inside the web container).
"""
import http.cookiejar
import json
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ORGANIZATION = ('webship', 'Webship')
PROJECT = ('shop', 'Shop')
DATABASE = ('store', 'Store')
TABLE = ('orders', 'Orders')
BUCKET = ('documents', 'Documents')
ACCOUNTS = [
    # handle, email, role in the organization
    ('administrator', 'administrator@example.com', 'owner'),
    ('developer', 'developer@example.com', 'developer'),
]
PROJECT_USERS = [
    ('jane', 'Jane Customer', 'jane@example.org'),
    ('john', 'John Customer', 'john@example.org'),
]
ROWS = [
    ('acme', 'Acme Corp', 'new', 120),
    ('beta', 'Beta Foods', 'paid', 80),
    ('cobalt', 'Cobalt Ltd', 'shipped', 300),
    ('delta', 'Delta Shop', 'new', 45),
    ('echo', 'Echo Trading', 'paid', 150),
]
PREFIX = 'Webship test'
# The id of the organization, once known.
ORG = [ORGANIZATION[0]]


class Site:
    def __init__(self, base, mail):
        self.base = base.rstrip('/')
        self.mail = mail.rstrip('/')
        self.context = ssl.create_default_context()
        self.context.check_hostname = False
        self.context.verify_mode = ssl.CERT_NONE
        self.new_session()

    def new_session(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.jar), urllib.request.HTTPSHandler(context=self.context))

    def call(self, method, path, body=None, project='console', admin=False, organization=None, raw=None,
             content_type='application/json', ok=(200, 201, 202, 204)):
        headers = {'X-Appwrite-Project': project, 'Accept': 'application/json', 'Origin': self.base,
                   'X-Appwrite-Response-Format': '1.8.0'}
        if admin:
            headers['X-Appwrite-Mode'] = 'admin'
        if organization:
            headers['X-Appwrite-Organization'] = organization
        data = raw
        if body is not None:
            data = json.dumps(body).encode()
        if data is not None:
            headers['Content-Type'] = content_type
        request = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with self.opener.open(request, timeout=60) as response:
                status, text = response.status, response.read().decode()
        except urllib.error.HTTPError as error:
            status, text = error.code, error.read().decode()
        out = json.loads(text) if text.strip().startswith(('{', '[')) else {}
        if status not in ok:
            raise ApiError(status, method, path, out.get('message', text[:200]), out.get('type', ''))
        return out

    def sign_in(self, email, password):
        self.new_session()
        self.call('POST', '/v1/account/sessions/email', {'email': email, 'password': password})

    def project(self, method, path, body=None, **kw):
        return self.call(method, path, body, project=PROJECT[0], admin=True, **kw)


class ApiError(Exception):
    def __init__(self, status, method, path, message, kind):
        super().__init__('%s %s answered %s: %s' % (method, path, status, message))
        self.status = status
        self.kind = kind


def query(*items):
    return '&'.join('queries[%d]=%s' % (i, urllib.parse.quote(json.dumps(q))) for i, q in enumerate(items))


def every(site, path, key, **kw):
    """Every item of a list of the API (100 a page)."""
    out, offset = [], 0
    while True:
        sep = '&' if '?' in path else '?'
        page = site.call('GET', path + sep + query({'method': 'limit', 'values': [100]}, {'method': 'offset', 'values': [offset]}), **kw)
        items = page.get(key, [])
        out += items
        offset += len(items)
        if not items or offset >= page.get('total', 0):
            return out


def wait_available(site, path, budget=90):
    """A column is made in the background: wait until its status is available."""
    end = time.time() + budget
    while time.time() < end:
        column = site.project('GET', path)
        if column.get('status') == 'available':
            return
        if column.get('status') == 'failed':
            raise SystemExit('The column %s failed: %s' % (path, column.get('error', '')))
        time.sleep(1)
    raise SystemExit('The column %s was not made in time.' % path)


def admin_session(site, password):
    email = ACCOUNTS[0][1]
    try:
        site.sign_in(email, password)
        return
    except ApiError as error:
        if error.status != 401:
            raise
    # No such account yet: the first account of the console (the only one that may sign up by itself).
    site.call('POST', '/v1/account', {'userId': 'administrator', 'email': email, 'password': password, 'name': 'administrator'})
    site.sign_in(email, password)
    print('Made the account administrator (%s), the first of the console.' % email)


def organization(site, make=True):
    """The organization of the console (a self-hosted console has one): its id. Made, or named "Webship"."""
    teams = every(site, '/v1/teams', 'teams')
    if teams:
        team = teams[0]
        if make and team['name'] != ORGANIZATION[1]:
            site.call('PUT', '/v1/teams/%s' % team['$id'], {'name': ORGANIZATION[1]})
        ORG[0] = team['$id']
        return ORG[0]
    if not make:
        raise SystemExit('The console has no organization yet: run the accounts command first.')
    site.call('POST', '/v1/teams', {'teamId': ORGANIZATION[0], 'name': ORGANIZATION[1]})
    print('Made the organization "%s".' % ORGANIZATION[1])
    ORG[0] = ORGANIZATION[0]
    return ORG[0]


def mail_link(site, email, since):
    """The link of the newest mail to an address in the mail catcher, sent after a time (seconds since the epoch)."""
    end = time.time() + 60
    while time.time() < end:
        try:
            with urllib.request.urlopen(site.mail + '/api/v1/search?query=' + urllib.parse.quote('to:' + email), timeout=10) as r:
                found = json.load(r).get('messages', [])
        except Exception:
            found = []
        for message in found:
            created = message.get('Created', '')
            stamp = time.mktime(time.strptime(created[:19], '%Y-%m-%dT%H:%M:%S')) - time.timezone if created else 0
            if stamp + 5 < since:
                continue
            with urllib.request.urlopen(site.mail + '/api/v1/message/' + message['ID'], timeout=10) as r:
                body = json.load(r)
            text = (body.get('Text') or '') + ' ' + (body.get('HTML') or '')
            match = re.search(r'https?://[^\s"\'<>]*membershipId=[^\s"\'<>]*', text)
            if match:
                return match.group(0).replace('&amp;', '&')
        time.sleep(2)
    raise SystemExit('No invitation reached the mail catcher for %s.' % email)


def member(site, password, handle, email, role):
    memberships = every(site, '/v1/teams/%s/memberships' % ORG[0], 'memberships')
    mine = [m for m in memberships if m.get('userEmail') == email]
    if mine and mine[0].get('confirm'):
        if role not in mine[0].get('roles', []):
            site.call('PATCH', '/v1/teams/%s/memberships/%s' % (ORG[0], mine[0]['$id']), {'roles': [role]})
        return False
    if mine:
        site.call('DELETE', '/v1/teams/%s/memberships/%s' % (ORG[0], mine[0]['$id']))
    since = time.time()
    invited = site.call('POST', '/v1/teams/%s/memberships' % ORG[0],
                        {'email': email, 'roles': [role], 'name': handle, 'url': site.base + '/invite'})
    link = urllib.parse.urlparse(mail_link(site, email, since))
    params = dict(urllib.parse.parse_qsl(link.query))
    other = Site(site.base, site.mail)
    other.call('PATCH', '/v1/teams/%s/memberships/%s/status' % (ORG[0], invited['$id']),
               {'userId': params['userId'], 'secret': params['secret']})
    # An account made by an invitation has no password yet: it sets one without the old one.
    other.call('PATCH', '/v1/account/password', {'password': password})
    other.call('PATCH', '/v1/account/name', {'name': handle})
    print('Made the account %s (%s), role %s, through an invitation.' % (handle, email, role))
    return True


def project(site):
    projects = every(site, '/v1/organization/projects', 'projects', organization=ORG[0])
    if not any(p['$id'] == PROJECT[0] for p in projects):
        site.call('POST', '/v1/organization/projects', {'projectId': PROJECT[0], 'name': PROJECT[1]}, organization=ORG[0])
        print('Made the project "%s".' % PROJECT[1])
    host = urllib.parse.urlparse(site.base).hostname
    platforms = site.call('GET', '/v1/project/platforms', project=PROJECT[0], admin=True).get('platforms', [])
    if not any(p.get('hostname') == host for p in platforms):
        site.call('POST', '/v1/project/platforms/web', {'platformId': 'site', 'name': 'The test site', 'hostname': host},
                  project=PROJECT[0], admin=True)


def project_data(site, password):
    users = every(site, '/v1/users', 'users', project=PROJECT[0], admin=True)
    for user_id, name, email in PROJECT_USERS:
        if not any(u['$id'] == user_id for u in users):
            site.project('POST', '/v1/users', {'userId': user_id, 'email': email, 'password': password, 'name': name})
    db = '/v1/tablesdb/' + DATABASE[0]
    try:
        site.project('GET', db)
    except ApiError as error:
        if error.status != 404:
            raise
        site.project('POST', '/v1/tablesdb', {'databaseId': DATABASE[0], 'name': DATABASE[1]})
    table = db + '/tables/' + TABLE[0]
    try:
        site.project('GET', table)
    except ApiError as error:
        if error.status != 404:
            raise
        site.project('POST', db + '/tables', {'tableId': TABLE[0], 'name': TABLE[1], 'permissions': [], 'rowSecurity': False})
    columns = {c['key'] for c in site.project('GET', table + '/columns').get('columns', [])}
    wanted = [
        ('customer', 'varchar', {'key': 'customer', 'size': 128, 'required': True}),
        ('status', 'enum', {'key': 'status', 'elements': ['new', 'paid', 'shipped'], 'required': False}),
        ('total', 'integer', {'key': 'total', 'required': False}),
    ]
    for key, kind, body in wanted:
        if key not in columns:
            try:
                site.project('POST', '%s/columns/%s' % (table, kind), body)
            except ApiError as error:
                if kind == 'varchar' and error.status == 404:
                    site.project('POST', '%s/columns/string' % table, body)
                else:
                    raise
        wait_available(site, '%s/columns/%s' % (table, key))
    rows = {r['$id'] for r in every(site, table + '/rows', 'rows', project=PROJECT[0], admin=True)}
    for row_id, customer, status, total in ROWS:
        if row_id not in rows:
            site.project('POST', table + '/rows', {'rowId': row_id, 'data': {'customer': customer, 'status': status, 'total': total}})
    bucket = '/v1/storage/buckets/' + BUCKET[0]
    try:
        site.project('GET', bucket)
    except ApiError as error:
        if error.status != 404:
            raise
        site.project('POST', '/v1/storage/buckets', {'bucketId': BUCKET[0], 'name': BUCKET[1], 'fileSecurity': False})
    files = every(site, bucket + '/files', 'files', project=PROJECT[0], admin=True)
    if not any(f['$id'] == 'welcome' for f in files):
        boundary = 'webshiptestboundary'
        parts = [
            '--%s\r\nContent-Disposition: form-data; name="fileId"\r\n\r\nwelcome\r\n' % boundary,
            '--%s\r\nContent-Disposition: form-data; name="file"; filename="welcome.txt"\r\nContent-Type: text/plain\r\n\r\nWelcome to the test site.\n\r\n' % boundary,
            '--%s--\r\n' % boundary,
        ]
        site.project('POST', bucket + '/files', raw=''.join(parts).encode(),
                     content_type='multipart/form-data; boundary=' + boundary)


def first(site, password):
    admin_session(site, password)
    organization(site)
    print('The first account (administrator) and the organization "%s" are in the site.' % ORGANIZATION[1])


def accounts(site, password):
    admin_session(site, password)
    organization(site)
    for handle, email, role in ACCOUNTS[1:]:
        member(site, password, handle, email, role)
    project(site)
    project_data(site, password)
    print('The accounts (administrator, developer) and the test data (project "Shop") are in the site.')


def counts(site, password):
    admin_session(site, password)
    organization(site, make=False)
    lines = []
    members = every(site, '/v1/teams/%s/memberships' % ORG[0], 'memberships')
    lines.append('members: ' + ', '.join(sorted('%s=%s' % (m.get('userEmail'), '+'.join(m.get('roles', []))) for m in members)))
    teams = every(site, '/v1/teams', 'teams')
    lines.append('organizations: ' + ', '.join(sorted(t['name'] for t in teams)))
    projects = every(site, '/v1/organization/projects', 'projects', organization=ORG[0])
    lines.append('projects: ' + ', '.join(sorted(p['name'] for p in projects)))
    users = every(site, '/v1/users', 'users', project=PROJECT[0], admin=True)
    lines.append('project users: ' + ', '.join(sorted('%s <%s>' % (u['name'], u['email']) for u in users)))
    databases = every(site, '/v1/tablesdb', 'databases', project=PROJECT[0], admin=True)
    lines.append('databases: ' + ', '.join(sorted(d['name'] for d in databases)))
    for d in databases:
        tables = every(site, '/v1/tablesdb/%s/tables' % d['$id'], 'tables', project=PROJECT[0], admin=True)
        for t in tables:
            rows = every(site, '/v1/tablesdb/%s/tables/%s/rows' % (d['$id'], t['$id']), 'rows', project=PROJECT[0], admin=True)
            columns = site.project('GET', '/v1/tablesdb/%s/tables/%s/columns' % (d['$id'], t['$id'])).get('columns', [])
            lines.append('table %s/%s: columns %s; rows %s' % (d['name'], t['name'], ', '.join(c['key'] for c in columns),
                                                           ', '.join(sorted(str(r.get('customer', r['$id'])) for r in rows))))
    buckets = every(site, '/v1/storage/buckets', 'buckets', project=PROJECT[0], admin=True)
    for b in buckets:
        files = every(site, '/v1/storage/buckets/%s/files' % b['$id'], 'files', project=PROJECT[0], admin=True)
        lines.append('bucket %s: %s' % (b['name'], ', '.join(sorted(f['name'] for f in files))))
    print('\n'.join(lines))


def tidy(site, password):
    admin_session(site, password)
    organization(site, make=False)
    named = lambda text: str(text or '').startswith(PREFIX)
    removed = 0
    for p in every(site, '/v1/organization/projects', 'projects', organization=ORG[0]):
        if named(p['name']):
            site.call('DELETE', '/v1/organization/projects/' + p['$id'], organization=ORG[0]); removed += 1
    for u in every(site, '/v1/users', 'users', project=PROJECT[0], admin=True):
        if named(u['name']):
            site.project('DELETE', '/v1/users/' + u['$id']); removed += 1
    for d in every(site, '/v1/tablesdb', 'databases', project=PROJECT[0], admin=True):
        if named(d['name']):
            site.project('DELETE', '/v1/tablesdb/' + d['$id']); removed += 1
            continue
        for t in every(site, '/v1/tablesdb/%s/tables' % d['$id'], 'tables', project=PROJECT[0], admin=True):
            if named(t['name']):
                site.project('DELETE', '/v1/tablesdb/%s/tables/%s' % (d['$id'], t['$id'])); removed += 1
                continue
            for r in every(site, '/v1/tablesdb/%s/tables/%s/rows' % (d['$id'], t['$id']), 'rows', project=PROJECT[0], admin=True):
                if named(r.get('customer')):
                    site.project('DELETE', '/v1/tablesdb/%s/tables/%s/rows/%s' % (d['$id'], t['$id'], r['$id'])); removed += 1
    for b in every(site, '/v1/storage/buckets', 'buckets', project=PROJECT[0], admin=True):
        if named(b['name']):
            site.project('DELETE', '/v1/storage/buckets/' + b['$id']); removed += 1
            continue
        for f in every(site, '/v1/storage/buckets/%s/files' % b['$id'], 'files', project=PROJECT[0], admin=True):
            if f['$id'] != 'welcome':
                site.project('DELETE', '/v1/storage/buckets/%s/files/%s' % (b['$id'], f['$id'])); removed += 1
    print('Removed %d things a run left.' % removed)


def cancel(site, password):
    admin_session(site, password)
    organization(site, make=False)
    for m in every(site, '/v1/teams/%s/memberships' % ORG[0], 'memberships'):
        if m.get('userEmail') != ACCOUNTS[0][1]:
            site.call('DELETE', '/v1/teams/%s/memberships/%s' % (ORG[0], m['$id']))
            print('Removed %s from the organization.' % m.get('userEmail'))


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ('first', 'accounts', 'counts', 'tidy', 'cancel'):
        raise SystemExit(__doc__)
    password = sys.stdin.readline().rstrip('\n')
    if not password:
        raise SystemExit('The password is read from standard input.')
    site = Site(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 'http://127.0.0.1:8025')
    try:
        {'first': first, 'accounts': accounts, 'counts': counts, 'tidy': tidy, 'cancel': cancel}[sys.argv[1]](site, password)
    except ApiError as error:
        raise SystemExit(str(error).replace(password, '…'))


if __name__ == '__main__':
    main()
