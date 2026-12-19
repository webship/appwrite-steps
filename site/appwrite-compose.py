#!/usr/bin/env python3
"""Turns the compose file and the .env that the back end's own installer writes (its image, run with --no-start) into
services of a DDEV project: .ddev/docker-compose.appwrite.yaml.

  appwrite-compose.py <installer folder> <.ddev folder> [NAME=value ...]

- every value is written out (the installer's .env, then the NAME=value given here win);
- each container is named ddev-<project>-<service> and labelled for the project, on the project's network, with a
  memory cap;
- the services a test site does not need are left out: the installer's own proxy (the project's web server passes the
  requests on instead), the MQTT gateway, the function and site runtimes (executor, orchestrator, browser), and the
  optional AI services (embedding, autogravity);
- the volumes are named ddev-<project>-<volume>, so that deleting the project removes them.
"""
import os
import re
import shutil
import sys

import yaml

LEFT_OUT = {
    'traefik', 'appwrite-mqtt', 'appwrite-browser', 'openruntimes-executor', 'orchestrator',
    'appwrite-embedding', 'appwrite-autogravity', 'appwrite-reviews',
}
# Memory caps (the site uses about 2 GB in all with these).
MEMORY = {
    'appwrite': '1g', 'appwrite-worker': '1g', 'clickhouse': '1g', 'mariadb': '768m', 'appwrite-console': '512m',
    'redis': '384m',
}
DEFAULT_MEMORY = '384m'
# Settings of the helper services that would otherwise start a worker per processor of the machine.
EXTRA_ENV = {
    'appwrite-exiftool': ['MAX_CONCURRENT_STRIPS=2', 'GOMAXPROCS=2'],
}


def read_env(path):
    env = {}
    with open(path) as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            name, value = line.split('=', 1)
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in '"\'':
                value = value[1:-1]
            env[name.strip()] = value
    return env


def resolve(text, env):
    """${NAME:-default}, ${NAME} and $NAME as compose does; $$ stays."""
    if not isinstance(text, str):
        return text

    def braced(match):
        name, default = match.group(1), match.group(3)
        value = env.get(name, '')
        if value == '' and default is not None:
            return default
        return value
    text = re.sub(r'(?<!\$)\$\{([A-Za-z_][A-Za-z0-9_]*)(:?-([^}]*))?\}', braced, text)
    text = re.sub(r'(?<!\$)\$([A-Za-z_][A-Za-z0-9_]*)', lambda m: env.get(m.group(1), ''), text)
    return text


def escape(value):
    return str(value).replace('$', '$$')


def main():
    source, ddev_dir = sys.argv[1], sys.argv[2]
    env = read_env(os.path.join(source, '.env'))
    for pair in sys.argv[3:]:
        name, value = pair.split('=', 1)
        env[name] = value
    with open(os.path.join(source, 'docker-compose.yml')) as handle:
        compose = yaml.safe_load(handle)

    files_dir = os.path.join(ddev_dir, 'appwrite')
    os.makedirs(files_dir, exist_ok=True)
    services = {}
    used_volumes = set()
    for name, service in compose['services'].items():
        if name in LEFT_OUT or service.get('profiles'):
            continue
        out = {'container_name': 'ddev-${DDEV_SITENAME}-' + name}
        out['image'] = resolve(service['image'], env)
        for key in ('entrypoint', 'command', 'healthcheck', 'ulimits', 'extra_hosts'):
            if key in service:
                out[key] = service[key]
        out['restart'] = 'no'
        out['mem_limit'] = MEMORY.get(name, DEFAULT_MEMORY)
        out['labels'] = {'com.ddev.site-name': '${DDEV_SITENAME}', 'com.ddev.approot': '${DDEV_APPROOT}'}
        environment = []
        for entry in service.get('environment', []) or []:
            if '=' in entry:
                key, value = entry.split('=', 1)
                environment.append(key + '=' + escape(resolve(value, env)))
            else:
                environment.append(entry + '=' + escape(env.get(entry, '')))
        environment += EXTRA_ENV.get(name, [])
        if environment:
            out['environment'] = environment
        volumes = []
        for entry in service.get('volumes', []) or []:
            parts = entry.split(':')
            if parts[0].startswith(('/', './')):
                if parts[0] == '/var/run/docker.sock':
                    continue
                base = os.path.basename(parts[0])
                shutil.copy(os.path.join(source, base), os.path.join(files_dir, base))
                volumes.append('./appwrite/' + base + ':' + ':'.join(parts[1:]))
            else:
                used_volumes.add(parts[0])
                volumes.append(entry)
        if volumes:
            out['volumes'] = volumes
        depends = service.get('depends_on')
        if depends:
            if isinstance(depends, list):
                kept = [d for d in (resolve(x, env) for x in depends) if d not in LEFT_OUT]
            else:
                kept = {resolve(k, env): v for k, v in depends.items() if resolve(k, env) not in LEFT_OUT}
            if kept:
                out['depends_on'] = kept
        services[name] = out

    volumes = {v: {'name': 'ddev-${DDEV_SITENAME}-' + v} for v in sorted(used_volumes)}
    header = ('## The back end of this project (written by the build script from the compose file of its own installer):\n'
              '## the API, its console, its realtime server, its workers, MariaDB, Redis and ClickHouse. The project\'s\n'
              '## web server passes the requests on (.ddev/nginx_full/nginx-site.conf). Build again rather than editing.\n')
    target = os.path.join(ddev_dir, 'docker-compose.appwrite.yaml')
    with open(target, 'w') as handle:
        handle.write(header)
        yaml.safe_dump({'services': services, 'volumes': volumes}, handle, sort_keys=False, width=1000)
    os.chmod(target, 0o600)
    print(' '.join(services))


if __name__ == '__main__':
    main()
