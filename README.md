<h1 align="center">RestoDesk POS</h1>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16.5.3-000000?style=flat&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=flat&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Supabase-Postgres_&_Realtime-3ECF8E?style=flat&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Turbopack-Bundler-5F7E63?style=flat" alt="Turbopack" />
</p>

A full-stack restaurant QR ordering, Point of Sale (POS), and Kitchen Display System (KDS) built with **Next.js (App Router & Turbopack)**, **TypeScript**, **Tailwind CSS**, and **Supabase (PostgreSQL, Realtime, Storage, RPC)**. Designed with a unified moss-sage visual system to support table-specific self-ordering, payment verification, atomic order creation, and real-time kitchen ticket routing.

---

## Key Features

- **Table QR Self-Ordering (`/order/[tableCode]`)**: Responsive customer ordering flow bound to active dining tables (`dining_tables`), supporting category filtering, item notes, `CASH` and `QRIS` payment selection, manual proof-of-payment upload, and payment-aware order confirmation states.
- **Atomic Order Creation (`create_order_atomic` RPC)**: PostgreSQL RPC function and enum-backed status flow (`PENDING_CASHIER` -> `PREPARING` -> `READY` -> `COMPLETED`) to keep order submission and inventory/stock handling consistent.
- **Cashier POS & Verification Queue (`/pos`)**: Incoming Orders panel where cashiers review `CASH` and `QRIS` submissions, inspect uploaded payment proofs, verify payments, create manual orders, and push validated tickets to the kitchen.
- **Kitchen Display System (`/kds`)**: Real-time ticket board subscribed to Supabase Realtime order updates, displaying table identifiers, customer names, payment context, item quantities, and preparation notes only after cashier verification.
- **Admin & Authentication (`/admin`, `/login`)**: Protected operational dashboard and login flow for managing outlet menus, tables, and visual assets.

---

## Tech Stack

- **Framework & Runtime**: Next.js 16.5.3 (App Router, Turbopack), React, TypeScript
- **Styling & UI**: Tailwind CSS, Lucide Icons, `Poppins` typography (`next/font/google`)
- **Backend & Database**: Supabase (PostgreSQL, Realtime, Storage, RPC functions)
- **Local Development Environment**: Windows, Visual Studio Code, Node.js, Git, ngrok

---

## Folder Structure

```text
restodesk-pos/
├── public/
│   └── images/                 # Menu items (.webp) and QRIS outlet assets
├── src/
│   ├── app/
│   │   ├── (dashboard)/
│   │   │   ├── admin/          # Admin management dashboard
│   │   │   ├── kds/            # Real-time Kitchen Display System
│   │   │   └── pos/            # Cashier POS & Incoming Orders verification
│   │   ├── login/              # Staff/admin authentication page
│   │   ├── order/[tableCode]/  # Table-specific QR ordering customer UI
│   │   ├── globals.css         # Global styles and theme tokens
│   │   ├── layout.tsx          # Root layout and font setup
│   │   └── page.tsx            # Entry route
│   ├── lib/                    # Supabase clients and shared helpers
│   ├── types/                  # Shared TypeScript definitions & DB types
│   └── middleware.ts           # Route protection middleware
├── AGENTS.md                   # Project conventions and operational notes
├── next.config.ts              # Next.js configuration
├── package.json                # Project scripts and dependencies
└── README.md                   # Project documentation
```

---

## Local Setup

1. **Clone the repository**:
   ```bash
   git clone [https://github.com/SyukronJR/restodesk-pos.git](https://github.com/SyukronJR/restodesk-pos.git)
   cd restodesk-pos
   ```
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Configure environment variables**: Create a `.env.local` file in the project root (do not commit this file to Git) and add your Supabase credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   ```
4. **Set up database schema & RPC**: In the Supabase SQL Editor, run your schema migrations to create `dining_tables`, `menu_items`, `orders`, `order_items`, the `order_status` enum (including `PENDING_CASHIER`), and the `create_order_atomic` RPC function. Make sure Supabase Realtime is enabled for the `orders` table and a Storage bucket is configured for QRIS payment proofs.
5. **Run the development server or verify production build**:
   ```bash
   npm run dev
   # or for production build verification
   npm run lint
   npm run build
   npm run start
   ```
6. **Open in browser**:
   - Customer QR Ordering: `http://localhost:3000/order/T-01`
   - Cashier POS: `http://localhost:3000/pos`
   - Kitchen Display System (KDS): `http://localhost:3000/kds`
   - Admin Dashboard: `http://localhost:3000/admin`
   - Staff Login: `http://localhost:3000/login`

---

## Author

Developed by **Muhammad Syukron** ([GitHub: SyukronJR](https://github.com/SyukronJR)).
