# AnchorKB decision log

## ADR-001 — Local Windows development with a database container

The project owner approved this architecture and its specification amendments on 2026-12-02.

Run PostgreSQL 17 and pgvector as the only initial Compose service. Run the React/Vite/TypeScript/Tailwind frontend, FastAPI backend, single PostgreSQL-backed worker and inference natively on Windows. SQLAlchemy and Alembic manage persistence and migrations. Use Pytest, Vitest and Playwright where applicable, with Git and GitHub for version control. This topology limits container overhead on the 8 GB development machine. PostgreSQL in Docker provides a reproducible pgvector and full-text search environment for development and tests. Docker Desktop's personal and education use terms fit the stated portfolio use. [Docker Desktop license](https://docs.docker.com/subscription-billing/desktop-license), [pgvector upstream](https://github.com/pgvector/pgvector#docker)

The inspected native PostgreSQL service listens on `5433`. Use `127.0.0.1:5432` for the AnchorKB container's host binding once P1.2 verifies startup. Keep project database data in its own named volume. Docker Desktop's data disk is on `D:`. Use scoped PostgreSQL FTS, CPU all-MiniLM-L6-v2 embeddings, Reciprocal Rank Fusion, and portfolio MiniLM cross-encoder reranking.

## ADR-002 — Local generation and zero additional service cost

The project owner approved this architecture and its specification amendments on 2026-12-02.

Use a loopback-only Ollama adapter with cloud features disabled. Start benchmarking with `qwen2.5:1.5b`, CPU-first, one in-flight generation, and a bounded context and output budget. Test latency, memory, schema adherence, grounded citations, and abstention on synthetic data before selecting a final model or changing limits. A deterministic fake supports automated tests and an explicitly labeled extractive fallback may support outages. The release gate includes a successful real local generation smoke test. [Ollama local usage](https://docs.ollama.com/cloud), [Qwen2.5 1.5B model card](https://ollama.com/library/qwen2.5:1.5b)

## Approved specification amendments

| Original blueprint reference | Approved amendment |
| --- | --- |
| §4, §7–8, §12, §16, ADR10 | Replace hosted generation, retention and API-key assumptions with local Ollama configuration, structured outputs and server-side validation. Keep provider abstraction, authorized evidence, request deadlines, and usage telemetry. Verify token and context bounds with the actual model. |
| N08, §13–15, T29 | Require zero additional spend on service calls. Replace dollar reservations and reconciliation with local rate and concurrency limits, token counters, fixed deadlines, and tests for enforcement and refusal of nonlocal inference. Preserve the existing cost response field at zero for local execution unless an API amendment is approved. |
| §5.3, §12, §16 | Provide native PowerShell setup and Windows-compatible locks. Verify that the Windows parser isolation can enforce the existing network, privilege, memory, and deadline requirements before implementing document ingestion. |
| R18, §17, §22 and deployment diagram | Use local hosting as the required layout and retain portfolio HTTPS via a local certificate, private database access, encrypted backup and restore, deployment smoke checks and CI. Verify GitHub Actions stays within included usage with spending blocked before hosted CI is enabled. Treat public hosting as separately approved and optional. [Caddy HTTPS](https://caddyserver.com/docs/automatic-https#local-https), [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

The [authoritative blueprint](MASTER_BLUEPRINT.md) records these approved changes and their requirement, test and task references. The original PDF supplies the incorporated baseline.
