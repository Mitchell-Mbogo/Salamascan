# SentinelPPE — AI-Assisted Pandemic PPE Compliance Scanner

SentinelPPE is a full-stack TypeScript web application designed for monitoring Personal Protective Equipment (PPE) compliance in public spaces (transit hubs, hospital triage lobbies, retail atriums, and diagnostic labs) during respiratory pandemics such as COVID-19 and its variants.

When a policy violation is detected, SentinelPPE **immediately flags the subject**, delivers **clear corrective guidance to the person** (via a dedicated public-facing Kiosk Display and formatted SMS alert preview), and **dispatches real-time alerts to relevant authorities** (via Server-Sent Events, escalation timers, audit logs, and optional HMAC-SHA256 signed HTTP webhooks).

---

## Key Capabilities

- **Multi-Source Scanner Viewport**
  - **Interactive Simulation Feed** (default out-of-the-box mode) — animated multi-person concourse with one-click scenario injection (*No Mask Entry*, *Exposed Nose*, *Missing Shield/Gloves*, *Crowd Surge*, *Reset Compliant*).
  - **Live Webcam, Image Upload & Video File** — runs TensorFlow.js (`BlazeFace` + `COCO-SSD`) directly in the browser with live bounding boxes, 6-point facial landmarks, and an inspectable **ROI Debug** overlay.
- **Policy & Risk Scoring Engine (`shared/policy.ts`)**
  - Configurable **Zone Policies** (*Transit Gate*, *Hospital Triage*, *Retail Atrium*, *Clinical Lab*).
  - Configurable **Pathogen Risk Profiles** (*Standard Respiratory*, *High-Transmissibility Variant*, *Airborne Containment Emergency*).
  - Transparent 0–100 exposure risk scoring, severity tiers (`low`, `moderate`, `high`, `critical`), and per-subject cooldown deduplication.
- **Dual-Channel Alerting & Escalation**
  - **Subject (Person) Channel**: Full-screen **Public Kiosk Display** with instant corrective guidance, nearest PPE dispenser location, synthesized Web Audio alert chimes, and formatted SMS preview payload.
  - **Authority Channel**: Real-time SSE incident stream (`/api/events`), severity/status filtering, snapshot capture, officer acknowledgement/resolution workflow, automatic escalation timer for unacknowledged high/critical alerts, CSV/JSON report export, and optional real **HMAC-SHA256 signed webhook dispatch**.
- **Analytics Dashboard**
  - 8-hour incident trend, severity distribution, violations by PPE category, and zone risk comparisons powered by Recharts.

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["React + Vite + TypeScript"]
    Sim["Simulation Feed"]
    Cam["Webcam / Image / Video"]
    ML["BlazeFace + COCO-SSD + YCbCr ROI Heuristic"]
    Kiosk["Public Kiosk Display"]
    Dash["Authority Console & Analytics"]
  end

  subgraph Server["Node.js + Express + TypeScript"]
    API["REST API (/api/*)"]
    Policy["Shared Policy & Risk Engine"]
    Store["Atomic JSON Store (data/sentinel-store.json)"]
    SSE["Server-Sent Events Hub"]
    Notify["Notification Dispatcher"]
  end

  Webhook["External Webhook (Optional, HMAC-SHA256)"]

  Sim --> Policy
  Cam --> ML --> Policy
  Policy -->|POST /api/incidents| API
  API --> Store
  API --> Notify
  Notify -->|Live Stream| SSE
  Notify -->|Optional HTTP POST| Webhook
  SSE --> Kiosk
  SSE --> Dash
