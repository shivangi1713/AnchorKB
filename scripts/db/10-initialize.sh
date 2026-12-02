#!/bin/sh

# The PostgreSQL entrypoint may source this file or execute it directly.
(
    set -eu

    PGPASSWORD="$POSTGRES_PASSWORD" psql -X -w \
        --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --set=ON_ERROR_STOP=1 <<'SQL'
\getenv database POSTGRES_DB
\getenv migrator ANCHORKB_DB_MIGRATION_USER
\getenv migrator_password ANCHORKB_DB_MIGRATION_PASSWORD
\getenv runtime ANCHORKB_DB_RUNTIME_USER
\getenv runtime_password ANCHORKB_DB_RUNTIME_PASSWORD

BEGIN;
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';

CREATE EXTENSION vector WITH SCHEMA public;

CREATE ROLE :"migrator" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    PASSWORD :'migrator_password';
CREATE ROLE :"runtime" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    PASSWORD :'runtime_password';

REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"database" TO :"migrator", :"runtime";
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO :"migrator";
GRANT USAGE ON SCHEMA public TO :"runtime";

ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"runtime";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA public
    GRANT USAGE ON SEQUENCES TO :"runtime";
COMMIT;
SQL
)
