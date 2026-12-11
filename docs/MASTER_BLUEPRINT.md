# AnchorKB master project development blueprint

## Specification and change control

Version 1.1 was approved by the project owner on 2026-12-02. This document incorporates the complete [version 1.0 blueprint](../Enterprise_Knowledge_Retrieval_Blueprint.pdf) by reference. That baseline supplies the product requirements, architecture, API catalog, data model, test matrix and acceptance criteria. The amendments below govern where they change the baseline. Read both documents together. Keep requirement, endpoint, task and test IDs stable. Record future changes and approvals in the [decision log](DECISIONS.md).

## 1. Windows development and database topology

Applies to §4, §5.3, §11–12, §16–17, ADR01–03 and ADR09. AnchorKB uses a FastAPI modular monolith and one durable PostgreSQL-backed worker. During initial development, Windows runs the React/Vite/TypeScript/Tailwind frontend, FastAPI API, Python worker, CPU retrieval models and Ollama natively. Docker Compose runs only PostgreSQL 17 with pgvector 0.8.x. The project database has a named volume and a host binding at `127.0.0.1:5432` after P1.2 verifies the port. PostgreSQL uses separate bootstrap, migration and runtime privileges. SQLAlchemy manages persistence and Alembic manages schema changes. Private documents live on the local filesystem. Keep the project database separate from user databases and use a dedicated database for tests.

PostgreSQL full-text search remains the keyword backend. Preserve scoped exact dense retrieval using CPU `all-MiniLM-L6-v2`, Reciprocal Rank Fusion for hybrid retrieval and the MiniLM cross-encoder for portfolio reranking. Keep the requirements and verification for workspace isolation, durable ingestion, authorization, retries and deletion.

Use PowerShell setup for Windows and verify dependency locks on native Windows and Linux CI before claiming support for both. Resolve compatible wheels on each target and split locks only if necessary. Verify least privilege, no network access, memory limits, and the baseline 60-second wall timeout for the native parser before document ingestion. If Windows cannot meet a control, propose an alternative with equivalent isolation for approval before integrating uploads.

This diagram replaces the hosted development topology in the baseline.

```mermaid
flowchart LR
    Browser[Browser] --> Web[Windows Vite dev server]
    Web --> API[Windows FastAPI API]
    API --> DB[(Docker PostgreSQL and pgvector)]
    Worker[Windows ingestion worker] --> DB
    API --> Storage[Private local files]
    Worker --> Storage
    API --> Ollama[Windows Ollama on loopback]
```

## 2. Local generation and data handling

Applies to §4, §7–8, §12, §14–16, §18, §20 and ADR10. The default is an Ollama adapter behind the existing generation interface. Configure a loopback-only endpoint with `http://127.0.0.1:11434` as the default, disable Ollama cloud features, and reject nonlocal endpoints and redirects. Use only a locally installed model with an approved revision or digest. Requests carry only authorized evidence. Keep model tools disabled and avoid logging or retaining raw prompts and documents beyond the blueprint's existing local conversation and retention policies. [Ollama local and cloud configuration](https://docs.ollama.com/cloud)

