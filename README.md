# Carrier Integration Service

A TypeScript service for fetching shipping rates from carriers (currently UPS), designed to be extended to support additional carriers (FedEx, USPS, DHL) and operations (label purchase, tracking, address validation) without modifying existing code.

## Running the project

```bash
# Install dependencies
npm install

# Type-check
npx tsc --noEmit

# Run integration tests
npm test

# Build
npm run build
```

## Configuration

Copy `.env.example` to `.env` and fill in your UPS credentials:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|---|---|---|
| `UPS_CLIENT_ID` | Yes | UPS OAuth client ID |
| `UPS_CLIENT_SECRET` | Yes | UPS OAuth client secret |
| `UPS_BASE_URL` | Yes | `https://wwwcie.ups.com` (sandbox) or `https://onlinetools.ups.com` (prod) |
| `HTTP_TIMEOUT_MS` | No | Request timeout in ms, defaults to 10000 |

No live UPS credentials are needed to run tests — all HTTP calls are stubbed with nock.

## Usage example

```typescript
import { RatingService } from "./src";

const quotes = await RatingService.getRates("ups", {
  origin: {
    street: "123 Main St",
    city: "Atlanta",
    state: "GA",
    postalCode: "30301",
    countryCode: "US",
  },
  destination: {
    street: "456 5th Ave",
    city: "New York",
    state: "NY",
    postalCode: "10001",
    countryCode: "US",
  },
  packages: [{ weightLbs: 5, lengthIn: 10, widthIn: 8, heightIn: 6 }],
  // serviceLevel: "GROUND"  // omit to shop all services
});

// Quotes are sorted cheapest first
console.log(quotes);
// [
//   { carrier: "ups", serviceCode: "03", serviceName: "UPS Ground", totalAmount: 24.17, currency: "USD", estimatedDays: 3 },
//   { carrier: "ups", serviceCode: "02", serviceName: "UPS 2nd Day Air", totalAmount: 58.43, ... },
//   ...
// ]
```

---

## Design decisions

### Carrier registry pattern (not abstract classes)

The extensibility requirement is fulfilled by a plain `Record<string, CarrierAdapter>` registry in `rating.service.ts`. Each carrier exports one object matching the `CarrierAdapter` interface. To add FedEx:

```typescript
// src/services/rating.service.ts
import { fedexAdapter } from "../carriers/fedex";

const CARRIER_REGISTRY = {
  ups: upsAdapter,
  fedex: fedexAdapter,   // ← one line, nothing else changes
};
```

I chose this over an abstract base class because it avoids inheritance overhead for what is essentially a strategy pattern. Adapters don't share implementation, only a contract. A plain interface expresses that better than a class hierarchy.

### Two-layer Zod validation

Zod schemas live in two places with distinct purposes:

- `src/schemas/domain.schemas.ts` — validates **inbound requests** from the caller. These are carrier-agnostic and represent our public API contract.
- `src/carriers/ups/ups.types.ts` — validates **UPS API responses** before mapping. This guards against silent `undefined` bugs when UPS changes their response shape. With `noUncheckedIndexedAccess` on in tsconfig, Zod here is especially important.

The two layers are kept in separate files so UPS-internal types never leak into the domain model.

### Token caching with module-level state

The OAuth token is cached in a module-level variable with an `expiresAt` timestamp. On each call, `getAccessToken()` checks if `Date.now() < expiresAt - 60s` and returns the cached token without a network call. This is sufficient for a single-process deployment and is the simplest correct solution.

On a 401 from the rating endpoint (token revoked before stated expiry), `clearTokenCache()` is called so the next request fetches a fresh token transparently.

### Structured error hierarchy

All errors from the service are instances of `CarrierError` subclasses. Each has a `code` string literal (`"AUTH_FAILURE"`, `"RATE_LIMITED"`, etc.) so callers can switch on it without `instanceof` chains:

```typescript
try {
  const quotes = await RatingService.getRates("ups", request);
} catch (err) {
  if (err instanceof CarrierError) {
    switch (err.code) {
      case "RATE_LIMITED":
      case "AUTH_FAILURE":
      case "VALIDATION_ERROR":
    }
  }
}
```

No exceptions are swallowed, every error path produces a structured, actionable error.

### `parseAxiosError` as the single HTTP→domain error translator

`parseAxiosError(err, carrier)` is the only place that understands axios error shapes. It converts `ECONNABORTED`, HTTP status codes, and missing responses into the right `CarrierError` subclass. Carrier adapters call this in their catch blocks — they never inspect axios internals directly.

### UPS "Shop" vs "Rate" request option

When no `serviceLevel` is specified, the request uses `RequestOption: "Shop"` which returns quotes for **all available services** in a single UPS API round-trip. When a specific service level is requested, it uses `RequestOption: "Rate"` for a targeted quote. This is a meaningful UPS API distinction and surfaces rate shopping as a first-class capability rather than requiring callers to make N requests.

### Negotiated rates preference

The mapper prefers `NegotiatedRateCharges.TotalCharge` over `TotalCharges` when present. Negotiated rates reflect account-specific pricing and are what shippers actually pay. Falling back to published rates is intentional — not all accounts have negotiated pricing.

---

## What I would improve given more time

**Token storage**: Replace the module-level cache with Redis (using `ioredis`) so token reuse works across multiple instances. The interface for `getAccessToken` wouldn't change — only its backing store.

**Retry with backoff**: Add `p-retry` with exponential backoff for transient 5xx errors and network timeouts. The retry logic belongs in `ups.client.ts` and should be transparent to callers.

**Multi-package validation**: The UPS API has edge cases for multi-package shipments (total weight limits, dimension rules). The schema currently accepts arrays but only the happy path is tested.

**HTTP layer abstraction**: The `createHttpClient` factory currently returns an axios instance directly. Wrapping it in a thin interface would make swapping the HTTP library (e.g. to `undici` for performance) a one-file change.

**Observability**: Add structured logging (e.g. `pino`) with request/response timing, and emit metrics for token cache hits/misses and carrier error rates. Critical for diagnosing issues in production.

**FedEx adapter skeleton**: Even a stub `fedexAdapter` that throws `"not implemented"` would demonstrate the extensibility pattern more concretely. Left as a TODO comment in the registry to stay within the time budget.

**CI**: A GitHub Actions workflow running `tsc --noEmit` and `jest` on every PR.
