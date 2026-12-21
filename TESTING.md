# JanFix Automated Testing Guide

This guide documents the automated testing architecture, database safety controls, external integration boundaries, commands, and troubleshooting workflow for **JanFix**.

---

## 1. Why Unit Tests Are Used

Unit tests verify isolated domain rules, validators, security helpers, use cases, HTTP middlewares, utility functions, API client wrappers, hooks, and UI components without network calls or live infrastructure:

- **Fast feedback:** Backend unit tests run completely offline in Node (`vitest --project unit`) with dummy test environment values (`tests/setup/unitSetup.ts`), taking only a few seconds.
- **Boundary verification:** Clean Architecture use cases are tested by stubbing repository interfaces and infrastructure ports so business rules (OTP checks, role switches, atomic donation transitions, proposal eligibility, execution lifecycle, admin status changes) are verified directly.
- **Deterministic edge cases:** Validation schemas (Zod), JWT/hashing utilities, test-DB safety guards, error middleware, and UI form states can be exercised across boundary inputs and simulated failures deterministically.

---

## 2. Why Integration Tests Are Used

Unit tests alone cannot verify Express route wiring, middleware ordering, raw-body parsing, Mongoose schemas/indexes, MongoDB atomic updates, or real Socket.IO handshakes and room broadcasts.

Backend integration tests (`vitest --project integration`) validate:

- **Real HTTP stack via Supertest:** Full `createApp()` Express 5 pipeline including Helmet, CORS, cookie parsing, raw webhook body middleware (`/api/v1/donations/webhook`), Zod request validation, JWT cookie/Bearer authentication, role authorization, and error formatting.
- **Real MongoDB persistence:** Mongoose models, repositories, ObjectId conversions, unique constraints, filters, pagination, and aggregations against an isolated test database (`janfix_test`).
- **Real-time Socket.IO behaviour:** Live HTTP + Socket.IO server handshake authentication, rejection of unauthenticated/blocked sockets, room joins, rate limiting, and real-time notifications/chat emissions using `socket.io-client`.

---

## 3. Backend Test Architecture

