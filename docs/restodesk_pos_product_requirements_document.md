# Product Requirements Document (PRD) — RestoDesk POS (`restodesk-pos`)

* **Version:** 1.0 (Draft)
* **Repository:** `https://github.com/SyukronJR/restodesk-pos`
* **Current Status:** Initial repository setup & early KDS baseline (`src/app/(dashboard)/kds/page.tsx`) created
* **Target Stack:** Next.js (App Router, TypeScript), Tailwind CSS, Supabase (PostgreSQL, Auth, Realtime), `lucide-react`, `xlsx`

---

## 1. Product Overview & Goals
**RestoDesk POS** is a real-time Point of Sale (POS), QR-based table ordering system, and Kitchen Display System (KDS) designed generically for F&B businesses (cafes, restaurants, bakeries, and cloud kitchens) with multi-outlet support.

### Core Goals
* Synchronize orders from customers or cashiers to kitchen screens in real time without manual refreshes.
* Prevent race conditions and negative stock during concurrent transactions through atomic inventory deduction based on Bill of Materials (BOM / recipes).
* Enforce clear Role-Based Access Control (RBAC) across Owners, Cashiers, and Kitchen Staff.

### Non-Goals (Out of Scope for v1)
* Live production payment gateway integrations (v1 uses payment method recording / simulated status).
* Complex multi-country tax accounting or employee payroll.
* Native iOS/Android applications (focus on responsive web / PWA).

---

## 2. Personas & Access Control (RBAC)

| Role | Primary Routes | Core Permissions |
| :--- | :--- | :--- |
| **Customer (Public)** | `/order/[tableCode]` | View active menu items, attach per-item notes, submit table orders. |
| **CASHIER** | `/pos` | Create walk-in orders, process payments, monitor order statuses. |
| **KITCHEN_STAFF** | `/kds` | Filter tickets by station (`BAR`, `HOT_KITCHEN`, `COLD_BAR`, `PASTRY`), transition statuses `PREPARING` -> `READY` -> `COMPLETED`. |
| **OWNER** | `/admin/*`, `/pos`, `/kds` | Manage outlets, tables, menu items & recipes (BOM), raw ingredient stock, cashflow reports, and exports. |

---

## 3. Route Architecture & Current State

```text
src/
├── middleware.ts                          # Route protection & RBAC (verify/sync with DB policies)
├── lib/supabase/
│   ├── client.ts                          # Browser client (Realtime)
│   └── server.ts                          # Server client (RSC & API)
├── types/database.ts                      # PostgreSQL/Supabase TypeScript definitions
└── app/
    ├── login/page.tsx                     # Staff authentication
    ├── (public)/order/[tableCode]/page.tsx  # [Pending] QR ordering
    ├── (dashboard)/
    │   ├── kds/page.tsx                   # [Baseline Done] Live KDS + station filter
    │   ├── pos/page.tsx                   # [Pending] Cashier & checkout
    │   └── admin/                         # [Pending] Menu, BOM, inventory, reports
    └── api/reports/export/route.ts        # [Pending] Excel/CSV/PDF export
```

---

## 4. Functional Requirements & Acceptance Criteria

### 4.1 Auth & RBAC
* Authenticate via Supabase Auth email/password and redirect based on `profiles.role`.
* Deny unauthorized cross-role access to `/admin`, `/pos`, or `/kds` via middleware and RLS.

### 4.2 Kitchen Display System (`/kds`) — *Baseline Created*
* Display active orders (`PREPARING`, `READY`) ordered by `created_at ASC`.
* Subscribe to Supabase Realtime (`postgres_changes` on `orders`) to update tickets without reloading.
* Support station filters (`ALL`, `BAR`, `HOT_KITCHEN`, `COLD_BAR`, `PASTRY`) and status transition buttons.
* **Known polish items:** Avoid recreating browser clients inside effect dependency loops that cause unnecessary re-subscriptions, and ensure filtered station views stay consistent with per-item stations.

### 4.3 Customer QR Ordering (`/order/[tableCode]`)
* Validate active `table_code` under the corresponding `outlet_id`.
* Maintain a cart with per-item `notes` and submit through the atomic RPC.

### 4.4 POS Cashier (`/pos`)
* Provide active menu browsing, search/category filtering, walk-in & dine-in flows, and payment method selection (`QRIS`, `CASH`, `CARD`, `EWALLET`).
* Call the PostgreSQL `create_order_atomic` RPC so order creation, menu validation, and stock deduction run in a single transaction.

### 4.5 Inventory, BOM & Reporting (`/admin/*`)
* CRUD operations for `ingredients`, `menu_items`, and `menu_recipes` (units: `gram`, `ml`, `pcs`; low-stock threshold: `min_stock`).
* Daily/periodic cashflow reporting and export endpoints (`.xlsx` via `xlsx`).

---

## 5. Non-Functional Requirements & Data Integrity
* **Concurrency & Atomicity:** Deduct ingredients using `SELECT ... FOR UPDATE` inside `create_order_atomic`; roll back the entire transaction if stock is insufficient.
* **Security:** Enable Row Level Security (RLS) on all tables; keep `.env.local` out of Git.
* **Basic Observability:** Surface clear error messages in the UI when RPCs fail (e.g., out-of-stock ingredients or invalid table codes).

---

## 6. Milestones
1. **Database & RLS Setup:** Apply schema SQL, `create_order_atomic`, RLS policies, and seed one outlet, tables, ingredients, and test accounts per role.
2. **POS Cashier (`/pos`):** Wire menu catalog and `create_order_atomic`, then verify tickets appear live on `/kds`.
3. **QR Ordering (`/order/[tableCode]`):** Build customer self-ordering flow.
4. **Admin & Export (`/admin/menu`, `inventory`, `reports`):** Manage BOM and export reports to Excel.
5. **Hardening & Docs:** Test concurrent orders, commit incrementally to `restodesk-pos`, and expand `README.md` with architecture diagrams and screenshots.