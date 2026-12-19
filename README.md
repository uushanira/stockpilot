# StockPilot

StockPilot is a full-stack inventory and order management system. The backend currently includes the Express/MySQL foundation, user authentication, and category and product catalog management.

## Requirements

- Node.js 20 or later and npm
- MySQL 8 or compatible, running locally or remotely

## Installation

```bash
npm install
cp .env.example .env
```

Edit `.env` with your MySQL host, database name, username, and password. The configured database must already exist; this project does not create databases or users. Keep `.env` private and do not commit it.

Set `JWT_SECRET` to a unique random value of at least 32 bytes before starting the API, for example with `openssl rand -hex 32`.

The API checks its MySQL connection before it starts listening. If the database is unavailable or the connection settings are incorrect, startup exits with an actionable error. The existing health endpoint remains `GET /api/v1/health`.

## Database migrations

Migrations are TypeScript files in `src/migrations/` named with a sortable prefix, for example `001_create_example_table.ts`. Each migration must export `async up(queryInterface, sequelize)` and `async down(queryInterface, sequelize)` functions. Use Sequelize's `queryInterface` methods to change the schema; do not use `sequelize.sync()`.

Run all pending migrations, or revert the most recently applied migration:

```bash
npm run migrate
npm run migrate:undo
```

The runner records applied filenames in the `SequelizeMeta` table inside the configured database. It creates this migration metadata table when needed, but does not create or recreate the database or application tables. Review each migration before running it against production data.

## Development and build

```bash
npm run dev       # Start the API with file watching
npm run typecheck # Check TypeScript types
npm run build     # Compile to dist/
npm test          # Run the API tests
npm start         # Run the compiled server
npm run migrate   # Apply pending database migrations
npm run migrate:undo # Revert the latest applied migration
```

The health endpoint is `GET http://localhost:3000/api/v1/health` and returns a JSON service status. Set `PORT` or `API_PREFIX` in `.env` to change its address.

## Project layout

- `src/config/` — validated environment and Sequelize configuration
- `src/routes/` — HTTP route modules
- `src/middleware/` — not-found and centralized error responses
- `src/app.ts` — Express application setup
- `src/server.ts` — HTTP server entry point
- `src/migrations/` — TypeScript schema migrations and migration runner
- `src/models/` — User, Category, Product, Warehouse, Inventory, StockMovement, Supplier, Customer, and model associations
- `src/services/`, `src/controllers/`, `src/validators/` — authentication and catalog logic, route handlers, and request schemas

The users table is created by `src/migrations/001_create_users_table.ts`. Add later schema changes as new migrations.

## Local first-Admin bootstrap

There was no existing Admin seed or bootstrap command. For local development, `npm run bootstrap:admin` creates one Admin using the existing User model and bcrypt hashing. It is disabled unless `NODE_ENV=development`, requires the Phase 2 users table to exist, and does not run migrations.

Provide these environment variables for the command:

| Variable | Requirement |
|---|---|
| `BOOTSTRAP_ADMIN_NAME` | Non-empty display name, up to 100 characters |
| `BOOTSTRAP_ADMIN_EMAIL` | Valid email; normalized to lowercase |
| `BOOTSTRAP_ADMIN_PASSWORD` | 12–72 UTF-8 bytes |

On macOS zsh, set the non-secret fields and read the password without echoing it into the terminal:

```zsh
export BOOTSTRAP_ADMIN_NAME='Local Administrator'
export BOOTSTRAP_ADMIN_EMAIL='admin@localhost.test'
read -rs 'BOOTSTRAP_ADMIN_PASSWORD?Admin password: '
printf '\n'
export BOOTSTRAP_ADMIN_PASSWORD
npm run bootstrap:admin
unset BOOTSTRAP_ADMIN_NAME BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD
```

The command serializes bootstrap attempts with a MySQL advisory lock and checks for an existing Admin before inserting. If an Admin already exists, or the email is already attached to a user, it exits without changing any user. It never updates roles and public registration continues to assign Staff only. Do not set `BOOTSTRAP_ADMIN_PASSWORD` as a command-line argument or commit these values to `.env`.

## Phase 2 authentication API

The API uses the `JWT_SECRET` and `JWT_EXPIRES_IN` values from `.env`. `JWT_SECRET` must contain at least 32 bytes; provide a private, randomly generated value in each environment. Never commit `.env` or return tokens from logs.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Creates a Staff account. Accepts `{ "name", "email", "password" }`; emails are trimmed and lowercased. |
| `POST` | `/api/v1/auth/login` | Public | Accepts `{ "email", "password" }`; returns a user and bearer access token. |
| `GET` | `/api/v1/users/me` | Authenticated | Returns the current user's profile. |
| `GET` | `/api/v1/users` | Admin or Manager | Returns user profiles without password hashes. |

Registration requires a name, valid email, and password of 8–72 UTF-8 bytes. It rejects extra fields, including `role`, so public requests cannot assign Admin or Manager. Duplicate email addresses return `409`; invalid input returns `400`; invalid credentials and missing/invalid tokens return `401`; insufficient role returns `403`. Supply tokens as `Authorization: Bearer <accessToken>`. Privileged roles must be assigned through a controlled administrative process; public registration always creates Staff.

Run the database migration before starting the API:

```bash
npm run migrate
npm run dev
```

Run the test suite and production build with:

```bash
npm test
npm run typecheck
npm run build
```

