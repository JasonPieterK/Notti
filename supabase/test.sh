#!/bin/sh
# Checks schema.sql and its access rules on a local Postgres. Run: sh supabase/test.sh
set -e
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); DIR=$(mktemp -d); HERE=$(cd "$(dirname "$0")" && pwd)
AS=""; [ "$(id -u)" = 0 ] && AS="runuser -u postgres --" && chown postgres "$DIR"
trap '$AS $BIN/pg_ctl -D "$DIR/db" stop -m immediate >/dev/null; rm -rf "$DIR"' EXIT
$AS $BIN/initdb -D "$DIR/db" -U postgres >/dev/null
$AS $BIN/pg_ctl -D "$DIR/db" -o "-k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
cat "$HERE/stub.sql" "$HERE/schema.sql" "$HERE/test.sql" | $AS $BIN/psql -h "$DIR" -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null
echo "server rules ok"
