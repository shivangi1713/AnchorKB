#!/bin/sh

set -eu

usage() {
    printf 'Usage: smoke.sh {prepare|verify|cleanup} 32-lowercase-hex-token\n' >&2
    exit 2
}

[ "$#" -eq 2 ] || usage
action=$1
token=$2
case "$token" in
    ''|*[!0-9a-f]*) usage ;;
esac
[ "${#token}" -eq 32 ] || usage
smoke_table="anchorkb_p12_smoke_$token"

migrate() {
    PGPASSWORD="$ANCHORKB_DB_MIGRATION_PASSWORD" psql -X -w -q -h 127.0.0.1 \
        -U "$ANCHORKB_DB_MIGRATION_USER" -d "$POSTGRES_DB" \
        --set=ON_ERROR_STOP=1 --set=smoke_table="$smoke_table" "$@"
}

runtime() {
    PGPASSWORD="$ANCHORKB_DB_RUNTIME_PASSWORD" psql -X -w -q -h 127.0.0.1 \
        -U "$ANCHORKB_DB_RUNTIME_USER" -d "$POSTGRES_DB" \
        --set=ON_ERROR_STOP=1 --set=smoke_table="$smoke_table" --set=token="$token" "$@"
}

verify_fixture() {
    result=$(runtime -At <<'SQL'
WITH retrieval AS (
    SELECT content, marker, embedding <=> '[1,0,0]'::vector AS distance,
        to_tsvector('english', content) AS document,
        websearch_to_tsquery('english', 'cat') AS query
    FROM public.:"smoke_table"
), matches AS (
    SELECT content, ts_rank_cd(document, query) AS rank
    FROM retrieval WHERE document @@ query
)
SELECT current_setting('server_version_num')::integer / 10000 = 17
    AND EXISTS (SELECT FROM pg_extension WHERE extname = 'vector' AND extversion = '0.8.7')
    AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
    AND NOT has_database_privilege(current_user, current_database(), 'CREATE')
    AND EXISTS (
        SELECT FROM pg_roles WHERE rolname = current_user
        AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    )
    AND (SELECT count(*) = 3 AND bool_and(marker = :'token') FROM retrieval)
    AND (SELECT array_agg(distance ORDER BY distance) = ARRAY[0,1,2]::double precision[]
        FROM retrieval)
    AND (SELECT content FROM retrieval ORDER BY distance LIMIT 1) = 'Workspace cats policy for cats'
    AND (SELECT count(*) = 2 AND min(rank) > 0 AND min(rank) < max(rank)
        AND array_agg(content ORDER BY rank DESC) =
            ARRAY['Workspace cats policy for cats', 'Baking bread with cats']
        FROM matches);
SQL
    )
    if [ "$result" != 't' ]; then
        printf 'Smoke checks failed for marker %s.\n' "$token" >&2
        return 1
    fi

    runtime -Atc "SELECT 'PostgreSQL ' || current_setting('server_version')
        || ', pgvector ' || extversion || ', server started ' || pg_postmaster_start_time()
        FROM pg_extension WHERE extname = 'vector'"
    printf '%s passed: SQL CRUD, cosine distances 0/1/2, English full-text matching and ranking, runtime privileges; marker=%s\n' \
        "$action" "$token"
}

case "$action" in
    prepare)
        migrate <<'SQL'
BEGIN;
SET LOCAL client_min_messages = warning;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE public.:"smoke_table" (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marker text NOT NULL,
    content text NOT NULL,
    embedding vector(3) NOT NULL
);
COMMIT;
SQL
        runtime <<'SQL'
BEGIN;
INSERT INTO public.:"smoke_table" (marker, content, embedding) VALUES
    (:'token', 'Workspace cats', '[1,0,0]'),
    (:'token', 'Baking bread with cats', '[0,1,0]'),
    (:'token', 'Maintaining tools', '[-1,0,0]'),
    (:'token', 'Discard this row', '[0,0,1]');
UPDATE public.:"smoke_table" SET content = 'Workspace cats policy for cats' WHERE content = 'Workspace cats';
DELETE FROM public.:"smoke_table" WHERE content = 'Discard this row';
COMMIT;
SQL
        verify_fixture
        ;;
    verify)
        verify_fixture
        ;;
    cleanup)
        result=$(migrate -At <<'SQL'
DROP TABLE IF EXISTS public.:"smoke_table";
SELECT to_regclass(format('%I.%I', 'public', :'smoke_table')) IS NULL;
SQL
        )
        if [ "$result" != 't' ]; then
            printf 'Fixture cleanup could not be verified for marker %s.\n' "$token" >&2
            exit 1
        fi
        printf 'Removed smoke fixture for marker %s.\n' "$token"
        ;;
    *) usage ;;
esac