Tests use Jest and Supertest and mock persistence, so they do not require database writes. The migration creates the users table and can be reverted with `npm run migrate:undo`.

## Phase 3 categories and products API

All category and product endpoints require a valid bearer token. Category and product reads are available to Admin, Manager, and Staff. Admin and Manager can create and update records. Only Admin can delete records. Staff is read-only.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/categories` | Admin, Manager | Create a category with `name` and optional `description`. |
| `GET` | `/api/v1/categories` | All roles | List categories. |
| `GET` | `/api/v1/categories/:id` | All roles | Get one category. |
| `PATCH` | `/api/v1/categories/:id` | Admin, Manager | Update category name or description. |
| `DELETE` | `/api/v1/categories/:id` | Admin | Delete a category if no products reference it. |
| `POST` | `/api/v1/products` | Admin, Manager | Create a product. |
| `GET` | `/api/v1/products` | All roles | Search and page through products. |
| `GET` | `/api/v1/products/:id` | All roles | Get one product, including its category summary. |
| `PATCH` | `/api/v1/products/:id` | Admin, Manager | Update product fields. |
| `DELETE` | `/api/v1/products/:id` | Admin | Delete a product. |

Product creation accepts `name`, `sku`, `categoryId`, `price`, and `costPrice`. It also accepts `description`, `reorderLevel` (default `0`), and `isActive` (default `true`). SKU values are trimmed and stored uppercase; duplicate SKUs return `409`. The referenced category must exist. Price and cost are decimal strings with up to 10 whole digits and 2 fractional digits, for example `"19.90"`; `price` must be greater than zero, while `costPrice` may be zero. Responses keep both amounts as strings to avoid floating-point rounding.

Product list query parameters:

| Parameter | Meaning | Default / limit |
|---|---|---|
| `search` | Case-insensitive match against name, SKU, or description | Optional, up to 160 characters |
| `categoryId` | Filter by category UUID | Optional |
| `isActive` | Filter with `true` or `false` | Optional |
| `page` | 1-based page number | `1` |
| `pageSize` | Number of results | `20`, maximum `100` |

Example:

```http
GET /api/v1/products?search=bolt&categoryId=20000000-0000-4000-8000-000000000002&isActive=true&page=1&pageSize=20
Authorization: Bearer <accessToken>
```

List responses include `data.pagination` with `page`, `pageSize`, `total`, and `totalPages`. Invalid bodies, query values, or UUIDs return `400`; missing records return `404`; duplicate SKUs and attempts to delete a category still used by products return `409`; missing/invalid authentication returns `401`; and role violations return `403`.

The schema migrations are `002_create_categories_table.ts` followed by `003_create_products_table.ts`. They have not been applied automatically. Once you are ready, apply them to the configured existing database with `npm run migrate`. To undo only the latest migration, use `npm run migrate:undo`.

Run the automated tests and build with `npm test`, `npm run typecheck`, and `npm run build`. Catalog route tests mock Sequelize persistence and cover CRUD behavior, validation, filters, decimal handling, and role permissions.

## Warehouse management API

Warehouses store location and status details. All warehouse endpoints require a bearer access token. Admins can perform all operations, Managers can create, read, and update, and Staff can read only. Warehouse codes are trimmed and stored uppercase; codes must be unique.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/warehouses` | Admin, Manager | Create a warehouse. `name` and `code` are required. `address`, `city`, `state`, `country`, `postalCode`, and `description` are optional nullable strings; `isActive` defaults to `true`. |
| `GET` | `/api/v1/warehouses` | All roles | Search and page through warehouses. |
| `GET` | `/api/v1/warehouses/:id` | All roles | Get one warehouse by UUID. |
| `PATCH` | `/api/v1/warehouses/:id` | Admin, Manager | Update one or more warehouse fields. Empty patches are rejected. |
| `DELETE` | `/api/v1/warehouses/:id` | Admin | Delete a warehouse; returns `204` on success. |

The list endpoint accepts `search` (case-insensitive match against warehouse name or code), `isActive` (`true` or `false`), `page` (default `1`), and `pageSize` (default `20`, maximum `100`). The response includes `data.warehouses` and `data.pagination` (`page`, `pageSize`, `total`, `totalPages`). Invalid bodies, query parameters, and UUIDs return `400`; missing warehouses return `404`; duplicate codes return `409`; missing/invalid authentication returns `401`; and role violations return `403`.

Migration `004_create_warehouses_table.ts` follows the existing migrations. Apply all pending migrations with `npm run migrate`; revert only the latest applied migration with `npm run migrate:undo`. The migration is not run automatically. Warehouse API tests use mocked Sequelize persistence and can be run with `npm test`.

## Phase 3 inventory and stock movement API

### Database schema and migrations

Migration `005_create_inventory_table.ts` creates one inventory balance per product and warehouse. The `(product_id, warehouse_id)` pair is unique; physical quantity and reorder level are unsigned integers, and new balances start at zero. Product and warehouse foreign keys use `RESTRICT` on delete. Phase 6 migration `013_add_reserved_quantity_to_inventory.ts` adds `reserved_quantity` with a default of zero for existing rows and constrains it not to exceed physical quantity. Inventory responses include physical `quantity`, `reservedQuantity`, and computed `availableQuantity` (`quantity - reservedQuantity`).

