# StockPilot frontend

Phase 9.1 provides the React application foundation, sign-in flow, protected routing, role-aware navigation, and responsive application shell. Business screens and live dashboard analytics are intentionally deferred to later phases.

## Stack

- React and TypeScript, built with Vite
- Tailwind CSS 4 for styling
- React Router for navigation
- Axios for API calls
- TanStack Query for request/cache state
- React Hook Form and Zod for form validation
- Recharts is installed for a later analytics phase
- Lucide React icons
- Vitest, jsdom, and React Testing Library
- ESLint with TypeScript and React Hooks rules

## Install and run

From this directory:

```sh
npm install
cp .env.example .env.local
npm run dev
```

The Vite development server runs at `http://localhost:5173`. It proxies `/api` to `http://localhost:3000`, so start the backend separately from the repository root:

```sh
npm run dev
```

Frontend checks:

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

## Environment

`VITE_API_BASE_URL` sets the API base URL. It defaults to `/api/v1`; Vite forwards `/api` requests to the local backend during development. For a separately hosted API, set this to its public API base URL before building. Vite exposes `VITE_*` values to browsers, so this file must contain public configuration only. Never place database credentials, JWT signing secrets, Redis passwords, SMTP credentials, or other server secrets here.

## Authentication and session behavior

Sign-in calls `POST /api/v1/auth/login`, which returns `{ data: { user, accessToken } }`. The application then calls `GET /api/v1/users/me` to confirm the current profile. Axios attaches the access token as a Bearer token to subsequent API requests. A non-login `401` clears the token and user-specific TanStack Query cache; `403` keeps the session and shows the denied page or normalized API error. API requests are never automatically retried after authentication, validation, or authorization failures. Mutations are not retried.

The access token exists only in JavaScript memory. The backend currently has no refresh-token cookie endpoint, so reloading the page or closing the tab ends the frontend session and requires signing in again. This avoids storing credentials in local storage and does not add an unsupported refresh API.

## Permissions

Navigation reflects the existing backend routes. Admin, Manager, and Staff can read the operational modules exposed by the API. Staff can use operational reports and dashboard views; the backend denies Staff financial reports and financial dashboard endpoints. Admin and Manager can access those financial views. Only Admin can access audit logs. The API allows Admin and Manager to read the user directory. Company settings and tax-rate reads are available to all authenticated roles, while their mutations are Admin-only. Frontend route guards improve the user experience; backend authentication and authorization remain authoritative.

## Architecture

```text
src/
  api/                 Axios client, endpoint functions, error normalization
  assets/              Static assets
  components/
    common/            Buttons, cards, badges, states, dialog
    forms/             Shared accessible form fields
    layout/            Sidebar, header, breadcrumbs, page header, shell
  features/            Auth, dashboard foundation, module placeholders
  hooks/               Shared React hooks
  providers/           Authentication, query cache, toast providers
  routes/              Route tree, navigation configuration, access guards
  test/                Vitest setup
  types/               API and domain types
  utils/               Role permission helpers
```

## Implemented and deferred

Implemented: login and profile retrieval, in-memory authentication, logout, session expiry handling, protected routes, role-aware navigation and access denial, responsive sidebar/header layout, shared design components, and an honest dashboard placeholder. Module links show placeholders and do not make business changes or invent records. Phase 9.2 will add live dashboard analytics; subsequent frontend phases can implement catalog, inventory, purchasing, sales, billing, notifications, and reports against the existing API.

Frontend tests mock Axios calls and do not require the backend, MySQL, or Redis.
