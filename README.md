# MedStore Backend API & Worker

Modular Monolith backend for the MedStore Online Medicine E-commerce Platform built with Node.js, Express, TypeScript, PostgreSQL (Prisma), Redis (ioredis), and BullMQ.

## Features
- **Strict Clean Architecture:** Controller - Service - Repository - Infrastructure separation.
- **PostgreSQL with Prisma:** Complete schema for catalog, orders, coupons, reviews, users, addresses, and audit logs.
- **Redis Caching & Session:** Fast cache-aside for catalog queries and temporary carts.
- **BullMQ Workers:** Asynchronous background processing for emails, notifications, and order jobs.
- **Observability:** Correlation IDs, structured logging, latency metrics, and tracing headers.
- **OpenAPI / REST:** Versioned REST endpoints under `/api/v1`.

## Development
```bash
# Install dependencies
npm install

# Run database migration & seed
npm run prisma:generate
npm run prisma:seed

# Start API server
npm run dev

# Start Background Worker
npm run worker
```