Migration `006_create_stock_movements_table.ts` creates immutable stock history with movement type, signed quantity delta, previous and new balances, optional reference/transfer IDs and notes, the acting user, and creation time. Inventory and user foreign keys use `RESTRICT` on delete. Supporting indexes cover inventory history, movement type, transfers, and actor lookup.

Apply pending migrations after confirming the configured database is the intended one:

```bash
npm run migrate
```

The command applies all pending migrations (including 005 and 006) and does not reset or recreate existing tables. `npm run migrate:undo` reverts only the most recently applied migration.

### Inventory endpoints

All endpoints require a bearer token. Admins may perform all operations; Managers may create inventory, record stock movements, update reorder levels, and read; Staff may read only.

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/api/v1/inventory` | List with pagination, `productId`, `warehouseId`, product `search` (name/SKU), and `lowStock=true/false` filters. |
| `GET` | `/api/v1/inventory/low-stock` | List balances where quantity is less than or equal to reorder level. Accepts pagination and product/warehouse/search filters. |
| `GET` | `/api/v1/inventory/:id` | Get one inventory record. |
| `POST` | `/api/v1/inventory` | Create a zero-quantity balance for an active product and warehouse. Accepts `{ "productId": "…", "warehouseId": "…", "reorderLevel": 5 }`; reorderLevel defaults to 0. |
| `PATCH` | `/api/v1/inventory/:id/reorder-level` | Update the threshold with `{ "reorderLevel": 8 }`. |

List results include `data.inventory` and `data.pagination` (`page`, `pageSize`, `total`, `totalPages`). Page defaults to 1; pageSize defaults to 20 and is capped at 100. Duplicate product/warehouse balances return `409`. Quantity is never accepted when creating a balance; initial stock must be entered through stock IN.

### Stock movement endpoints

All movement writes require Admin or Manager access. Reads are available to all authenticated roles. Movement history has no update or delete endpoint.

| Method | Path | Behavior |
|---|---|---|
| `POST` | `/api/v1/inventory/stock-in` | Add positive quantity. Body: `{ "inventoryId": "…", "quantity": 12, "referenceNumber": "RCV-100", "notes": "Delivery received" }`. |
| `POST` | `/api/v1/inventory/stock-out` | Remove positive available quantity. Cannot consume sales reservations; insufficient available stock returns `409`. |
| `POST` | `/api/v1/inventory/adjustment` | Set a target physical balance. Cannot reduce below `reservedQuantity`. Body: `{ "inventoryId": "…", "newQuantity": 9, "reason": "Physical count correction" }`. |
| `POST` | `/api/v1/inventory/transfer` | Move available stock between active warehouses. Reserved units cannot be transferred. Body: `{ "productId": "…", "sourceWarehouseId": "…", "destinationWarehouseId": "…", "quantity": 4, "referenceNumber": "TR-21", "notes": "Restock branch" }`. |
| `GET` | `/api/v1/stock-movements` | List immutable history with pagination and optional `inventoryId`, `productId`, `warehouseId`, `movementType`, and `performedBy` filters. |
| `GET` | `/api/v1/stock-movements/:id` | Get one movement. |

Stock movements record the authenticated user's ID. Each transfer creates a `TRANSFER_OUT` and `TRANSFER_IN` movement sharing one `transferId`; if the destination balance does not yet exist, it is created at zero as part of the transfer. Both warehouses must differ and be active. Products and warehouses must be active for all stock changes. Stock quantities must be non-negative integers; stock IN, OUT, and transfer quantities must be positive. Direct physical quantity and reservation changes are rejected by model hooks outside the inventory service. Validation errors return `400`, missing records `404`, inactive resources/insufficient stock/duplicate balances `409`, unauthenticated requests `401`, and role failures `403`.

Every stock-changing operation uses a Sequelize transaction. Inventory rows are locked for updates before their balance is read; transfer rows are locked in stable ID order. Balance updates and movement inserts share the transaction, so an error rolls both back. Database foreign keys prevent deleting referenced products, warehouses, inventory, or users.

### Testing

Run unit/API tests and the standard checks with:

```bash
npm test
npm run typecheck
npm run build
```

The MySQL integration suite verifies transaction rollback and concurrent row locking. It is skipped unless explicitly configured for a dedicated database whose name ends in `_test` or `_integration`. Create that database separately, set `NODE_ENV=test`, `DB_NAME` and `STOCKPILOT_MYSQL_TEST_DB` to the same dedicated database name, and set `STOCKPILOT_MYSQL_INTEGRATION=1`. Apply migrations to that database before running:

```bash
npm run migrate
npm run test:integration
```

The integration suite checks that the database name matches the dedicated test database setting before it connects and only inserts/deletes its own uniquely identified fixture records. Never point these variables at a development or production database.

## Phase 4 supplier and customer management

### Database schema

Migration `007_create_suppliers_table.ts` creates supplier records with UUID primary keys, unique codes, required names, nullable contact/address/tax fields, non-negative unsigned `payment_terms_days` defaulting to 0, notes, active status defaulting to true, and timestamps. `008_create_customers_table.ts` creates the same contact fields plus `credit_limit DECIMAL(15,2) NOT NULL DEFAULT 0.00`, constrained to non-negative values. Both tables have unique code constraints and indexes for active/country filtering, name, and email. Tax registration numbers and email addresses are not unique.

Apply all pending migrations with `npm run migrate` after confirming the configured database. For a database already migrated through 006, this applies 007 and 008. The command does not reset or recreate existing tables; `npm run migrate:undo` reverts only the latest migration.

### API endpoints and access

Every endpoint requires a bearer token. Staff have read-only access. Managers can create records and update business details. Only Admins can deactivate or reactivate records. Managers cannot change `isActive` through PATCH; requests containing that field are rejected. DELETE is Admin-only and logically deactivates the record rather than deleting its row.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/suppliers` | Admin, Manager | Create supplier; code and name required. |
| `GET` | `/api/v1/suppliers` | All roles | Search/filter and paginate suppliers. |
| `GET` | `/api/v1/suppliers/:id` | All roles | Get supplier by UUID. |
| `PATCH` | `/api/v1/suppliers/:id` | Admin, Manager | Update business fields; Admin may also set `isActive`. |
| `DELETE` | `/api/v1/suppliers/:id` | Admin | Set `isActive` to false. |
| `POST` | `/api/v1/customers` | Admin, Manager | Create customer; code and name required. |
| `GET` | `/api/v1/customers` | All roles | Search/filter and paginate customers. |
| `GET` | `/api/v1/customers/:id` | All roles | Get customer by UUID. |
| `PATCH` | `/api/v1/customers/:id` | Admin, Manager | Update business fields; Admin may also set `isActive`. |
| `DELETE` | `/api/v1/customers/:id` | Admin | Set `isActive` to false. |

