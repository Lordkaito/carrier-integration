/**
 * Public surface of the carrier integration service.
 *
 * Consumers import from this module, they should never need to reach
 * into src/carriers/ or src/services/ directly.
 */

export { RatingService } from "./services/rating.service";

// Domain types
export type {
	Address,
	Package,
	RateRequest,
	NormalizedQuote,
	ServiceLevel
} from "./schemas/domain.schemas";

// Zod schemas
export {
	AddressSchema,
	PackageSchema,
	RateRequestSchema,
	NormalizedQuoteSchema,
	ServiceLevelSchema
} from "./schemas/domain.schemas";

// Error types
export {
	CarrierError,
	AuthError,
	RateLimitError,
	NetworkTimeoutError,
	HttpError,
	ValidationError,
	UnknownCarrierError,
	UnexpectedResponseError
} from "./errors/carrier.errors";

export type { CarrierErrorCode } from "./errors/carrier.errors";