Start with `qwen2.5:1.5b` on CPU and one in-flight generation. Benchmark the model on the target host before selecting the final model, token budgets or concurrency. Measure latency, memory, schema adherence, citation support and abstention on synthetic evidence. Bound the prompt and output against the model context and retain the original maximums of 4,000 prompt tokens, 700 output tokens and a 30-second end-to-end deadline. Record observed performance against the baseline targets. Use a deterministic fake for automated tests and label any extractive fallback clearly. Real local inference must pass a separate release smoke test. [Qwen2.5 1.5B model card](https://ollama.com/library/qwen2.5:1.5b)

Pass the answer JSON schema to Ollama and validate the returned content on the server. Retain the baseline `answered`, `insufficient` and `clarify` responses, source allowlist, authorization recheck, deletion race protection, request idempotency and atomic persistence. Reject invalid answers using the baseline abstention and error rules. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

Replace the hosted-provider dependency and environment entries in §4.2 and §16.2 with local HTTP client configuration, model identity, inference timeout, context, output and concurrency settings. The supported provider modes are `ollama`, `extractive` and `fake` with `fake` restricted to tests. Application readiness verifies the local model dependency as appropriate for the selected release profile without generating a prompt on each probe.

## 3. Zero additional expenditure and usage limits

N08 requires zero additional spending on APIs, hosting, CI overages or other project services. Existing hardware, electricity and internet are assumed. The application uses local inference and keeps rate, concurrency, token and deadline limits. Replace the hosted dollar reservation, pricing and billing reconciliation in §2.3, §7–8 and §12–17 with local resource limits and sanitized telemetry. Keep the existing `usage_records.cost_usd` column and admin response field for compatibility, with zero for local execution. Record token counts reported by the local provider, timing, model identity and outcomes without recording prompt contents. Evaluation reports actual local quality and resource observations.

T29 verifies that nonlocal configuration and redirects are refused and that concurrent requests, timeouts, rate limits and budget bounds behave as specified. R08, R13 and their existing generation and citation tests still apply. Use an isolated synthetic test corpus and fake local responses in automated tests. Record a separate real-model run for release evidence.

## 4. Local deployment and release acceptance

Applies to R18, §17, §21–23 and the deployment diagram. The required deployment runs on existing local hardware. The portfolio deployment uses a local Caddy HTTPS endpoint with secure session cookies, a private database, and encrypted backup and restore verification. Keep the baseline deployment smoke checks. The Windows development exception for loopback HTTP remains limited to development. Public hosting, paid VMs, domains and externally hosted backups are outside the required release. Public hosting requires separate approval and must meet the zero-cost constraint. [Caddy local HTTPS](https://caddyserver.com/docs/automatic-https#local-https)

The local release topology replaces the hosted deployment diagram in the baseline.

```mermaid
flowchart LR
    Client[Local browser] --> Caddy[Caddy on local HTTPS]
    Caddy --> Frontend[Static frontend]
    Caddy --> API[FastAPI API]
    API --> DB[(Private PostgreSQL and pgvector)]
    Worker[Ingestion worker] --> DB
    API --> Ollama[Local Ollama]
    API --> Storage[Private local files]
    Worker --> Storage
    DB --> Backup[Encrypted local backup]
    Storage --> Backup
```

Run the application checks locally. Enable GitHub-hosted CI on a private repository only after confirming that usage is within its included allocation and spending is blocked when the allocation is exhausted. Use local verification when those billing safeguards are unavailable. Keep the CI and smoke checks required by the release plan. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

For P2.5.6, the owner approved standard public GitHub Actions for automated Playwright and Axe acceptance on 2026-12-09 because available Windows memory fell below the browser launch threshold. Preserve local regression evidence and require targeted manual accessibility checks in native Edge when resources permit. All E01–E15 functional, security and authorization requirements still apply. [ADR-017](DECISIONS.md#adr-017--hosted-phase-2-browser-acceptance)

## 5. Traceability for amended requirements

| Scope | Baseline references | Implementation and verification |
| --- | --- | --- |
| Windows development and private PostgreSQL | §4, §5.3, §11–12, §16–17, ADR01–03 and ADR09 | TSK00–02 through P1.2–P1.5 verify the database and native tooling. TSK06 and T08–T10 cover the ingestion controls. |
| Local grounded generation | R08, R13, §7, §9, ADR10 | TSK10 and TSK13. T14–T16, T21 and T30 plus real-model smoke and benchmark evidence. |
| Resource limits and zero spend | N08, §13–15 | TSK10 and TSK17. Revised T29 verifies local-only inference and resource limits. |
| Local portfolio deployment with HTTPS | R18, §17, §22 | TSK18 and T26 plus verified CI, HTTPS, backup restore and local smoke evidence. |
