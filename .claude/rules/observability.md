---
paths:
  - "src/instrumentation*.ts"
  - "src/shared/lib/tracing.ts"
  - "src/shared/lib/telemetry-*.ts"
  - "src/features/auth/server/action-client.ts"
  - "docs/observability/**"
---

# Observability (APM)

**Observability (APM):** OpenTelemetry traces through `@vercel/otel`, to New Relic in production. Spec: `2026-10-23-apm-opentelemetry-design.md`; dashboard and alerts: `docs/observability/`.

- `src/instrumentation.ts` loads `instrumentation.node.ts` on Node: the `fetch` instrumentation (brapi, Yahoo, Google), MongoDB (the driver, so Better Auth and Mongoose) and ioredis. Without `OTEL_EXPORTER_OTLP_ENDPOINT` nothing is exported; `OTEL_SDK_DISABLED=true` turns it off.
- **Versions move together:** the OTel packages stay on the 0.223 line, because `@vercel/otel` 2.1.3 peers `@opentelemetry/instrumentation <0.300`.
- **External packages:** `ioredis` is in `serverExternalPackages`. A package bundled by Turbopack can't be instrumented; `mongodb` and `mongoose` are external by default.
- **Privacy:** `RedactionSpanProcessor` (`shared/lib/telemetry-redaction.ts`) runs before the exporter. It strips query strings from span names and URL attributes, masks UUIDs in their paths (`/items/:id`, for the Pluggy ids), and numbers, e-mails and query strings from exception messages and logs. B3 tickers (`HGLG11`) stay, since they are already an allowed field.
  - MongoDB statements go with `?` for every value; Redis spans carry only the command name.
  - Action inputs go only for the fields in `TRACEABLE_INPUT_FIELDS` (`ticker`, `type`, `month`) in `auth/server/action-client.ts`. Adding one is a privacy decision.
- **Server Actions:** every action needs `.metadata({ actionName })`, because the metadata schema requires it. The first middleware wraps the action in `action <name>` with `koinos.action.outcome` and, on failure, `error.type` and `koinos.action.error_kind` (`expected` for `ActionError` and `UnauthorizedError`).
- **View filters:** the `view.*` spans carry `koinos.view.class_filter` (`TODOS`, `FII` or `ACAO`) and, in the dividends view, `koinos.view.kind_filter`. Neither is a portfolio value or id.
- **Custom spans** (`shared/lib/tracing.ts`): `withSpan`, `traced` (a span around a function, with counts taken from its result), `recordSpan` and `recordError`.
  - Names: the page loaders are `view.*`, the B3 update steps `b3.*`, the cron steps `cron.*`, the quote sources `quotes.brapi` and `quotes.yahoo-fallback`, and `withLock` opens `lock <name>` with `koinos.lock.acquired`.
  - Attributes carry counts, never portfolio values or ids.
- **Next control flow isn't an error:** redirects, notFound and the end of a prerender (`HANGING_PROMISE_REJECTION`, when the partial prefetch makes `connection()` reject) only set `koinos.control_flow`.
- **Errors Next catches:** `onRequestError` in `src/instrumentation.ts` records a `request.error` span. Next also puts the raw error message in the span status description, so the redaction processor scrubs that too.
- **Web Vitals:** `WebVitals` (`shared/components/web-vitals.tsx`, in the `(app)` layout) batches `useReportWebVitals` measures and beacons them to `/api/vitals`, which records one `web-vitals` span each.
  - The route only takes same-origin requests with a session cookie, and only the app's routes (anything else becomes `other`).
  - The New Relic key never reaches the browser.
- **Logs** (`shared/lib/telemetry-logs.ts`): what the app, Next and the libraries write to the console (`log`, `info`, `warn`, `error`) also becomes OTel logs, linked to the request's trace and scrubbed like exceptions, and go out over OTLP with `OTEL_EXPORTER_OTLP_LOGS_HEADERS` (its own key) or the traces' headers.
  - `FlushLogsWithSpans` empties the log queue in the same `waitUntil` that `@vercel/otel` uses for spans. Without it, a serverless instance could freeze before the batch timer fires.
  - OTel's own diagnostics (`OTEL_LOG_LEVEL`) are routed to the original console, so a failed export ("connect ECONNREFUSED…") never comes back through the bridge as a log and loops.
  - Vercel's edge and build logs need Log Drains, a Pro feature; they don't reach New Relic.
- **Third-party API quotas:** a second dashboard, `docs/observability/new-relic-apis-dashboard.json` (section in `new-relic.md`), counts the calls per integration (the fetch spans' `net.peer.name`) against each limit. The quota % come from the `api.usage` span (`market-data/server/usage.ts`: the Mongo counters `brapi:AAAA-MM` and `bolsai:AAAA-MM-DD`, UTC day, `BOLSAI_DAILY_QUOTA` default 200, informative only), emitted after the daily cron, the fundamentals cron and `refreshMyQuotesAction`, because spans are kept only a few days. Rate-limit response headers become `koinos.api.ratelimit.*` on the fetch spans (`instrumentationConfig`); `fundamentus.reuse` marks a page served from the 5-min reuse.
- **The dashboard depends on these names:** renaming a span or a `koinos.*` attribute breaks its widgets and alerts (list in `docs/observability/new-relic.md`).
- **Local check:** point the endpoint at a throwaway receiver with `OTEL_EXPORTER_OTLP_PROTOCOL=http/json` and read the spans as JSON.