```

---

## Honest Disclosure: What Is Real vs. Simulated

To stay technically transparent and avoid exaggerated ML claims:

| Component | Status | Notes |
| --- | --- | --- |
| **Person & Face Detection** | **Real Browser ML** | Uses `@tensorflow-models/coco-ssd` (`lite_mobilenet_v2`) and `@tensorflow-models/blazeface` running locally via TensorFlow.js. Requires internet on first camera/media load to download model weights. |
| **Mask Presence & Fit Check** | **Transparent Heuristic** | Compares YCbCr skin-tone ratios and luminance uniformity in nose & mouth ROIs against upper-cheek skin baseline using BlazeFace landmarks. It is **not** a clinical/FDA-cleared neural PPE classifier; lighting, shadows, and skin-colored masks can affect accuracy. |
| **Face Shield / Gloves / Gown** | **Camera: `N/A (Unverified)`** | Because BlazeFace and COCO-SSD cannot reliably detect clear visors, gloves, or gowns, camera mode explicitly returns `null` (`N/A`) rather than fabricating detections. Simulation mode exercises full multi-item policies. |
| **Authority Console Live Push** | **Real SSE** | Server-Sent Events push new incidents, status updates, and auto-escalations to all open tabs immediately. |
| **Outbound Webhook** | **Real (Opt-in)** | Setting `AUTHORITY_WEBHOOK_URL` sends real HTTP POST requests with optional `X-Sentinel-Signature` HMAC-SHA256 verification. |
| **Email & Visitor SMS** | **Simulated Preview** | Rendered cleanly as `dry_run` preview payloads in dispatch logs. Swap in Twilio/Resend/SMTP in `server/notifier.ts` for production delivery. |
| **Persistence** | **Local Atomic JSON** | Stored in `data/sentinel-store.json` behind a clean repository class (`IncidentStore`) to avoid native C++ build friction across OSes and Node versions. |

---

## Quick Start

### Prerequisites
- **Node.js** 20+ (tested on Node.js LTS)
- **npm** 10+

### Install & Run (Development)

```bash
npm install
npm run dev
```

- Frontend (Vite dev server): `http://localhost:5173`
- Backend API & SSE server: `http://localhost:4000`
- Vite automatically proxies `/api/*` requests to `http://localhost:4000`.

### Production Build & Start

```bash
npm run build
npm start
```

Serves both the REST/SSE API and the compiled frontend SPA from `http://localhost:4000`.

### Typecheck & Unit Tests

```bash
npm run typecheck
npm test
```

---

## Environment Variables

Copy `.env.example` to `.env` if you want to customize defaults:

```env
PORT=4000
DATA_FILE=data/sentinel-store.json
AUTHORITY_WEBHOOK_URL=
AUTHORITY_WEBHOOK_SECRET=
```

---

## REST API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server uptime, active SSE clients, store path, webhook status |
| `GET` | `/api/policies` | Zone policies and pathogen risk profile definitions |
| `GET` | `/api/events` | Server-Sent Events stream (`incident:created`, `incident:updated`, `incident:escalated`, `settings:updated`, `store:reset`) |
| `GET` | `/api/settings` | Fetch active configuration |
| `PATCH` | `/api/settings` | Update zone, pathogen profile, thresholds, or webhook URL |
| `POST` | `/api/settings/test-webhook` | Send a live connectivity test ping to the configured webhook |
| `GET` | `/api/incidents` | List incidents with optional `status`, `severity`, `zoneId`, `search`, `limit` filters |
| `GET` | `/api/incidents/:id` | Fetch single incident with dispatch logs and audit timeline |
| `POST` | `/api/incidents` | Evaluate an assessment against active policy, persist incident, and trigger dual-channel dispatch |
| `PATCH` | `/api/incidents/:id` | Transition status (`acknowledged`, `resolved`, `false_positive`) with officer note |
| `GET` | `/api/analytics` | Aggregated KPI metrics, hourly trends, severity/category/zone breakdowns |
| `POST` | `/api/reset` | Reset store (`{ "seed": true }` restores demo records; `{ "seed": false }` clears all) |

---

## Project Structure

```text
sentinel-ppe/
├── shared/          # Shared TypeScript contracts, zone/pathogen constants, pure policy engine
├── server/          # Express API, SSE hub, atomic JSON IncidentStore, webhook/notification dispatcher
├── src/
│   ├── components/  # Layout, ScannerView, AlertsView, KioskView, AnalyticsView, SettingsView
│   ├── lib/         # API/SSE client, hybrid TF.js detector, simulation engine, Web Audio, CSV/JSON export
│   └── tests/       # Vitest unit tests for policy engine, store persistence, escalation & HMAC signing
└── .github/         # GitHub Actions CI workflow (typecheck, test, build)
```

---

## Roadmap

- Swap the heuristic lower-face classifier with a dedicated fine-tuned ONNX/TF.js YOLOv8-PPE model (mask, improper fit, visor, gloves, gown).
- Add PostgreSQL/SQLite repository adapter implementing `IncidentStore` for multi-camera deployments.
- Integrate production SMS (Twilio) and Email (SMTP/Resend) providers inside `server/notifier.ts`.
- Add role-based authentication and privacy-preserving face blurring for exported snapshots.

---

## Privacy & Ethical Use

SentinelPPE is designed as a **safety-guidance and operational monitoring prototype**. Camera inference executes locally inside the browser, and no biometric identification or facial recognition is performed. Any real-world deployment should comply with local privacy regulations, signage requirements, and human-in-the-loop review policies.