- **Runner:** [Vitest](https://vitest.dev/) v5.1.2 with `@vitest/coverage-v8`, configured in `backend/vitest.config.ts` using two projects:
  1. `unit` (`backend/tests/unit/**/*.test.ts`, Node environment, `backend/tests/setup/unitSetup.ts`, parallel execution)
  2. `integration` (`backend/tests/integration/**/*.test.ts`, Node environment, `backend/tests/setup/integrationSetup.ts`, `fileParallelism: false` sequential execution, 30s timeouts)
- **HTTP testing:** `supertest` against Express `createApp()` without modifying production route contracts.
- **TypeScript build isolation:**
  - `backend/tsconfig.build.json` compiles `src/` for production (`npm run build`) and explicitly excludes `tests/`, `vitest.config.ts`, and `src/tests/`.
  - `backend/tsconfig.test.json` type-checks `src/` and `tests/` (`npm run typecheck`) with `noEmit: true`.
- **Legacy test scripts:** Existing standalone scripts in `backend/src/tests/` remain runnable via `npm run test:legacy` in `backend/`, updated to load `backend/.env.test` safely and enforce test-database guards via `backend/src/tests/helpers/loadTestEnv.ts`.

### Backend Test Layout

```text
backend/tests/
├── setup/
│   ├── unitSetup.ts             # Offline dummy env vars + vi.restoreAllMocks() hook
│   ├── integrationSetup.ts      # Loads backend/.env.test + enforces safe test DB URI & Redis isolation
│   └── mongoTestHarness.ts      # connectTestDatabase, deleteTestOwnedDocuments, disconnectTestDatabase
├── unit/
│   ├── shared/                  # env safety guards, hashUtil, generateOtp, dateOnly, issueEligibility, financialReporting, workSchedule
│   ├── domain/                  # communityActivityRegistrationPolicy, publicIssuePolicy, PrivateIssueAccessPolicy
│   ├── presentation/            # Zod validators and Express auth/role/mode/upload/error middlewares
│   ├── infrastructure/          # JwtService, StripeService, S3StorageService, EmailService, GoogleAuthService, Gemini AI, Redis/Socket guards
│   └── application/             # Auth, category/admin/provider, issue/donation/upload/notification, proposal/execution use cases
└── integration/
    ├── repositories.test.ts     # UserRepository, CategoryRepository, DonationRepository, Issue/Proposal models against MongoDB
    ├── authAndProfileApi.test.ts
    ├── adminAndCategoryApi.test.ts
    ├── issuesDonationsUploadNotificationsApi.test.ts
    └── realtimeSocket.test.ts   # Real Socket.IO server + socket.io-client auth, chat, and notifications
```

---

## 4. Frontend Test Architecture

- **Runner & DOM:** Vitest v5.1.2 + `jsdom`, configured in `frontend/vitest.config.ts` with setup in `frontend/src/test/setup.ts`.
- **Libraries:** React Testing Library (`@testing-library/react`), `@testing-library/user-event`, and `@testing-library/jest-dom`.
- **Coverage areas (`frontend/src/**/__tests__/*.test.{ts,tsx}` — 40 test files):**
  - Core utilities (`utils`, `authStore`, Axios interceptors & token refresh queue)
  - Custom hooks (`useCountdown`, `useDeferredFetch`, `useIntersectionObserver`)
  - Routing, role-based access control, and multi-tab session isolation
  - Feature workflows across auth forms, citizen issue reporting & map/voting/community activities, provider onboarding/proposals/workspace/wallet, Stripe donations, real-time notifications/community chat, profile management, and admin operations.

---

## 5. Test Database & Environment Configuration (`janfix_test`)

JanFix enforces strict separation between development/production (`JanFix` / `janfix`) and automated test databases (`janfix_test`):

1. **Template & local env file:** Copy `backend/.env.test.example` to `backend/.env.test` (gitignored) and set `MONGODB_TEST_URI` to your isolated `janfix_test` database URI:
   ```env
   NODE_ENV=test
   MONGODB_TEST_URI=mongodb+srv://<user>:<password>@<cluster-host>/janfix_test?retryWrites=true&w=majority
   REDIS_URL=redis://127.0.0.1:6399
   ```
2. **Environment loader guard (`backend/src/infrastructure/config/env.ts`):**
   - When `NODE_ENV === "test"`, `env.ts` loads `backend/.env.test` instead of `backend/.env`.
   - `MONGODB_TEST_URI` (or `TEST_MONGO_URI`) overrides `MONGO_URI`.
   - `assertSafeTestMongoUri()` rejects missing URIs, invalid schemes, bare `"test"`, `"janfix"` (case-insensitive), system databases (`admin`, `local`, `config`), and any database name not explicitly ending with `_test` or `-test` (e.g., `janfix_test`, `janfix_unit_test`, `janfix-test`).
3. **Database connector guard (`backend/src/infrastructure/database/db.ts`):**
   - Verifies both the URI and connected `mongoose.connection.name` via `isExplicitTestDatabaseName()` before proceeding in test mode.
4. **Redis isolation:**
   - Tests default `REDIS_URL` to unreachable local `redis://127.0.0.1:6399` with `REDIS_MAX_CONNECT_RETRIES=0` unless `REDIS_TEST_URL` is explicitly provided. Live Redis Cloud is never touched or flushed.
   - `RedisOtpRepository` and OTP unit/integration tests verify graceful fallback or mocked Redis clients cleanly.

---

## 6. Test Data Lifecycle & Cleanup

Automated integration tests are repeatable and independent of execution order:

- **Connection & verification:** `connectTestDatabase()` in `backend/tests/setup/mongoTestHarness.ts` validates `assertSafeTestMongoUri()` and checks `assertConnectedToSafeTestDatabase()` immediately after connecting.
- **Unique per-run fixtures:** Tests create uniquely suffixed emails, slugs, Stripe payment intent IDs, and S3 keys so data never collides across runs.
- **Targeted test-owned cleanup:** Tests track created document IDs and clean up strictly those documents inside `afterEach` / `afterAll` hooks using `deleteTestOwnedDocuments()`, which refuses to execute unless `assertConnectedToSafeTestDatabase()` passes. Global database drops are avoided.
- **Connection teardown:** Suites call `disconnectTestDatabase()` in `afterAll` so Vitest exits cleanly without hanging handles.

---

## 7. External Integration Testing Strategy

Automated test runs **never** charge cards, send real emails, upload files to live S3 buckets, or call paid AI/geocoding APIs:

| Integration | Test Boundary Strategy | What Is Verified |
| --- | --- | --- |
| **Stripe** | Mock SDK methods (`paymentIntents`, `refunds`) in use-case/HTTP tests; real `Stripe.webhooks.generateTestHeaderString()` + mocked client or payload in webhook signature & atomic goal transition tests | Request parameters, paise amounts, metadata, raw webhook body preservation, invalid signature rejection (`400`), idempotency, atomic `GOAL_REACHED` state transition, refund/retry logic |
| **AWS S3** | Mock `S3Client` / `getSignedUrl` / `S3StorageService` | Allowed MIME types, size checks, sanitized key formatting, presigned URL generation, S3 failure error mapping |
| **Email / SMTP (Nodemailer)** | Mock Nodemailer transporter / `IEmailService` | Recipient, OTP/reset/notification subject & payload, SMTP error propagation |
| **Google OAuth** | Mock `OAuth2Client.verifyIdToken` (`GoogleAuthService`) | Valid payload extraction (`sub`, email, name), missing payload / invalid token rejection, full `/api/v1/auth/google` login persistence |
| **Gemini AI** | Mock `@google/genai` client in `GeminiIssueAIService` and `GeminiProposalAIService` | Prompt construction, structured JSON parsing, missing-API-key fallback, malformed response handling |
| **Geoapify (Frontend)** | Mock Axios / `geocodingService` | Address autocomplete, reverse geocoding, rate-limit/error fallback handling, empty results |

---

## 8. Running Individual Test Suites

Run specific suites from `backend/` or `frontend/`:

```bash
# Backend unit tests only (offline, no DB required)
cd backend && npm run test:unit

# Backend single unit test file
cd backend && npx vitest run --project unit tests/unit/application/authUseCases.test.ts

# Backend integration tests only (requires backend/.env.test with MONGODB_TEST_URI)
cd backend && npm run test:integration

# Backend single integration test file
cd backend && npx vitest run --project integration tests/integration/realtimeSocket.test.ts

# Backend legacy script suite (isolated against janfix_test)
cd backend && npm run test:legacy

# Manual live Gemini API smoke check (EXCLUDED from all automated runs; requires explicit opt-in & backend/.env)
cd backend && CONFIRM_LIVE_GEMINI_TEST=1 npx tsx src/tests/geminiConnection.test.ts

# Frontend single test file
cd frontend && npx vitest run src/features/auth/__tests__/AuthFormsAndService.test.tsx

# Watch mode during development
cd backend && npm run test:watch
cd frontend && npm run test:watch
```

---

## 9. Running All Tests

From the repository root (`/home/melvin/Projects/JanFix`):

```bash
# Run all backend (unit + integration) and frontend tests
npm test

# Run all unit tests across backend and frontend
npm run test:unit

# Run backend or frontend suites independently
npm run test:backend
npm run test:frontend

# Run backend MongoDB/HTTP/Socket.IO integration tests
npm run test:integration

# CI mode (non-interactive verbose output)
npm run test:ci
```

---

## 10. Generating Coverage Reports

```bash
# Generate V8 coverage reports for both backend and frontend
npm run test:coverage

# Or per package:
cd backend && npm run test:coverage
cd frontend && npm run test:coverage
```

Reports are written to:

- `backend/coverage/` (`text`, `html`, `json-summary`)
- `frontend/coverage/` (`text`, `html`, `json-summary`)

---

## 11. Troubleshooting Common Failures

- **`SAFETY ABORT` or `Unsafe test MongoDB configuration`:**
  - Verify `backend/.env.test` exists and `MONGODB_TEST_URI` points to a database explicitly ending with `_test` or `-test` (such as `janfix_test`), never `JanFix`, `janfix`, or bare `test`.
- **Atlas IP / timeout during integration tests (`ServerSelectionError`):**
  - Confirm network connectivity and MongoDB Atlas IP allowlist access, and ensure `MONGO_SERVER_SELECTION_TIMEOUT_MS` in `backend/.env.test` is at least `10000`.
- **Stale build artifacts or TypeScript failing inside `dist/`:**
  - Run `cd backend && npm run build` (`tsc -p tsconfig.build.json`) for production output and `cd backend && npm run typecheck` (`tsc -p tsconfig.test.json --noEmit`) for test type-checking.
- **Socket.IO or Redis warnings in backend integration output:**
  - Redis is intentionally pointed to local `127.0.0.1:6399` when `REDIS_TEST_URL` is unset so live Redis Cloud is never mutated; `RedisOtpRepository` / `rateLimiter` logs offline fallback behavior normally under dummy Redis config.

---

## 12. Safety Precautions

1. **Never overwrite `backend/.env` or `frontend/.env`.** Never copy `.env.example` over `.env`.
2. **Never commit `.env.test` or real credentials.** Only `.env.test.example` (with placeholder values) is version-controlled.
3. **Never point automated tests at `JanFix` / `janfix` or live Redis Cloud.** The `NODE_ENV=test` guard in `backend/src/infrastructure/config/env.ts` and `db.ts` exists to fail fast if misconfigured—never bypass it.
4. **Never use live Stripe keys, real SMTP recipients, or production S3 buckets in automated test suites.**
