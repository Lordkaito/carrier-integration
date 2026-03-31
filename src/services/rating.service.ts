import { ZodError } from "zod";
import { RateRequestSchema, type NormalizedQuote } from "../schemas/domain.schemas";
import { UnknownCarrierError, ValidationError } from "../errors/carrier.errors";
import { upsAdapter } from "../carriers/ups";
import type { CarrierAdapter } from "./carrier.interface";

/**
 * Carrier registry, the single place where adapters are registered.
 *
 * To add FedEx support:
 *   1. Create src/carriers/fedex/ with a fedexAdapter implementing CarrierAdapter
 *   2. Import it here and add: fedex: fedexAdapter
 *   No other code changes required.
 */
const CARRIER_REGISTRY: Record<string, CarrierAdapter> = {
	ups: upsAdapter
	// fedex: fedexAdapter,
	// usps: uspsAdapter,
	// dhl: dhlAdapter,
};

/**
 * RatingService — the public entry point for rate shopping.
 *
 * Responsibilities:
 *   1. Validate the inbound request against our domain schema
 *   2. Resolve the carrier adapter from the registry
 *   3. Delegate to the adapter and return normalized quotes
 *
 * The service layer knows nothing about UPS-specific request formats.
 * It only speaks in domain types (RateRequest, NormalizedQuote).
 */
export const RatingService = {
	/**
	 * Fetch rate quotes for a shipment from a specific carrier.
	 *
	 * @param carrier - Carrier identifier ("ups", "fedex", etc.)
	 * @param rawRequest - Unvalidated input from the caller
	 * @returns Array of normalized rate quotes sorted by price ascending
	 * @throws ValidationError if the request fails schema validation
	 * @throws UnknownCarrierError if the carrier is not registered
	 * @throws CarrierError subclass on carrier-side failures
	 */
	async getRates(carrier: string, rawRequest: unknown): Promise<NormalizedQuote[]> {
		const request = parseRequest(rawRequest);

		const adapter = CARRIER_REGISTRY[carrier];
		if (adapter === undefined) {
			throw new UnknownCarrierError(carrier);
		}

		if (adapter.getRates === undefined) {
			throw new UnknownCarrierError(`${carrier} (getRates not implemented)`);
		}

		const quotes = await adapter.getRates(request);

		return quotes.slice().sort((a, b) => a.totalAmount - b.totalAmount);
	},

	getRegisteredCarriers(): string[] {
		return Object.keys(CARRIER_REGISTRY);
	}
};

function parseRequest(rawRequest: unknown) {
	try {
		return RateRequestSchema.parse(rawRequest);
	} catch (err) {
		if (err instanceof ZodError) {
			const issues = err.errors.map((e) => `${e.path.join(".")}: ${e.message}`);
			throw new ValidationError(issues);
		}
		throw err;
	}
}