Example supplier body:

```json
{
  "code": "SUP-001",
  "name": "Acme Supplies",
  "companyName": "Acme Trading LLC",
  "contactPerson": "Sam Lee",
  "email": "purchasing@acme.example",
  "phone": "+968 2400 0000",
  "country": "Oman",
  "paymentTermsDays": 30
}
```

Example customer body:

```json
{
  "code": "CUS-001",
  "name": "Northwind Retail",
  "companyName": "Northwind LLC",
  "email": "accounts@northwind.example",
  "country": "Oman",
  "paymentTermsDays": 15,
  "creditLimit": "12500.00"
}
```

Customer `creditLimit` is accepted and returned as a decimal string to avoid floating-point precision loss. It supports up to 13 whole digits and 2 decimal places; omission defaults to `"0.00"`. Supplier and customer codes are trimmed and uppercased. String fields are trimmed, and provided email addresses are validated, trimmed, and lowercased. Optional contact and address fields may be omitted or set to `null`. Code conflicts return `409`; invalid input or UUIDs return `400`; missing records return `404`; authentication failures return `401`; role violations return `403`.

Both list endpoints accept `search` (case-insensitive name, code, company name, or email match), `isActive=true|false`, `country`, `page` (default 1), and `pageSize` (default 20, maximum 100). Results sort by name ascending, then UUID ascending, and return `data.suppliers` or `data.customers` with `data.pagination` (`page`, `pageSize`, `total`, `totalPages`). Inactive records remain retrievable and can be listed with `isActive=false`; codes remain reserved after logical deactivation.

Automated supplier and customer API tests run with `npm test`; run `npm run typecheck` and `npm run build` for the standard static checks.

## Purchase orders and goods receipts

Migrations `009_create_purchase_orders_table.ts` through `012_create_goods_receipt_items_table.ts` add `purchase_orders`, `purchase_order_items`, `goods_receipts`, and `goods_receipt_items`. Purchase orders reference suppliers, warehouses, creators and approvers. Order items reference products and are unique per order/product. Goods receipts reference their order and receiver; receipt items reference the purchase order item received. Foreign keys use restrictive deletion so purchasing and receipt history cannot be removed by deleting a referenced supplier, product, warehouse, user, order, or item. Monetary columns use `DECIMAL(15,2)` and API amounts are returned as decimal strings.

Apply migrations explicitly after confirming that the configured database is the intended database:

```sh
npm run migrate
```

The application never applies migrations automatically. For an already-configured database, the migration runner applies only pending migration files.

