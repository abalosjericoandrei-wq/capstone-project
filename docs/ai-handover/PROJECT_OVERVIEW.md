# NJET project overview

**Noel & Jane E-bike Trading** is a capstone for a Philippine multi-branch e-bike retailer and service workshop. Customers need a way to find products, buy, submit verification, request service and track outcomes. Staff need branch stock, sale-time costs, physical bike identity and original purchase evidence to agree across counter sales, financing, repairs and historical records.

## One application, several workspaces

| Audience | Responsibility and entry |
| --- | --- |
| Visitor | Browse `/`, `/catalog`, `/shop`, product details, branch information, policies and `/help` |
| Customer | Sign in at `/login`, manage cart, checkout, orders, receipts, appointments, chat, notifications and account |
| Sales and branch staff | Use authorized parts of `/admin` for walk-ins, order review, collections, fulfillment, workshop release and CRM |
| Technician | Same staff app, personalized dashboard and `/admin/my-tasks` across assigned branches |
| Support, inventory and administrators | Permission-specific chat, catalog, stock, delivery, reporting, settings, staff access, audit and historical workflows |

A purchase records the customer and sale snapshot. Serialized inventory links a sold bike to that purchase. Handover provides warranty dates. Service cases and exchanges refer to those units. Reporting reads the same order and payment history. Read [business rules](BUSINESS_RULES.md) before changing the links.

## Technology baseline

Lockfile resolutions in `admin-app/package-lock.json` at the [audit revision](CURRENT_STATE.md). Verify again after any dependency update.

| Layer | Versions |
| --- | --- |
| App | Next.js 16.4.5, React and React DOM 19.3.0, TypeScript 5.9.3 |
| Data | Supabase JS 2.119.0, Supabase SSR 0.12.7, TanStack React Query 5.107.1, Zod 4.6.7 |
| UI | Tailwind CSS 4.3.5, Radix Select 2.4.1, React Hook Form 7.91.0, Lucide React 1.70.0, Sonner 2.0.8 |
| Specialist tools | Recharts 3.10.1, Leaflet 1.9.4, React Leaflet 5.0.0, Tesseract.js 7.0.0, @vladmandic/face-api 1.7.15 |
| Checks | Node 22 in CI, ESLint 9.39.5, Playwright 1.65.1, PGlite 0.5.15 |

## Boundaries and maturity

The repository contains a functional multi-role app, migrations through 225 and automated checks. Vercel hosts the intended web deployment. Supabase provides Postgres, Auth, Realtime and Storage. Brevo handles transactional email, the SMS gateway supports phone verification, Meta Messenger bridges chat and OSRM supports delivery routing. These integrations require environment-specific setup. Home Credit fields record financing arrangements. Do not assume a live lender API or payment settlement based on a recorded method.

Local, staging and production can have different schemas, credentials, callbacks, templates and data. Repository presence establishes implementation only. Certificate PDF issuance is incomplete. See [current state](CURRENT_STATE.md) for release risks, [development](DEVELOPMENT.md) for startup and [modules](MODULES.md) for task-specific paths. The root document and Python generator are separate artifacts. The deployable app lives in `admin-app/`.
