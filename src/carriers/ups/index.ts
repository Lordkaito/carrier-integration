import type { NormalizedQuote, RateRequest } from "../../schemas/domain.schemas";
import { fetchUpsRates } from "./ups.client";
import { mapUpsRateResponse } from "./ups.mapper";
import type { CarrierAdapter } from "../../services/carrier.interface";

function getEnvOrThrow(key: string): string {
	const value = process.env[key];
	if (!value) {
		throw new Error(`Missing required environment variable: ${key}`);
	}
	return value;
}

/**
 * UPS carrier adapter — implements CarrierAdapter using the UPS Rating API.
 *
 * This object is the single integration point for UPS. Adding a new UPS
 * operation (labels, tracking) means adding a method here, not modifying
 * the service layer.
 */
export const upsAdapter: CarrierAdapter = {
	name: "ups",

	async getRates(request: RateRequest): Promise<NormalizedQuote[]> {
		const baseURL = getEnvOrThrow("UPS_BASE_URL");
		const clientId = getEnvOrThrow("UPS_CLIENT_ID");
		const clientSecret = getEnvOrThrow("UPS_CLIENT_SECRET");

		const raw = await fetchUpsRates(request, baseURL, clientId, clientSecret);
		return mapUpsRateResponse(raw, request);
	}

	// TODO: implement createLabel(request: LabelRequest): Promise<Label>
	// TODO: implement trackShipment(trackingNumber: string): Promise<TrackingInfo>
	// TODO: implement validateAddress(address: Address): Promise<AddressValidationResult>
};