All purchase order and goods receipt endpoints require a bearer token. Admin and Manager can create, edit draft orders, approve, cancel eligible orders, and receive goods. Staff can read orders and receipt history only. Order list results include pagination metadata and support `search`, `supplierId`, `warehouseId`, `status`, `dateFrom`, `dateTo`, `page`, and `pageSize`. Goods receipt lists support `search`, `purchaseOrderId`, `supplierId`, `warehouseId`, `dateFrom`, `dateTo`, and pagination.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/purchase-orders` | Admin, Manager | Create a draft purchase order. |
| `GET` | `/api/v1/purchase-orders` | All roles | Search, filter and paginate orders. |
| `GET` | `/api/v1/purchase-orders/:id` | All roles | Get order, items and related supplier/warehouse. |
| `PATCH` | `/api/v1/purchase-orders/:id` | Admin, Manager | Edit a draft order only. |
| `POST` | `/api/v1/purchase-orders/:id/approve` | Admin, Manager | Approve a draft order. |
| `POST` | `/api/v1/purchase-orders/:id/cancel` | Admin, Manager | Cancel a draft/approved order with no receipts. |
| `POST` | `/api/v1/purchase-orders/:id/receive` | Admin, Manager | Post a full or partial GRN and stock-in movements. |
| `GET` | `/api/v1/purchase-orders/:id/receipts` | All roles | List receipts for an order. |
| `GET` | `/api/v1/goods-receipts` | All roles | Search, filter and paginate receipt history. |
| `GET` | `/api/v1/goods-receipts/:id` | All roles | Get immutable receipt details. |

Create an order with at least one unique product item. Quantities must be positive integers and prices non-negative decimal strings. The server calculates line totals, subtotal and total amount with integer-cent arithmetic; client-supplied totals are not accepted. Suppliers, warehouses and products must exist and be active. Creating or approving an order does not change inventory.

```json
{
  "supplierId": "11111111-1111-4111-8111-111111111111",
  "warehouseId": "22222222-2222-4222-8222-222222222222",
  "expectedDeliveryDate": "2026-07-20",
  "notes": "Deliver during receiving hours",
  "items": [
    { "productId": "33333333-3333-4333-8333-333333333333", "orderedQuantity": 12, "unitPrice": "4.25" }
  ]
}
```

Only `DRAFT` orders can be edited or approved. An order can be cancelled only while `DRAFT` or `APPROVED` and before any receipt is posted. Receiving is allowed only for `APPROVED` or `PARTIALLY_RECEIVED` orders. A receipt may cover part or all of the remaining quantity, and multiple receipts are supported. Over-receiving, repeated PO item IDs in one receipt, and item IDs from another order are rejected. The order becomes `PARTIALLY_RECEIVED` while quantities remain and `RECEIVED` when every line is complete. `CANCELLED` and `RECEIVED` orders cannot be received.

Post a receipt to the purchase order's `/receive` endpoint with an `Idempotency-Key` header (8–128 characters). Retrying the same key and same payload returns the original receipt; reusing the key for a different payload returns `409`. Receipt rows and their stock movement history have no public update or delete API. A successful receipt, its receipt items, inventory quantity changes, `STOCK_IN` movement history (referenced by GRN number and recorded against the authenticated user), received quantities, and PO status are committed in one MySQL transaction. The service locks the order and its items before validating remaining balances, then serializes stock updates through the inventory row locks. Any failure rolls back the receipt and all stock/order changes.

For local automated checks:

```sh
npm run typecheck
npm run build
npm test
```

The MySQL purchase order transaction/concurrency tests are in `tests/integration/purchase-orders.mysql.integration.test.ts`. They are skipped by default. To enable them, set `NODE_ENV=test`, set `DB_NAME` and `STOCKPILOT_MYSQL_TEST_DB` to the same dedicated database name ending in `_test` or `_integration`, and set `STOCKPILOT_MYSQL_INTEGRATION=1`. Ensure that database already has migrations applied; these tests never run migrations, truncate tables, or connect unless all safeguards match. Run them with `npm run test:integration`.

## Sales orders, reservations, and fulfilment

Migrations `013_add_reserved_quantity_to_inventory.ts` through `017_create_sales_shipment_items_table.ts` add an inventory reservation balance and the `sales_orders`, `sales_order_items`, `sales_shipments`, and `sales_shipment_items` tables. Foreign keys restrict deletion of referenced customers, products, warehouses, users, orders, and line items. Order/shipment numbers and shipment idempotency keys are unique; an order cannot repeat a product, and a shipment cannot repeat an order item.

Apply pending migrations explicitly after verifying the selected database:

```sh
npm run migrate
```

Inventory exposes three related quantities: `quantity` is physical stock, `reservedQuantity` is stock allocated to confirmed orders, and `availableQuantity` is `quantity - reservedQuantity`. Existing records receive a reservation value of zero. Confirming an order increases reservations without changing physical stock. Stock-in, including purchase order receiving, increases physical stock while retaining reservations. Manual stock-out, transfer and adjustment cannot reduce physical stock below the reserved balance. Shipment fulfilment decreases both physical and reserved quantities.

Every endpoint requires a bearer token. Admin and Manager can create, edit, confirm, cancel and fulfil sales orders. Staff have read-only access to orders and shipment history.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/sales-orders` | Admin, Manager | Create a draft order. |
| `GET` | `/api/v1/sales-orders` | All roles | Search, filter and paginate orders. |
| `GET` | `/api/v1/sales-orders/:id` | All roles | Get order details and line items. |
| `PATCH` | `/api/v1/sales-orders/:id` | Admin, Manager | Edit a draft order only. |
| `POST` | `/api/v1/sales-orders/:id/confirm` | Admin, Manager | Atomically reserve all required stock. |
| `POST` | `/api/v1/sales-orders/:id/cancel` | Admin, Manager | Cancel Draft or undispatched Confirmed orders; release reservations. |
| `POST` | `/api/v1/sales-orders/:id/fulfill` | Admin, Manager | Post a full or partial shipment. |
| `GET` | `/api/v1/sales-orders/:id/shipments` | All roles | List shipments for an order. |
| `GET` | `/api/v1/sales-shipments` | All roles | Search, filter and paginate shipment history. |
| `GET` | `/api/v1/sales-shipments/:id` | All roles | Get immutable shipment details. |

Order lists accept `search`, `customerId`, `warehouseId`, `status`, `dateFrom`, `dateTo`, `page` and `pageSize`. Shipment lists accept `search`, `salesOrderId`, `customerId`, `warehouseId`, date range and pagination filters.

Create orders with at least one item, positive integer quantities, and non-negative decimal string prices. The server calculates line totals and order totals using precise integer-cent arithmetic. Customer, warehouse, and products must exist and be active. Draft creation does not reserve inventory.

