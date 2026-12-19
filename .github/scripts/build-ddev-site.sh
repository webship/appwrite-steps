#!/usr/bin/env bash
# Builds the site the suite runs against, in a DDEV project: the open-source back end from its official images, as
# services of the project, behind the project's web server:
#
#   - https://<project>.ddev.site/        the console: sign in, the organization, its projects and their services
#   - https://<project>.ddev.site/v1/...  the back end's API (and /v1/realtime, its live connection)
#
# The compose file comes from the back end's own installer (its image run with --no-start, so it writes the files and
# starts nothing). The services a test site does not need are left out (see site/appwrite-compose.py), each container
# has a memory cap, the site's outgoing mail goes to the project's mail catcher (Mailpit), and the abuse limits are off
# (a suite signs in many times). Its files and databases are in volumes of the project, removed with it.
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                                             (default appwritesteps)
#   SITE_DIR          the project folder                                                (default a new temporary folder)
#   APPWRITE_VERSION  the release of the official image, a tag such as 2.8.1            (default 2.8.1)
#   ACCOUNT_PASSWORD  the password of the accounts below                                (default dD.123123ddd)
#   ACCOUNTS_ONLY     1: build nothing, put the accounts and the test data of the site in SITE_DIR back
#   COUNTS_ONLY       1: build nothing, print what the site of SITE_DIR holds
#   TIDY_ONLY         1: build nothing, remove what a stopped run of the suite may leave (named "Webship test ...")
#   START_LOCK        a lock file to hold (flock) around the start of the project          (default none)
#
# The accounts are configuration: this script makes them through the site's own API (the passwords go on standard
# input, never into the project's files), and cucumber.js names them; the features never create or delete one.
#   administrator  (administrator@example.com)  the first account of the console, owner of the organization "Webship"
#   developer      (developer@example.com)      member of the organization, role Developer (it may not invite)
# The test data: the project "Shop" with its users Jane Customer and John Customer, the database "Store" with the table
# "Orders" (customer, status, total) and five rows, and the bucket "Documents" with the file "welcome.txt".
#
# Nothing hosted and no account anywhere: the self-hosted edition only.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-appwritesteps}"
APPWRITE_VERSION="${APPWRITE_VERSION:-2.8.1}"
ACCOUNT_PASSWORD="${ACCOUNT_PASSWORD:-dD.123123ddd}"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
PACK_SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../site" && pwd)"
HOST="${PROJECT_NAME}.ddev.site"
APP_URL="https://${HOST}"

case "$APPWRITE_VERSION" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "APPWRITE_VERSION is an image tag such as 2.8.1, not ${APPWRITE_VERSION}." >&2; exit 1 ;; esac

# The site's own API, through the project's address, and its mail catcher (Mailpit, for the invitations the build
# accepts); the password on standard input.
site_api() {
  printf '%s\n' "$ACCOUNT_PASSWORD" | python3 "${PACK_SITE}/appwrite-site.py" "$1" "$APP_URL" "https://${HOST}:8026"
}

# Wait until the API answers its health check and the console its first page, from inside the web container.
wait_for_site() {
  local attempt
  for attempt in $(seq 1 200); do
    if ddev exec "curl -fsS http://appwrite/v1/health/version" < /dev/null 2>/dev/null | grep -q version \
      && ddev exec "curl -fsS -o /dev/null http://appwrite-console:3000/" < /dev/null > /dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  echo "The site did not come up; the end of its log:" >&2
  ddev logs -s appwrite --tail 80 < /dev/null >&2 || true
  return 1
}

mkdir -p "$SITE_DIR"
cd "$SITE_DIR"

if [ "${COUNTS_ONLY:-}" = "1" ]; then site_api counts; exit 0; fi
if [ "${TIDY_ONLY:-}" = "1" ]; then site_api tidy; exit 0; fi
if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then site_api accounts; exit 0; fi

# A project of this name from an earlier build goes first, with its containers and volumes.
if ddev describe "$PROJECT_NAME" > /dev/null 2>&1; then
  ddev delete -Oy "$PROJECT_NAME" < /dev/null
fi
rm -rf .ddev public installer

# A generic project whose web server passes every request on: no database container of the container tool's own,
# Node.js 24 for a test suite run in the web container.
mkdir -p public installer
ddev config --project-type=generic --webserver-type=nginx-fpm --docroot=public --project-name="$PROJECT_NAME" \
  --omit-containers=db --nodejs-version=24 < /dev/null

# The back end's own installer writes its compose file and its .env (new secrets for each build) and starts nothing.
docker run --rm -e DO_NOT_TRACK=1 -v "${SITE_DIR}/installer:/usr/src/code/appwrite:rw" --entrypoint=install \
  "appwrite/appwrite:${APPWRITE_VERSION}" --interactive=N --no-start=true --database=mariadb --topology=combined \
  --domain="$HOST" < /dev/null
# The installer's container writes as root; the files become the user's (through a container, no sudo).
docker run --rm -v "${SITE_DIR}/installer:/data" "appwrite/appwrite:${APPWRITE_VERSION}" \
  chown -R "$(id -u):$(id -g)" /data < /dev/null > /dev/null 2>&1 || true
chmod 600 installer/.env

python3 "${PACK_SITE}/appwrite-compose.py" installer .ddev \
  "_APP_DOMAIN=${HOST}" "_APP_DOMAIN_TARGET=${HOST}" "_APP_CONSOLE_URL=${APP_URL}" \
  _APP_WORKER_PER_CORE=1 _APP_OPTIONS_ABUSE=disabled _APP_EMBEDDING=disabled _APP_CONSOLE_SESSION_ALERTS=disabled \
  _APP_SMTP_HOST=web _APP_SMTP_PORT=1025 _APP_SMTP_SECURE= \
  "_APP_SYSTEM_EMAIL_NAME=Webship test site" _APP_SYSTEM_EMAIL_ADDRESS=noreply@example.com \
  _APP_SYSTEM_TEAM_EMAIL=team@example.com _APP_SYSTEM_SECURITY_EMAIL_ADDRESS=certs@example.com > /dev/null

mkdir -p .ddev/nginx_full
cp "${PACK_SITE}/nginx-site.conf" .ddev/nginx_full/nginx-site.conf

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y < /dev/null
else
  ddev start -y < /dev/null
fi
echo "Waiting for the site (${APPWRITE_VERSION}): it makes its databases on the first start."
wait_for_site

echo "Making the accounts and the test data through the site's own API."
site_api accounts

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$APP_URL" >> "$GITHUB_ENV"
fi
echo "Built the back end ${APPWRITE_VERSION} at ${APP_URL}"
