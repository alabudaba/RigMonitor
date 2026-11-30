#!/bin/sh
set -eu
# A newly attached Fly volume is root-owned. Drop privileges before starting Node.
if [ "$(id -u)" = 0 ]; then
    install -d -m 0700 -o node -g node /data
    exec gosu node "$@"
fi
exec "$@"