```json
{
  "customerId": "11111111-1111-4111-8111-111111111111",
  "warehouseId": "22222222-2222-4222-8222-222222222222",
  "expectedDeliveryDate": "2026-08-15",
  "notes": "Deliver to receiving dock",
  "items": [
    { "productId": "33333333-3333-4333-8333-333333333333", "orderedQuantity": 8, "unitPrice": "12.50" }
  ]
}
```

The status flow is `DRAFT → CONFIRMED → PARTIALLY_FULFILLED → FULFILLED`. Draft orders can be cancelled directly. Confirmed orders can be cancelled only before dispatch, which releases reservations. Partially fulfilled orders cannot be cancelled in this phase. Only Draft orders can be edited or confirmed; only Confirmed or Partially Fulfilled orders can be fulfilled. A shipment can include partial quantities and multiple shipments can complete one order. Shipments cannot exceed outstanding reserved quantities.

Post each fulfilment to `/api/v1/sales-orders/:id/fulfill` with an `Idempotency-Key` header (8–128 characters) and one or more unique order item IDs:

```json
{
  "shippedDate": "2026-08-15",
  "notes": "Carrier pickup 10:00",
  "items": [
    { "salesOrderItemId": "44444444-4444-4444-8444-444444444444", "shippedQuantity": 3 }
  ]
}
```

Retrying the same key and payload returns the original shipment; reusing the key for a different payload returns `409`. Shipment, shipment items, inventory physical/reserved quantity updates, `STOCK_OUT` movement rows (referenced by shipment number and authenticated user), fulfilled quantities and order status commit in one transaction. Confirmation, cancellation and fulfilment use row locks in stable product/warehouse/inventory order and retry transient MySQL deadlocks up to two times. The inventory database check and Sequelize hooks prevent reservations from exceeding physical stock and prevent direct quantity/reservation edits.

The sales order MySQL integration tests use the same safeguards as the purchase order suite and never apply migrations, truncate tables, or reset a database. With the dedicated test database configured and migrated through 017, run:

```sh
NODE_ENV=test DB_NAME="$STOCKPILOT_MYSQL_TEST_DB" STOCKPILOT_MYSQL_INTEGRATION=1 npm run test:integration
```

## Phase 7 billing, invoices, and payments

Migrations `018_create_company_settings_table.ts` through `022_create_invoice_payments_table.ts` add singleton company settings, configurable percentage tax rates, invoices, invoice line snapshots, and immutable payment records. Migration 019 adds nullable `products.tax_rate_id`; an unassigned product is zero-rated. Product tax rates can be selected when creating/updating products and inactive rates cannot be newly assigned. Tax rate deletion is logical deactivation so historical references stay intact.

Apply pending migrations explicitly after verifying the selected database:

```sh
npm run migrate
```

Company settings are configured with Admin access. The first PATCH must include `companyName`; settings include supported currency, invoice number prefix, and default payment terms. Customer payment terms take precedence when greater than zero; otherwise the company default sets the due date.

Example company settings request:

```json
{
  "companyName": "StockPilot Trading LLC",
  "address": "Warehouse District",
  "city": "Muscat",
  "country": "Oman",
  "email": "billing@stockpilot.example",
  "taxRegistrationNumber": "OM-TAX-001",
  "currency": "OMR",
  "invoicePrefix": "INV",
  "defaultPaymentTermsDays": 30
}
```

Create a percentage tax rate with `POST /api/v1/tax-rates`, for example `{ "name": "Standard VAT", "rate": "5.0000", "description": "Configured standard rate" }`, then assign its UUID to a product using the existing product create/update endpoints. Rates are configurable and no country rate is hardcoded.

| Method | Path | Access | Behavior |
|---|---|---|---|
| `GET` | `/api/v1/company-settings` | All roles | Read company billing settings. |
| `PATCH` | `/api/v1/company-settings` | Admin | Create/update the singleton settings record. |
| `POST` | `/api/v1/tax-rates` | Admin | Create a percentage rate from 0 through 100. |
| `GET` | `/api/v1/tax-rates` | All roles | Search and paginate rates, optionally filter `isActive`. |
| `GET` | `/api/v1/tax-rates/:id` | All roles | Read one tax rate. |
| `PATCH` | `/api/v1/tax-rates/:id` | Admin | Update a rate or its active state. |
| `DELETE` | `/api/v1/tax-rates/:id` | Admin | Deactivate a rate without deleting history. |
| `POST` | `/api/v1/invoices` | Admin, Manager | Create a Draft invoice for a posted shipment. |
| `GET` | `/api/v1/invoices` | All roles | Search/filter invoices and paginate. |
| `GET` | `/api/v1/invoices/:id` | All roles | Read invoice snapshots, line items, and payments. |
| `PATCH` | `/api/v1/invoices/:id` | Admin, Manager | Edit Draft invoice dates, notes, and line discounts. |
| `POST` | `/api/v1/invoices/:id/issue` | Admin, Manager | Issue a Draft invoice. |
| `POST` | `/api/v1/invoices/:id/cancel` | Admin | Cancel a Draft invoice. |
| `POST` | `/api/v1/invoices/:id/payments` | Admin, Manager | Record an external payment; requires `Idempotency-Key`. |
| `GET` | `/api/v1/invoices/:id/payments` | All roles | Read immutable payment history. |
| `GET` | `/api/v1/invoice-payments` | All roles | Filter and paginate payment history. |
| `GET` | `/api/v1/invoice-payments/:id` | All roles | Read one payment. |

