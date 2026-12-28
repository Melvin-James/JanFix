<div align="center">

# JanFix

**A full-stack civic issue reporting, AI-assisted verification, community crowdfunding, and transparent execution platform.**

[![Live Demo](https://img.shields.io/badge/Live-janfix.online-059669?style=for-the-badge)](https://janfix.online)
[![CI](https://github.com/Melvin-James/JanFix/actions/workflows/ci.yml/badge.svg)](https://github.com/Melvin-James/JanFix/actions/workflows/ci.yml)
[![Status](https://img.shields.io/badge/Status-MVP%20%2F%20Active%20Development-2563EB?style=for-the-badge)](#current-limitations-and-roadmap)

[![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22.23-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.2-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-OTP%20%26%20Rate%20Limit-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socketdotio&logoColor=white)](https://socket.io/)
[![Stripe](https://img.shields.io/badge/Stripe-Test%20Mode-635BFF?logo=stripe&logoColor=white)](https://stripe.com/)
[![Google Gemini](https://img.shields.io/badge/Google%20Gemini-JanAI-8E75B2?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![AWS](https://img.shields.io/badge/AWS-S3%20%7C%20EC2%20%7C%20SSM-232F3E?logo=amazonaws&logoColor=white)](https://aws.amazon.com/)
[![Docker](https://img.shields.io/badge/Docker-GHCR-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

[Live Application](https://janfix.online) · [Repository](https://github.com/Melvin-James/JanFix) · [Testing Guide](./TESTING.md) · [Report Bug](https://github.com/Melvin-James/JanFix/issues)

</div>

---

**JanFix** connects citizens, verified service providers (individuals, NGOs, and volunteer groups), and platform administrators around an auditable end-to-end civic resolution pipeline: geo-pinned issue reporting, community corroboration, advisory AI triage (**JanAI**), competitive proposals, local authority permission (NOC) checks, Stripe-backed community crowdfunding, and proof-verified work completion.

## Table of Contents

- [About JanFix](#about-janfix)
- [Problem and Solution](#problem-and-solution)
- [How JanFix Works](#how-janfix-works)
- [Key Features](#key-features)
- [Screenshots and Product Walkthrough](#screenshots-and-product-walkthrough)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [Testing](#testing)
- [CI/CD and Deployment](#cicd-and-deployment)
- [Security Considerations](#security-considerations)
- [Current Limitations and Roadmap](#current-limitations-and-roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Contact and Project Links](#contact-and-project-links)

---

## About JanFix

The name **JanFix** combines ***Jan*** (*जन* — meaning *people* or *the public*) with ***Fix*** — reflecting a platform built around citizen-driven civic action and transparent execution.

Conventional issue-reporting tools typically stop at ticket submission: citizens upload a complaint, receive a tracking number, and have little visibility into whether the problem was validated by neighbours, how much remediation should cost, who is executing the repair, or whether public funds led to verified completion.

JanFix treats civic issue resolution as a structured, multi-stakeholder workflow combining:
1. **Community verification** before administrative approval.
2. **Competitive, itemized proposals** from vetted service providers.
3. **Milestone-gated financial accounting** backed by atomic database transactions.
4. **Publicly observable schedules and completion evidence** up to final resolution.

---

## Problem and Solution

| Stakeholder | Gap in Conventional Systems | How JanFix Addresses It |
| :--- | :--- | :--- |
| **Citizens** | No visibility after filing a complaint; hard to mobilize neighbours or co-fund local fixes. | Geo-tagged reporting, upvotes, corroborating comments, live neighbourhood map, private issue groups, community activity registration, and Stripe-powered crowdfunding. |
| **NGOs & Volunteer Groups** | Difficult to discover verified civic needs, recruit local volunteers, or run self-funded drives with public accountability. | Category-matched issue discovery, structured proposals supporting either community funding or `NGO_OWN_FUNDING`, participant capacity registration, and real-time activity chat rooms. |
| **Individual Service Providers** | Lack of standardized bidding, scope clarity, or milestone protection. | Multi-step onboarding & verification, itemized budget and `HH:mm` daily roadmap proposals, internal wallet tracking, and staged operational/completion releases. |
| **Administrators** | Manual triage across noisy reports and opaque multi-bidder proposals. | Advisory **JanAI** comment-stance classification with deterministic trust scoring, AI proposal comparison summaries, NOC document review, postponement/completion verification, and platform revenue analytics. |

---

## How JanFix Works

### End-to-End Civic Issue Lifecycle

```mermaid
flowchart TD
    A["1. Citizen Reports Issue (REPORTED)"] --> B["2. Community Interaction Window: Upvotes and Comments"]
    B --> C["3. JanAI Advisory Analysis and Deterministic Trust Score"]
    C --> D{"4. Admin Decision"}
    D -->|"Reject"| E["Issue Closed (REJECTED)"]
    D -->|"Approve"| F["5. Proposal Window Open (VERIFIED)"]
    F --> G["6. Providers Submit Budgets and Execution Roadmaps"]
    G --> H["7. Admin Selects Proposal with Optional AI Comparison (PERMISSION_PENDING)"]
    H --> I["8. Provider Uploads Authority NOC Document"]
    I --> J{"9. Admin Verifies NOC"}
    J -->|"Reject NOC"| I
    J -->|"Approve (COMMUNITY_FUNDING)"| K["10a. Crowdfunding Open via Stripe (FUNDRAISING)"]
    J -->|"Approve (NGO_OWN_FUNDING)"| N["12. Work Planned (PLANNED / UPCOMING)"]
    K --> L["11. Funding Target Reached (GOAL_REACHED)"]
    L --> M["12a. Provider Sets Start Date and Admin Releases Initial Tranche (Default 20%)"]
    M --> N
    N --> O["13. Provider Starts Work (ONGOING), Requests Postponement, or Auto-Flagged DELAYED"]
    O --> P["14. Provider Uploads Completion Proof Photos"]
    P --> Q{"15. Admin Verifies Completion"}
    Q -->|"Reject Proof"| P
    Q -->|"Approve Proof"| R["16. Issue Resolved (RESOLVED) and Final Tranche Credited (Default 80%)"]
```

> [!NOTE]
> **Production vs. Testing Time Windows:** JanFix defines a **24-hour** community interaction window (`PRODUCTION_INTERACTION_WINDOW_MS`) and a **5-day** proposal submission window (`PRODUCTION_PROPOSAL_SUBMISSION_WINDOW_MS`). In the current codebase, short testing overrides are active (`5 minutes` in `backend/src/shared/utils/issueEligibility.ts` and `10 minutes` in `backend/src/shared/constants/proposal.constants.ts`) to allow practical end-to-end verification without multi-day waits.

### Proposal, Fundraising & Execution Sub-Flows

- **Proposal Selection Lock:** Once the proposal deadline passes, an administrator atomically selects one proposal (`ProposalSelectionRepository.selectProposalAtomic`), marking it `SELECTED`, transitioning competing `SUBMITTED` bids to `NOT_SELECTED`, closing the proposal window, and locking a `fundingSnapshot` (including a `5%` platform fee for `COMMUNITY_FUNDING` and the active versioned split from `FundReleaseConfiguration`, defaulting to `20%` operational support and `80%` final release).
- **Authority Permission (NOC):** Selected providers obtain the required municipal/local authority permission offline and upload the NOC PDF/image along with authority metadata for admin approval. No external government API integration is used.
- **Schedule & Delay Monitoring:** Upon release of operational support (or start-date confirmation for `NGO_OWN_FUNDING`), the backend derives a canonical `Asia/Kolkata` schedule from the start date and daily `HH:mm` roadmap. Providers can request postponement within 24 hours before `scheduledStartAt` (with proof), reschedule upon approval, or start work at/after the scheduled start time. A background worker (`DelayedWorkDetectorService`) flags projects as `DELAYED` if work has not started within a 30-minute grace period.

---

## Key Features

### Civic Issue Management
- **Structured Reporting:** Up to 5 uploaded photos (JPEG, PNG, PDF up to 10 MB stored privately in AWS S3 and served via 900-second presigned URLs), category selection, visibility choice (`PUBLIC` or `PRIVATE`), and map coordinates.
- **Maps & Geocoding:** Interactive Leaflet + OpenStreetMap (`GeoapifyTileLayer`) neighbourhood map, forward address search (scoped to India), reverse geocoding, and coordinate-level caching with fallback when no Geoapify key is configured.
- **Community Corroboration:** One-vote-per-user upvoting enforced by a compound unique MongoDB index (`issueId + userId`) and chronological citizen comments during the interaction window.
- **JanAI Advisory Triage:** Google Gemini (`@google/genai`) classifies non-PII comment stances (`SUPPORTS_REPORT`, `CHALLENGES_REPORT`, `NEUTRAL`) with prompt-injection instructions, while the backend deterministically calculates a `0–100` Community Support Score (`calculateCommunitySupportScore`). Admins always make the final `APPROVE` or `REJECT` decision.

### Proposal & Execution Tracking
- **Three Provider Archetypes:** Multi-step onboarding and document verification for `INDIVIDUAL`, `NGO`, and `VOLUNTEER_GROUP` accounts, plus an account-activation gate requiring payout details (`accountHolderName`, `upiId`, and optional bank account/IFSC).
- **Dual-Mode Workspace:** Approved providers switch cleanly between **Citizen Mode** (`USER`) and **Provider Workspace** (`SERVICE_PROVIDER`) via `/api/v1/auth/switch-mode`, issuing fresh mode-scoped access JWTs.
- **Structured Bids & AI Comparison:** Providers submit team size, estimated hours, itemized budgets (integer paise), non-overlapping daily `HH:mm` roadmaps, and NGO community flags. Admins can generate cached JanAI individual summaries and cross-proposal recommendations.
- **Execution & Proof Verification:** Tracks `UPCOMING`, `POSTPONEMENT_REQUESTED`, `POSTPONED`, `RESCHEDULED`, `DELAYED`, and `ONGOING` execution states, schedule audit history, and completion-proof photo review.

### Community Funding & Financial Ledger
- **Stripe PaymentIntent Checkout:** Supports preset and custom INR contributions (minimum ₹1.00 / 100 paise), optional donor anonymity, and embedded Stripe Payment Element (`DonateModal` + `StripeCheckoutForm`).
- **Concurrency-Safe Funding Caps:** Atomically reserves contribution amounts (`reserveFunding`) using conditional MongoDB `$expr` checks so simultaneous donations cannot exceed `fundingTargetPaise`.
- **Signed Webhook Processing:** Raw-body webhook verification (`/api/v1/donations/webhook`) processes `payment_intent.succeeded`, `payment_intent.payment_failed`, and `payment_intent.canceled` idempotently inside MongoDB transactions, crediting `JanFixFundsAccount` / `JanFixFundsTransaction` and transitioning funded issues to `GOAL_REACHED`.
- **Financial Dashboards:** Separate read-only ledgers for citizen inflows (`AdminFundsPage`), platform fee recognition & revenue trends (`AdminPlatformRevenuePage`), and internal provider wallet balances/tranches (`ProviderWalletPage` & `AdminProviderReleasesPage`).

### Community Engagement & Real-Time Updates
- **Private Issue Collaboration:** Post-approval `PRIVATE` issues restrict viewing, upvoting, commenting, donating, and activity registration to the reporter, admins, and explicitly added verified members (`PrivateIssueAccessPolicy`).
- **NGO Community Activities:** NGO proposals configured with `OPEN_COMMUNITY` participation expose capacity-bounded event registration (`RegisterCommunityActivityUseCase` with unique registration indexes and normalized 10-digit phone validation).
- **Live Activity Chat:** Socket.IO room-based messaging (`activity:<issueId>`) for registered participants with REST cursor pagination, client-side `clientMessageId` deduplication, Redis/in-memory sliding-window rate limiting (`15` messages / `10s`), and automatic chat archiving when the issue is `RESOLVED`.
- **Real-Time Notifications:** Socket.IO user rooms (`NotificationSocketManager` with cross-tab `BroadcastChannel` sync) backed by a transactional MongoDB Outbox (`NotificationOutboxService`) that retries failed deliveries with exponential backoff.

---

## Screenshots and Product Walkthrough

> [!NOTE]
> The repository does not currently contain static screenshot or video assets. Capture and commit screenshots (for example under `docs/images/`) and link them below to complete the visual walkthrough.

<!-- TODO: Add verified application screenshots once captured from https://janfix.online or local dev -->

| Screen / Flow | Description | Asset Status |
| :--- | :--- | :--- |
| **Citizen Home & Map Explorer** | Public stats, featured community activity, recent reports, and Leaflet/Geoapify neighbourhood map. | *TODO: Add screenshot* |
| **Report Issue Modal** | Photo upload (S3), category selector, visibility toggle, and interactive coordinate picker. | *TODO: Add screenshot* |
| **Issue Details & JanAI Card** | Community upvotes, comments, JanAI support score breakdown, and admin moderation controls. | *TODO: Add screenshot* |
| **Admin Operations & Proposals** | Proposal comparison table, JanAI recommendation card, NOC review, and fund release console. | *TODO: Add screenshot* |
| **Service Provider Workspace** | Provider command centre, proposal builder (budget + `HH:mm` roadmap), work scheduling, and wallet ledger. | *TODO: Add screenshot* |
| **Community Crowdfunding** | Fundraising progress bar, contributor list, and Stripe Payment Element modal. | *TODO: Add screenshot* |
| **Community Activity Chat** | Real-time Socket.IO participant chat for NGO-led community drives. | *TODO: Add screenshot* |

---

## Technology Stack

| Category | Technologies & Verified Versions | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React `19.2.6`, TypeScript `~6.0.2`, Vite `8.0.12`, Tailwind CSS `4.3.0` | SPA UI, responsive utility styling, production bundling |
| **Routing & State** | React Router DOM `7.17.0`, Zustand `5.0.14`, Axios `1.17.0` | Mode/role-aware route guards, auth/notification state, silent token-refresh queue |
| **Forms & Validation** | React Hook Form `7.78.0`, `@hookform/resolvers` `5.4.0`, Zod `4.4.3` | Schema-validated onboarding, reporting, proposals, and admin forms |
| **Maps & UI** | Leaflet `1.9.4`, `react-leaflet` `5.0.0`, Lucide React `1.17.0`, React Hot Toast `2.6.1` | Interactive issue mapping, Geoapify tiles/geocoding, icons, toasts |
| **Backend** | Node.js `22.23.1`, Express `5.2.1`, TypeScript `6.0.3`, `tsx` `4.22.4` | Clean Architecture REST API server and background workers |
| **Database & Cache** | MongoDB + Mongoose `9.6.3`, Redis (`redis` `6.0.0`) | Multi-document ACID transactions, 22 Mongoose models, OTP TTL store & chat rate limiting |
| **Real-Time** | Socket.IO `4.8.4` (`socket.io` & `socket.io-client`) | Live notifications and community activity chat with cookie-authenticated handshakes |
| **Authentication** | `jsonwebtoken` `9.0.3`, `bcryptjs` `3.0.3`, `google-auth-library` `11.0.2`, `@react-oauth/google` `0.13.5` | HTTP-only JWT cookies (access/refresh/reset), password/OTP hashing, Google Sign-In |
| **Payments** | Stripe (`stripe` `23.2.0`, `@stripe/stripe-js` `10.3.0`, `@stripe/react-stripe-js` `7.1.0`) | PaymentIntent checkout (INR / paise) and HMAC-verified webhooks (Test Mode) |
| **AI** | Google Gemini (`@google/genai` `3.0.0`, default `gemini-3.8-flash`) | Advisory comment stance classification and proposal analysis/comparison |
| **Storage & Email** | AWS S3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`), Multer `2.2.0`, Nodemailer `8.0.10` | Private media uploads with 900s presigned URLs; Gmail SMTP OTP delivery |
| **Security & Logging** | `express-rate-limit` `8.7.1`, `cors` `2.8.6`, `cookie-parser` `1.4.7`, Pino `10.4.0` | Endpoint rate limiting, credentialed CORS, structured JSON logging |
| **Testing & QA** | Vitest `5.1.2`, `@vitest/coverage-v8`, Supertest `7.3.2`, React Testing Library `16.3.3`, `jsdom` `31.2.0`, k6, ESLint `10.x` | Unit, integration, component/hook/route tests, V8 coverage, load script, linting |
| **Infrastructure & CI/CD** | Docker (multi-stage Alpine), Docker Compose, Nginx (`nginx:alpine`), GitHub Actions, GHCR, AWS OIDC + EC2 SSM | Container builds, image publishing, automated zero-SSH EC2 deployments |

---

## System Architecture

### High-Level Platform & Deployment Topology

```mermaid
flowchart LR
    Browser["React 19 SPA (Browser)"]
    StripeJS["Stripe.js / Payment Element"]
    Geoapify["Geoapify APIs and Tiles"]
    GoogleOAuth["Google OAuth 2.0"]

    Browser -->|HTTPS| Nginx["Nginx Container (:80)"]
    Browser --> StripeJS
    Browser --> Geoapify
    Browser --> GoogleOAuth

    subgraph DockerHost["Production Docker Compose Stack (AWS EC2)"]
        Nginx -->|"Static SPA"| Static["Vite Built Assets"]
        Nginx -->|"/api/* & /socket.io/* (WebSocket Upgrade)"| Backend["Express 5 + Socket.IO (:5000)"]
    end

    Backend -->|"ACID Transactions (22 Models)"| MongoDB[("MongoDB Atlas / Replica Set")]
    Backend -->|"OTP TTL & Chat Rate Limit"| Redis[("Redis (Optional In-Memory Fallback)")]
    Backend -->|"PutObject / Presigned GET"| S3[("AWS S3 Bucket")]
    Backend -->|"JanAI Analysis"| Gemini["Google Gemini API"]
    Backend -->|"PaymentIntents"| StripeAPI["Stripe API"]
    StripeAPI -->|"POST /api/v1/donations/webhook (Raw Body + Signature)"| Backend
    Backend -->|"SMTP OTPs"| SMTP["Gmail SMTP (Nodemailer)"]
```

### Clean Architecture & Backend Design

The backend (`backend/src/`) follows a layered **Clean Architecture** separation:

1. **Domain Layer (`domain/`):** Pure entities (`Issue`, `Proposal`, `Donation`, `User`, `ProviderWallet`, etc.), domain enums (`IssueStatus`, `ExecutionStatus`, `ProposalStatus`, `Role`), repository/service port interfaces (`IIssueRepository`, `IIssueAIService`, `IProposalSelectionRepository`), and domain policies (`PrivateIssueAccessPolicy`, `communityActivityRegistrationPolicy`, `publicIssuePolicy`).
2. **Application Layer (`application/`):** 103 single-purpose use cases (e.g., `ApproveIssueUseCase`, `HandleStripeWebhookUseCase`, `SelectProposalUseCase`, `ReleaseOperationalSupportUseCase`, `ReviewIssueCompletionUseCase`), DTOs, mappers, and cross-cutting application services (`NotificationOutboxService`, `DelayedWorkDetectorService`, `communitySupportScoreCalculator`).
3. **Infrastructure Layer (`infrastructure/`):** Mongoose models & schemas, repository implementations using MongoDB `ClientSession` transactions, `StripeService`, `GeminiIssueAIService`, `GeminiProposalAIService`, `S3StorageService`, `RedisOtpRepository`, `JwtService`, `GoogleAuthService`, `EmailService`, and Socket.IO server/auth/rate-limiter.
4. **Presentation Layer (`presentation/`):** Express 5 routers (performing explicit constructor dependency injection), Zod validation schemas, controllers, error formatting middleware, and auth/role/mode/rate-limit middlewares.

### AI-Assisted Verification Architecture (**JanAI**)

JanAI is strictly **advisory** — it never executes state transitions or approves/rejects civic issues automatically:

1. **Eligibility Gate:** `GetIssueAIAnalysisUseCase` verifies that the issue's interaction window has closed (`isIssueEligibleForReview`). Until then, it returns `PENDING` without calling Gemini.
2. **Concurrency Lock & Cutoff:** `AnalyzeIssueCommentsUseCase` acquires an atomic processing lock (`acquireProcessingLock`) and reads only comments posted on or before `cutoffDate` (`createdAt + ISSUE_INTERACTION_WINDOW_MS`).
3. **Privacy & Prompt-Injection Isolation:** Only `{ id, body }` pairs plus issue title/description are sent to `GeminiIssueAIService` (zero user names, emails, or IDs). The system instruction directs Gemini to treat all comment bodies as untrusted text and strictly output `SUPPORTS_REPORT`, `CHALLENGES_REPORT`, or `NEUTRAL`.
4. **Deterministic Scoring:** `calculateCommunitySupportScore` computes the `0–100` score exclusively in backend TypeScript:
   ```text
   score = clamp(round(50 + 50 * ((supportCount - challengeCount) / (supportCount + challengeCount))), 0, 100)
   ```
   If `supportCount + challengeCount === 0`, the score is `null` (`INSUFFICIENT_DATA`).
5. **Proposal Analysis:** For issues with multiple proposals, `GeminiProposalAIService` generates individual proposal summaries and cross-proposal recommendations cached in MongoDB (`IndividualProposalSummary`, `IssueProposalRecommendation`) and invalidated when proposal `updatedAt` advances.

### Stripe Payment & Webhook Sequence

```mermaid
sequenceDiagram
    actor Citizen
    participant UI as "DonateModal (React + Stripe Elements)"
    participant API as "Express API (/api/v1/donations)"
    participant DB as "MongoDB (ACID Transaction)"
    participant Stripe as "Stripe API / Webhooks"

    Citizen->>UI: Select INR amount and submit
    UI->>API: POST /donations/create-intent
    API->>DB: Reserve funding atomically ($expr <= target) and create PENDING Donation
    API->>Stripe: Create PaymentIntent (paise + idempotencyKey + metadata)
    Stripe-->>API: clientSecret + paymentIntentId
    API-->>UI: { donationId, clientSecret }
    UI->>Stripe: stripe.confirmPayment()
    Stripe-->>API: POST /donations/webhook (raw Buffer + stripe-signature)
    API->>API: Verify signature and validate amount/currency/metadata
    API->>DB: Mark Donation SUCCEEDED, credit JanFixFunds, increment raised amount
    Note over API,DB: If amountRaisedPaise >= fundingTargetPaise, transition to GOAL_REACHED and notify provider via Outbox
    UI->>API: Poll GET /donations/:id/status until terminal state
```

---

## Project Structure

```text
JanFix/
├── .github/workflows/
│   ├── ci.yml                              # Lint, typecheck, build, and automated test suite
│   ├── publish-images.yml                  # Build & push backend/frontend images to GHCR (main)
│   └── deploy-production.yml               # AWS OIDC + SSM deployment to EC2 + health check
├── backend/
│   ├── src/
│   │   ├── app.ts                          # Express 5 app, raw Stripe webhook mount, CORS, route wiring
│   │   ├── server.ts                       # HTTP server, DB/Redis connect, Socket.IO, workers, graceful shutdown
│   │   ├── domain/                         # Pure entities, enums, domain policies, repository/service interfaces
│   │   ├── application/
│   │   │   ├── dto/                        # Request/response DTOs per module
│   │   │   ├── mappers/                    # Entity-to-DTO mappers
│   │   │   ├── services/                   # Outbox worker, delayed work detector, scoring, access policies
│   │   │   └── use-cases/                  # 103 use cases (admin, auth, category, chat, donation, issue, provider, upload)
│   │   ├── infrastructure/
│   │   │   ├── config/                     # Zod env validation + test-DB safety guard, Redis, S3 client
│   │   │   ├── database/schemas/           # Reusable Mongoose sub-schemas
│   │   │   ├── models/                     # 22 Mongoose models & indexes
│   │   │   ├── repositories/               # MongoDB & Redis repository implementations
│   │   │   ├── services/                   # Gemini AI, Stripe, Google OAuth, JWT, Nodemailer
│   │   │   ├── socket/                     # Socket.IO server, cookie auth middleware, chat rate limiter
│   │   │   └── storage/                    # S3StorageService (upload, presigned URLs, delete)
│   │   ├── presentation/
│   │   │   ├── controllers/                # HTTP request handlers
│   │   │   ├── middlewares/                # Auth, RBAC, activeMode, rate limiters, Multer, Zod validate, error handler
│   │   │   ├── routes/                     # Express routers + manual DI composition
│   │   │   └── validators/                 # Zod schemas per endpoint
│   │   ├── shared/                         # Constants, HttpStatusCode, Pino logger, response helpers, schedule/date utils
│   │   └── tests/                          # Legacy standalone integration/verification scripts
│   ├── tests/
│   │   ├── setup/                          # unitSetup.ts, integrationSetup.ts, mongoTestHarness.ts
│   │   ├── unit/                           # 9 offline Vitest unit test suites (70 tests)
│   │   └── integration/                    # 5 Vitest HTTP, MongoDB & Socket.IO integration suites
│   ├── load-tests/issues-list.js           # k6 smoke load test script
│   ├── Dockerfile                          # Multi-stage Node 22 Alpine build
│   ├── .env.example                        # Safe runtime env template
│   └── .env.test.example                   # Safe isolated test env template
├── frontend/
│   ├── nginx/default.conf                  # SPA fallback + /api/ and /socket.io/ reverse proxy
│   ├── src/
│   │   ├── api/axios.ts                    # Credentialed Axios instance + queued 401 refresh interceptor
│   │   ├── app/AuthInitializer.tsx         # Session hydration & bfcache re-validation
│   │   ├── components/                     # Shared layout & reusable UI primitives
│   │   ├── features/                       # Feature-sliced modules (admin, auth, chat, donations, issues, notifications, profile, provider)
│   │   ├── hooks/                          # useCountdown, useDeferredFetch, useIntersectionObserver
│   │   ├── routes/                         # ProtectedRoute, RoleProtectedRoute, UserModeRoute, ProviderModeRoute
│   │   ├── store/authStore.ts              # Zustand auth/mode state & logout session marker
│   │   └── utils/                          # Currency (INR/paise), date, and auth utilities
│   ├── Dockerfile                          # Multi-stage Vite build -> Nginx Alpine runtime
│   └── .env.example                        # Safe frontend build-time env template
├── docker-compose.yml                      # Local container orchestration (backend :5000, frontend :80)
├── docker-compose.prod.yml                 # Production GHCR image composition
├── TESTING.md                              # Comprehensive automated testing & safety guide
└── package.json                            # Root workspace convenience test scripts
```

---

## Getting Started

### Prerequisites

- **Node.js** `22.x` (CI & Dockerfiles pin `22.23.1`) and **npm**
- **MongoDB** (Atlas or local replica set — required for Mongoose multi-document ACID transactions in proposal selection, Stripe webhook accounting, operational releases, and completion reviews)
- **Redis** (required for OTP registration/password-reset persistence; chat rate limiting degrades gracefully to in-memory if Redis is offline)
- **External Service Accounts / Keys** for full local feature parity:
  - Google Cloud OAuth Client ID (`@react-oauth/google` + `google-auth-library`)
  - Stripe Test Mode keys (`sk_test_...`, `pk_test_...`, and webhook signing secret via `stripe listen`)
  - Google Gemini API key (`@google/genai`)
  - AWS S3 bucket + IAM credentials (for photo & document uploads)
  - Gmail SMTP / App Password (for OTP emails)
  - Geoapify API key (optional — map UI falls back cleanly if omitted)

### Option 1: Local Development (Node + Vite)

1. **Clone the repository**

   ```bash
   git clone https://github.com/Melvin-James/JanFix.git
   cd JanFix
   ```

2. **Install dependencies**

   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```

3. **Configure environment files**

   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```

   Populate the placeholders in `backend/.env` and `frontend/.env` with your local/test credentials (see [Environment Variables](#environment-variables)).

4. **Start the backend API & Socket.IO server**

   ```bash
   npm --prefix backend run dev
   ```

   Runs `tsx watch src/server.ts` on `http://localhost:5000` (with Mongoose auto-indexing/collections created on connect; no separate SQL migration CLI is required).

5. **Start the frontend Vite dev server**

   ```bash
   npm --prefix frontend run dev
   ```

   Serves the React application on `http://localhost:5173`.

6. **Optional — Forward Stripe test webhooks locally**

   ```bash
   stripe listen --forward-to localhost:5000/api/v1/donations/webhook
   ```

   Copy the emitted `whsec_...` secret into `STRIPE_WEBHOOK_SECRET` in `backend/.env`.

### Option 2: Docker Compose

Ensure `backend/.env` is configured, then build and start both services:

```bash
VITE_GEOAPIFY_API_KEY=your_geoapify_key docker compose up --build
```

- Frontend (Nginx): `http://localhost` (port `80`), proxying `/api/` and `/socket.io/` to `backend:5000`.
- Backend API: `http://localhost:5000`.

> [!NOTE]
> `docker-compose.yml` passes `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`, and `VITE_GEOAPIFY_API_KEY` as frontend Docker build arguments, while `VITE_STRIPE_PUBLISHABLE_KEY` is currently passed in `.github/workflows/publish-images.yml` (not in `docker-compose.yml`). For testing Stripe Payment Element locally, use Option 1 with `frontend/.env`.

---

## Environment Variables

### Backend Runtime Variables (`backend/.env`)

Validated strictly at startup by `backend/src/infrastructure/config/env.ts` using Zod. Missing required variables terminate the process cleanly.

| Variable | Component | Purpose | Required | Example / Placeholder |
| :--- | :--- | :--- | :--- | :--- |
| `PORT` | Backend | HTTP & Socket.IO server port | No (default `5000`) | `5000` |
| `NODE_ENV` | Backend | Runtime mode (`development`, `production`, `test`) | No (default `development`) | `development` |
| `LOG_LEVEL` | Backend | Pino log level (`fatal`..`trace`, `silent`) | No (default `info`) | `info` |
| `CLIENT_URL` | Backend | Allowed CORS & Socket.IO origin URL | No (default `http://localhost:5173`) | `http://localhost:5173` |
| `TRUST_PROXY` | Backend | Express proxy hop count or `'loopback'` (rejects `'true'`) | No | `1` |
| `MONGO_URI` | Backend | MongoDB connection URI (`mongodb://` or `mongodb+srv://`) | **Yes** | `mongodb+srv://<user>:<pass>@<host>/JanFix?retryWrites=true&w=majority` |
| `MONGO_SERVER_SELECTION_TIMEOUT_MS` | Backend | MongoDB selection timeout (`1000–60000` ms) | No (default `10000`) | `10000` |
| `REDIS_URL` | Backend | Redis connection URL (`redis://`, `rediss://`, `unix:`) | **Yes** | `redis://<user>:<pass>@<host>:<port>` |
| `REDIS_CONNECT_TIMEOUT_MS` | Backend | Redis connection timeout (`1000–60000` ms) | No (default `8000`) | `8000` |
| `REDIS_MAX_CONNECT_RETRIES` | Backend | Max Redis reconnect retries (`0–20`) | No (default `3`) | `3` |
| `JWT_ACCESS_SECRET` | Backend | Signing key for 15-minute access JWTs | **Yes** | `replace-with-access-secret` |
| `JWT_REFRESH_SECRET` | Backend | Signing key for 7-day refresh JWTs | **Yes** | `replace-with-refresh-secret` |
| `JWT_RESET_SECRET` | Backend | Signing key for 10-minute password-reset JWTs | **Yes** | `replace-with-reset-secret` |
| `EMAIL_USER` | Backend | Gmail SMTP sender address for OTP emails | **Yes** | `noreply@example.com` |
| `EMAIL_PASS` | Backend | Gmail SMTP app password | **Yes** | `replace-with-smtp-password` |
| `GOOGLE_CLIENT_ID` | Backend | Google OAuth Client ID for `verifyIdToken` audience check | **Yes** | `replace-with-id.apps.googleusercontent.com` |
| `AWS_REGION` | Backend | AWS region for S3 bucket | **Yes** | `ap-south-1` |
| `AWS_BUCKET_NAME` | Backend | S3 bucket storing issue/provider documents | **Yes** | `replace-with-bucket-name` |
| `AWS_ACCESS_KEY_ID` | Backend | IAM access key ID for S3 operations | **Yes** | `replace-with-access-key-id` |
| `AWS_SECRET_ACCESS_KEY` | Backend | IAM secret access key for S3 operations | **Yes** | `replace-with-secret-access-key` |
| `GEMINI_API_KEY` | Backend | Google Gemini API key for JanAI services | **Yes** | `replace-with-gemini-api-key` |
| `GEMINI_MODEL` | Backend | Gemini model identifier | No (default `gemini-3.8-flash`) | `gemini-3.8-flash` |
| `STRIPE_SECRET_KEY` | Backend | Stripe API secret key | **Yes** | `sk_test_replace_with_stripe_secret_key` |
| `STRIPE_WEBHOOK_SECRET` | Backend | Stripe webhook endpoint signing secret | **Yes** | `whsec_replace_with_webhook_secret` |
| `STRIPE_CURRENCY` | Backend | Payment currency code | No (default `inr`) | `inr` |

### Backend Test Variables (`backend/.env.test`)

| Variable | Component | Purpose | Required for Integration Tests | Example / Placeholder |
| :--- | :--- | :--- | :--- | :--- |
| `MONGODB_TEST_URI` | Backend Test | Isolated test MongoDB URI (enforced to end in `_test` / `-test`, e.g. `janfix_test`) | **Yes** | `mongodb+srv://<user>:<pass>@<host>/janfix_test?retryWrites=true&w=majority` |
| `REDIS_URL` | Backend Test | Isolated dummy or test Redis endpoint | **Yes** | `redis://127.0.0.1:6399` |

### Frontend Build-Time Variables (`frontend/.env`)

Vite embeds `VITE_*` variables into static assets at **build time** (passed as Docker `ARG`s in `frontend/Dockerfile` during image builds).

| Variable | Component | Purpose | Required | Example / Placeholder |
| :--- | :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Frontend | Base URL for Axios & Socket.IO origin resolution (`/api/v1` in Nginx prod) | **Yes** | `http://localhost:5000/api/v1` |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Google OAuth Client ID for `GoogleOAuthProvider` | **Yes** | `replace-with-id.apps.googleusercontent.com` |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Frontend | Stripe publishable key for Stripe Elements | **Yes** (for payments) | `pk_test_replace_with_publishable_key` |
| `VITE_GEOAPIFY_API_KEY` | Frontend | Browser-visible Geoapify key for map tiles & geocoding | No | `""` |
| `VITE_MAP_DEFAULT_LATITUDE` | Frontend | Default map viewport latitude | No (default `9.9312`) | `9.9312` |
| `VITE_MAP_DEFAULT_LONGITUDE` | Frontend | Default map viewport longitude | No (default `76.2673`) | `76.2673` |
| `VITE_MAP_DEFAULT_ZOOM` | Frontend | Default map zoom level (`1–20`) | No (default `12`) | `12` |

---

## API Documentation

All REST routes are served under the **`/api/v1`** base prefix (configured in `backend/src/shared/constants/apiEndpoints.ts` and mounted in `backend/src/app.ts`). There is currently no generated OpenAPI/Swagger specification file in the repository.

| Route Prefix | Access / Mode Requirement | Key Operations |
| :--- | :--- | :--- |
| `/api/v1/auth` | Public + Authenticated (`/me`, `/profile`, `/switch-mode` non-admin) | Email registration + OTP verification, login, Google OAuth, forgot/reset password, JWT cookie refresh, mode switching (`USER` / `SERVICE_PROVIDER`) |
| `/api/v1/issues` | Authenticated `USER` mode (most routes); `GET /:issueId` & `GET /:issueId/comments` allow `ADMIN`; `GET /:issueId/donations` public | Create/list issues, public map & stats, community activity feed & registration, upvotes, comments, issue details |
| `/api/v1/private-issues` | Authenticated `USER` mode (reporter-only for additions, rate-limited user search) | Search verified users, list & add members to approved `PRIVATE` issues |
| `/api/v1/community-activities` | Authenticated `USER` mode + registered activity participant | Fetch chat room metadata & cursor-paginated chat history (`/:issueId/chat`, `/:issueId/messages`) |
| `/api/v1/provider` | Authenticated `USER` (onboarding) / `SERVICE_PROVIDER` + `requireActiveProvider` (workspace) | Multi-step onboarding/resubmission, payout activation, dashboard, category-matched issues, proposal CRUD, NOC upload, expected start date, postponement/reschedule, work start, completion proof, wallet & revenue analytics |
| `/api/v1/admin` | Authenticated `ADMIN` role only | Operations dashboard, provider application review, user/provider block-unblock, category CRUD, issue approval/rejection, JanAI comment & proposal insights, atomic proposal selection, NOC review, operational support release, postponement & completion review, versioned release-split settings, JanFix Funds ledger & platform revenue reporting |
| `/api/v1/donations` | `POST /webhook` public (Stripe-signed raw body); `GET /issues/:issueId` public; intent/status/retry require `USER` mode | Create/reuse Stripe PaymentIntent, Stripe webhook ingestion, donation status polling & payment retry, issue contributor listing |
| `/api/v1/notifications` | Authenticated (any role) | Paginated notifications, mark single or all notifications as read |
| `/api/v1/upload` | Authenticated (any role), Multer (`10 MB`, JPEG/PNG/PDF) | Upload media/documents to private S3 folders and return signed URL metadata |

**Real-Time Socket.IO Events** (cookie-authenticated handshake via `socketAuthMiddleware`):
- Server-to-client: `notification:new` (pushed to private `user:<userId>` rooms), `message:new`, `message:error`.
- Client-to-server (`USER` mode): `activity:join`, `activity:leave`, `message:send`.

---

## Testing

JanFix uses **Vitest** (`v5.1.2`) across both packages alongside **Supertest**, **React Testing Library**, and **k6**. See [TESTING.md](./TESTING.md) for the complete testing architecture, safety guards, and troubleshooting guide.

| Suite | Location | Scope & Environment |
| :--- | :--- | :--- |
| **Backend Unit** | `backend/tests/unit/**/*.test.ts` (9 files, 70 tests) | Offline Node environment (`unitSetup.ts`); verifies domain policies, Zod validators, Express middlewares, external service wrappers (mocked Stripe/S3/Gemini/SMTP/Google), and use cases. |
| **Backend Integration** | `backend/tests/integration/**/*.test.ts` (5 files) | Sequential execution (`fileParallelism: false`) against real Express 5 (`createApp()`), Mongoose `janfix_test` database, and live Socket.IO + `socket.io-client`. |
| **Backend Legacy Scripts** | `backend/src/tests/*.test.ts` (32 scripts; 22 in `test:legacy`) | Standalone `tsx` verification scripts enforcing `janfix_test` DB isolation; excludes live Gemini smoke check (`CONFIRM_LIVE_GEMINI_TEST=1`). |
| **Frontend Tests** | `frontend/src/**/__tests__/*.test.{ts,tsx}` (41 files, 205 tests) | Vitest + `jsdom` + React Testing Library; covers Axios refresh queueing, Zustand auth/mode isolation, hooks, routing guards, Stripe modal flows, Geoapify geocoding, maps, provider workspace, and admin dashboards. |
| **Load Test** | `backend/load-tests/issues-list.js` | k6 script checking `GET /api/v1/issues` latency (`p(95) < 1000ms`) and error rate (`< 1%`). |

### Running Tests

```bash
# Run all unit tests (backend offline + frontend jsdom — no database required)
npm run test:unit

# Run backend unit tests only
npm --prefix backend run test:unit

# Run frontend tests only
npm run test:frontend

# Run backend integration tests (requires backend/.env.test with MONGODB_TEST_URI ending in *_test)
npm run test:integration

# Run full suite (backend unit + integration, then frontend)
npm test

# Generate V8 coverage reports (written to backend/coverage/ and frontend/coverage/)
npm run test:coverage

# Lint and typecheck
npm --prefix backend run lint
npm --prefix backend run typecheck
npm --prefix frontend run lint
```

> [!IMPORTANT]
> **Test Database Isolation:** When `NODE_ENV=test`, `backend/src/infrastructure/config/env.ts` and `db.ts` enforce `assertSafeTestMongoUri()` and `isExplicitTestDatabaseName()`, refusing to run against `JanFix`, `janfix`, `admin`, `local`, `config`, or bare `test` databases. Integration tests also default Redis to unreachable local `127.0.0.1:6399` so live Redis instances are never mutated.

---

## CI/CD and Deployment

JanFix runs a three-stage automated GitHub Actions pipeline on `main` (and CI validation on pull requests/pushes to `dev` and `main`):

```mermaid
flowchart LR
    PR["Push / PR to dev or main"] --> CI["ci.yml"]
    subgraph CIStage["1. Continuous Integration"]
        direction TB
        C1["Backend: ESLint, Typecheck, tsc Build"]
        C2["Backend: Vitest Unit & Integration (janfix_test)"]
        C3["Frontend: ESLint, Vitest Suite, Vite Build"]
    end
    CI --> CIStage
    CIStage -->|"On success on main"| PUB["publish-images.yml"]
    PUB -->|"Buildx Multi-Stage Push (:latest & :sha)"| GHCR[("ghcr.io/melvin-james/janfix-*")]
    GHCR -->|"On workflow_run success"| DEP["deploy-production.yml"]
    DEP -->|"AWS OIDC (ap-south-1)"| SSM["AWS SSM: AWS-RunShellScript"]
    SSM -->|"docker compose -f docker-compose.prod.yml pull & up -d --force-recreate"| EC2["AWS EC2 Host"]
    DEP -->|"curl --fail --retry 12"| Health["Verify https://janfix.online/"]
```

1. **Continuous Integration ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)):** Runs three parallel jobs (`backend-checks`, `backend-tests` serialized via `concurrency` group `backend-integration-janfix-test`, and `frontend`) on Node `22.23.1`. Verifies explicitly that `MONGODB_TEST_URI` targets `janfix_test` and `REDIS_TEST_URL` is unset before executing `npm run test:ci`.
2. **Container Publishing ([`.github/workflows/publish-images.yml`](./.github/workflows/publish-images.yml)):** Triggered automatically after `CI` succeeds on `main`. Builds multi-stage Alpine Docker images for `backend` and `frontend` (baking build-time `VITE_*` variables) and pushes `:latest` and `:<head_sha>` tags to GitHub Container Registry (`ghcr.io`).
3. **Production Deployment ([`.github/workflows/deploy-production.yml`](./.github/workflows/deploy-production.yml)):** Triggered automatically after `Publish Docker Images` succeeds on `main` (serialized via `production-deployment` concurrency group). Uses **AWS OIDC (`id-token: write`)** in `ap-south-1` to assume an IAM deployment role without static AWS credentials, executes `docker compose -f docker-compose.prod.yml pull` and `up -d --force-recreate` on the EC2 host via **AWS Systems Manager (`AWS-RunShellScript`)**, polls execution status, and verifies `https://janfix.online/` responds cleanly.

---

## Security Considerations

### Implemented Protections
- **Credential & OTP Hashing:** Passwords and 6-digit OTPs are hashed with `bcryptjs` (`10` salt rounds); Redis stores OTP hashes with a `300`-second TTL.
- **Cookie-Based JWT & OAuth:** Access (`15m`), refresh (`7d`), and reset (`10m`) tokens are signed with separate secrets; auth tokens are stored in `httpOnly`, `sameSite: "strict"` cookies and never returned in JSON bodies. Google Sign-In verifies ID tokens server-side against `GOOGLE_CLIENT_ID`.
- **RBAC, Mode Isolation & Access Policies:** Express middlewares (`authenticate`, `authorizeRoles`, `forbidRoles`, `requireCitizenRole`, `requireActiveMode`, `requireActiveProvider`) and Socket.IO handshake middleware (`socketAuthMiddleware`) revalidate database account status (`BLOCKED` rejection) and prevent `ADMIN` accounts from invoking citizen/provider flows. `PrivateIssueAccessPolicy` enforces membership checks on private issues.
- **Input & Environment Validation:** All request bodies/queries use strict Zod schemas (`validate` middleware), and startup config fails fast on invalid `env.ts` schemas (including rejecting `TRUST_PROXY=true`).
- **Payment Integrity:** `/api/v1/donations/webhook` mounts before `express.json()` with `express.raw({ type: "application/json" })`, verifies `stripe-signature`, validates expected amount/currency/metadata, and relies on atomic conditional DB updates.
- **Rate Limiting & Storage:** Express `searchRateLimit` (`60 req/min`), `privateIssueSearchRateLimit` (`10 req/min` keyed by user/IP), and Socket.IO `checkChatRateLimit` (`15 msgs/10s`). S3 uploads restrict MIME types (`image/jpeg`, `image/png`, `application/pdf`) and size (`10 MB`) and serve private files via `900`-second presigned URLs.

### Hardening Recommendations (Observed in Codebase)
- **Cookie `secure` Flag:** `backend/src/shared/constants/auth.constants.ts` currently sets `secure: false` on `AuthCookieOptions` (for local HTTP development); gating `secure: env.NODE_ENV === "production"` is recommended for strict HTTPS cookie enforcement.
- **Security Headers (`helmet`):** `helmet` is listed in `backend/package.json` dependencies but is not currently mounted in `backend/src/app.ts`; adding `helmet()` (or setting security headers at the Nginx edge) is recommended.

---

## Current Limitations and Roadmap

### Implemented MVP Capabilities
- Full citizen reporting, geo-mapping, upvotes, comments, and private issue member collaboration.
- Multi-step provider onboarding (`INDIVIDUAL`, `NGO`, `VOLUNTEER_GROUP`), payout-details activation, and dual-mode workspace.
- JanAI advisory comment triage, deterministic support scoring, and proposal comparison/summaries.
- Atomic proposal selection, authority NOC upload/review, Stripe Test Mode crowdfunding, configurable tranche splits, schedule/postponement/delay tracking, completion verification, NGO community activities, live Socket.IO chat, and transactional outbox notifications.

### Known Limitations
- **Active Test Window Overrides:** Interaction window (`5 min`) and proposal submission window (`10 min`) are currently set to short testing durations in source code rather than the `24-hour` / `5-day` production constants.
- **Stripe Test Mode & Refunds:** Payments run in Stripe Test Mode (`automaticStripeRefundWebhookSupported: false`); automated Stripe refund initiation and `charge.refunded` webhook handling are not implemented (though `REFUNDED` / `CONTRIBUTION_REVERSAL` schema types exist).
- **Internal Provider Wallet Only:** `ProviderWallet` credits (`20%` / `80%`) are tracked in an internal MongoDB ledger; automated external bank/UPI settlement transfers are not implemented.
- **Manual Authority NOCs:** No external municipal/government authority API integration exists; NOCs rely on uploaded documents reviewed by admins.
- **In-Process Workers:** `NotificationOutboxService` and `DelayedWorkDetectorService` run on `setInterval` inside `server.ts` (oriented toward a single backend instance).
- **Not Yet Implemented:** Volunteer participation certificates, provider ratings/reviews, and an OpenAPI/Swagger specification.

### Planned / Future Improvements
- Restore production `24h` interaction and `5-day` proposal windows (or move both to validated `env.ts` configuration).
- Enable HTTPS-conditional `secure` auth cookies and mount `helmet()` in Express.
- Add volunteer participation certificate generation for completed community activities and a post-resolution provider rating system.
- Integrate Stripe `charge.refunded` webhook handling and external payout disbursement workflows.
- Add `VITE_STRIPE_PUBLISHABLE_KEY` build-arg support to `docker-compose.yml` and publish OpenAPI documentation.

---

## Contributing

Contributions are welcome. Please follow the repository's existing development workflow:

1. Fork the repository and create a branch from `dev` (e.g., `feat/your-feature` or `fix/your-bugfix`).
2. Follow the commit prefix conventions used across the repo (`feat:`, `fix:`, `ci:`, `test:`, `chore:`).
3. Ensure linting, typechecking, and unit tests pass locally before opening a Pull Request targeting `dev`:

   ```bash
   npm --prefix backend run lint
   npm --prefix backend run typecheck
   npm --prefix frontend run lint
   npm run test:unit
   ```

4. If modifying API routes, Mongoose models, or Socket.IO handlers, run `npm run test:integration` against your isolated `janfix_test` database (see [TESTING.md](./TESTING.md)).

---

## License

No `LICENSE` file is currently present at the root of this repository (`backend/package.json` declares `"license": "ISC"`, while `frontend/package.json` is marked `"private": true`). Please consult the repository owner before using, modifying, or redistributing this codebase in production.

---

## Contact and Project Links

- **Live Application:** [https://janfix.online](https://janfix.online)
- **GitHub Repository:** [https://github.com/Melvin-James/JanFix](https://github.com/Melvin-James/JanFix)
- **Issues & Bug Reports:** [https://github.com/Melvin-James/JanFix/issues](https://github.com/Melvin-James/JanFix/issues)
- **Automated Testing Guide:** [TESTING.md](./TESTING.md)
