import type { NormalizedQuote, RateRequest } from "../schemas/domain.schemas";

/**
 * The contract every carrier adapter must fulfill.
 *
 * Operations are optional on the interface (using `?`) so that adapters can
 * be registered as soon as the first operation is implemented, without being
 * blocked on implementing the full surface. The service layer checks at runtime
 * whether the requested operation is supported.
 *
 * To add a new carrier: create a new directory under src/carriers/<carrier>/,
 * export an object matching this interface, and register it in rating.service.ts.
 * No existing code needs to change.
 *
 * To add a new operation to UPS (e.g. label purchase): add the method signature
 * here and implement it in src/carriers/ups/index.ts.
 */
export interface CarrierAdapter {
	readonly name: string;
	getRates?: (request: RateRequest) => Promise<NormalizedQuote[]>;
	// Future operations follow the same pattern:
	// createLabel?: (request: LabelRequest) => Promise<Label>;
	// trackShipment?: (trackingNumber: string) => Promise<TrackingInfo>;
	// validateAddress?: (address: Address) => Promise<AddressValidationResult>;
}