Invoice generation is explicit and is not coupled to shipment fulfilment. One invoice can be generated for each posted shipment, including a partial shipment. Repeated attempts for a shipment return `409`; the database unique constraint and shipment row lock prevent duplicate invoices. Invoice creation does not update inventory.

Example invoice request:

```json
{
  "salesShipmentId": "11111111-1111-4111-8111-111111111111",
  "currency": "OMR",
  "notes": "Shipment received by customer",
  "discounts": [
    {
      "salesShipmentItemId": "22222222-2222-4222-8222-222222222222",
      "discountType": "PERCENTAGE",
      "discountValue": "5"
    }
  ]
}
```

Record a payment using `POST /api/v1/invoices/:id/payments` with an `Idempotency-Key` header, for example `{ "amount": "25.00", "currency": "USD", "paymentMethod": "BANK_TRANSFER", "referenceNumber": "BANK-REF-100" }`. This records an already received external payment; it does not initiate a charge or store payment credentials.

The shipment's sales order supplies line prices and shipped quantities. Product, tax, customer billing address, and company details are copied into invoice snapshots so later master-data changes do not rewrite invoices. Tax is assigned through the product's active tax rate; a product with no tax rate is zero-rated. Clients cannot submit calculated totals or tax amounts.

Supported currencies are USD, EUR, GBP, CAD, AUD, NZD, CHF, CNY, INR, PKR, AED, SAR, QAR, SGD, HKD, MYR, THB, TRY, ZAR, BRL, MXN, IDR, RUB, SEK, NOK, DKK, PLN, CZK, ILS, TWD, PHP, JPY, KRW, CLP, VND, ISK, OMR, KWD, BHD, JOD, TND, and LYD. Currency precision follows each code's minor unit: 0 decimals for JPY/KRW/CLP/VND/ISK, 3 for OMR/KWD/BHD/JOD/TND/LYD, and 2 for the remaining supported currencies. Monetary calculations use integer minor units; half-cent ties round away from zero (half-up) at each line for unit-price currency quantization, percentage discounts, and tax. Line subtotal is quantity times unit price, discount is applied before tax, tax is rounded per line, and invoice totals are sums of the stored line values.

MySQL invoice, invoice item, and payment amounts use `DECIMAL(15,3)` to preserve currencies with three fractional digits. API responses format those values to the invoice or payment currency's supported precision (for example, USD `19.350` is returned as `19.35`, while OMR `19.350` remains unchanged). Database scale padding is accepted only when the extra fractional digits are zero; stored values with meaningful excess precision are treated as invalid. External payment requests remain strict and must use the exact supported currency precision.

The invoice lifecycle is `DRAFT → ISSUED → PARTIALLY_PAID → PAID`. Only Draft invoices can be edited, issued, or cancelled; cancellation is Admin-only and does not apply to issued invoices. Overdue is derived when an Issued or Partially Paid invoice has a positive balance and its due date is before the current UTC date. Payments cannot be recorded on Draft, Cancelled, or fully paid invoices. Supported external payment methods are `CASH`, `CARD`, `BANK_TRANSFER`, `CHEQUE`, `UPI`, and `OTHER`. Payment amounts must be positive, use the invoice currency, and not exceed the outstanding balance. Each recorded payment is immutable and idempotent; no card numbers, CVV, banking credentials, or gateway data are accepted or stored.

Invoice generation and payment recording use database transactions and row locks. Invoice generation locks the shipment and snapshots its invoice data atomically. Payment recording locks the invoice before checking its balance, inserting the payment, and updating paid/balance amounts and status. If any write fails, the transaction rolls back.

The invoice MySQL integration tests use only the dedicated test database guard. After explicitly applying migrations to that database, run:

```sh
NODE_ENV=test DB_NAME="$STOCKPILOT_MYSQL_TEST_DB" STOCKPILOT_MYSQL_INTEGRATION=1 npm run test:integration
```

PDF generation remains blocked in this checkout because PDFKit is not installed and this environment cannot resolve the npm registry (`ENOTFOUND registry.npmjs.org`). The requested authenticated `GET /api/v1/invoices/:id/pdf` route and renderer have not been enabled. Install PDFKit and its TypeScript types when registry access is available, then implement and verify authenticated A4 multi-page PDF output from invoice snapshots.
# Phase 8: Redis, jobs, notifications, analytics and reporting

Phase 8 adds migrations `023`–`027` for in-app notifications, per-user notification preferences, delivery records, immutable audit entries, and an outbox. Apply migrations explicitly with `npm run migrate -- up` only after backing up and selecting the intended database. This command is intentionally not run by the application startup.

## Redis and workers

Redis is optional for the regular API and test suites. Install the runtime packages (`bullmq`, `ioredis`, and `nodemailer`) before enabling queues. Start the locally installed Redis 8 server from the project directory with:

```sh
mkdir -p redis-data
redis-server --bind 127.0.0.1 --port 6379 --dir "$PWD/redis-data"
```

`redis-data/` is local-only and ignored by Git. The default host is `127.0.0.1`, port `6379`, database `0`, queue prefix `stockpilot-dev`; `QUEUE_ENABLED=false` and `EMAIL_ENABLED=false` are safe defaults. `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB`, and `QUEUE_PREFIX` configure Redis; `QUEUE_ENABLED` toggles queues. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `SMTP_SECURE` configure SMTP. `EMAIL_ENABLED` stays false until explicitly configured. `NOTIFICATION_TIMEZONE` sets the scheduled reminder timezone, `OVERDUE_REMINDER_INTERVAL_DAYS` sets repeat intervals, and `WORKER_CONCURRENCY` sets per-queue worker concurrency. Never commit credentials.

Run the API with `npm run dev` or `npm start`. Run the worker in a separate process with `npm run worker:dev` or `npm run worker`; set `QUEUE_ENABLED=true` in both processes. BullMQ defaults use five attempts, exponential backoff, and bounded completed/failed job retention. The worker claims outbox entries under MySQL row locks, commits claims before enqueueing, and uses the outbox UUID as the BullMQ job ID. Stale processing claims are recovered after five minutes. A Redis outage leaves committed events recoverable in MySQL. This provides at-least-once dispatch. Exactly-once external email delivery cannot be guaranteed: SMTP may accept a message while the client times out before recording success.

## Phase 8 endpoints

Authenticated notifications are available at `GET /api/v1/notifications`, `/unread-count`, `/preferences`, `PATCH /preferences`, `PATCH /:id/read`, and `PATCH /read-all`. Notification queries accept page/pageSize, type, read, startDate and endDate filters. Each user can only read and change their own notifications and preferences. Active Admin and Manager users receive low-stock and internal overdue-invoice notices unless their per-type preferences disable the channel. Low-stock alerts are raised at physical quantity less than or equal to reorder level, include reserved and available stock, and re-arm after stock recovery. Overdue reminders apply only to issued or partially paid invoices with a positive balance; no customer email is sent.

Dashboard endpoints are `/api/v1/dashboard/summary`, `/sales-trend`, `/purchase-trend`, `/inventory-summary`, `/top-products`, and `/payment-summary`. Financial values are grouped by currency. Staff summary omits financial totals; staff are denied sales/purchase trends and payment summary.

Reports are `/api/v1/reports/{inventory,stock-movements,purchases,sales,invoices,payments,low-stock,overdue-invoices}`. JSON and CSV share `startDate`, `endDate`, `productId`, `categoryId`, `warehouseId`, `supplierId`, `customerId`, applicable status fields, `paymentMethod`, `currency`, and `search` filters. Date ranges are validated. Use `?page=1&pageSize=20` for JSON or `?format=csv&pageSize=100` for a bounded, downloadable page (CSV is limited by `CSV_EXPORT_MAX_ROWS`, default 1,000 rows per request; JSON pages are limited to 100 rows), for example:

```sh
curl -H "Authorization: Bearer $TOKEN" \
  'http://localhost:3000/api/v1/reports/inventory?format=csv'
```

CSV cells are quoted and formula-leading values are prefixed to prevent spreadsheet formula execution. Admins can read audit logs at `/api/v1/audit-logs` and `/api/v1/audit-logs/:id`; no update or delete endpoints exist. Managers cannot access audit logs. Staff are limited to inventory and stock movement reports; managers and admins can access financial reports.

| Role | Dashboard and reports | CSV | Notifications | Audit logs |
| --- | --- | --- | --- | --- |
| Admin | All operational and financial data | All authorized reports | Own records and preferences | Read all |
| Manager | Operational and financial data | All authorized reports | Own records and preferences | No access |
| Staff | Inventory and stock movement data | Inventory and movement reports | Own records and preferences | No access |

## Verification and troubleshooting

Regular tests use mocked service dependencies and should not require Redis. MySQL integration tests must use the dedicated database after migrations have been explicitly applied to it:

```sh
NODE_ENV=test DB_NAME=stockpilot_test STOCKPILOT_MYSQL_TEST_DB=stockpilot_test STOCKPILOT_MYSQL_INTEGRATION=1 npm run test:integration -- --runInBand
```

Redis integration requires a unique prefix for every run and Redis database `15`; it never flushes the instance:

```sh
NODE_ENV=test REDIS_DB=15 STOCKPILOT_REDIS_INTEGRATION=1 STOCKPILOT_REDIS_TEST_PREFIX="stockpilot-test-$(uuidgen)" npm test -- --runInBand tests/integration/redis.worker.integration.test.ts
```

If Redis connection errors appear, confirm the manual Redis server is listening on `127.0.0.1:6379`, check `REDIS_DB` and credentials, and verify `QUEUE_ENABLED` only when a worker should be active. Email remains captured by a development JSON transport unless explicitly enabled with SMTP configuration. The current deferred full-audit findings are 19 moderate development-only Jest/glob dependency advisories; production-only `npm audit --omit=dev` was verified clean. The `cross-spawn` 7.1.2 override and Sequelize-scoped UUID 11.1.1 override are intentional compatibility/security overrides; do not remove without reevaluating the dependency tree.

## Phase 9.1 frontend foundation

The separate React application is in `frontend/`. It provides sign-in using the existing `POST /api/v1/auth/login` and `GET /api/v1/users/me` endpoints, in-memory bearer-token handling, protected routes, role-aware navigation, and a responsive application shell. Business module screens and live analytics remain later-phase work; placeholder routes do not display sample business records or submit mutations.

Start the frontend and backend in separate terminals:

```sh
# Terminal 1, from the repository root:
npm run dev

# Terminal 2:
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Vite listens on port `5173` and proxies `/api` to the backend on port `3000`. `VITE_API_BASE_URL` defaults to `/api/v1` and can be changed for a separately hosted API. Frontend setup, authentication limitations, permissions, architecture, and checks are documented in [frontend/README.md](frontend/README.md).
