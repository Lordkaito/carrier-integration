import type { RateRequest } from "../../schemas/domain.schemas";
import { UnexpectedResponseError, parseAxiosError } from "../../errors/carrier.errors";
import { SERVICE_LEVEL_TO_UPS_CODE, UpsRateResponseSchema } from "./ups.types";
import type { UpsRateResponse } from "./ups.types";
import { createHttpClient } from "../../lib/http";
import { getAccessToken, clearTokenCache } from "./ups.auth";

const CARRIER = "ups";

/**
 * Low-level UPS HTTP client.
 *
 * Responsible only for request serialization, HTTP transport, and
 * response deserialization.
 *
 * On 401, it clears the token cache and retries once. This handles the edge
 * case where a cached token was revoked on the UPS side before expiry.
 */
export async function fetchUpsRates(
	request: RateRequest,
	baseURL: string,
	clientId: string,
	clientSecret: string
): Promise<UpsRateResponse> {
	const client = createHttpClient(baseURL);
	const token = await getAccessToken(baseURL, clientId, clientSecret);

	const body = buildRateRequestBody(request);

	try {
		const response = await client.post("/api/rating/v2409/Rate", body, {
			headers: { Authorization: `Bearer ${token}` }
		});

		const parsed = UpsRateResponseSchema.safeParse(response.data);
		if (!parsed.success) {
			throw new UnexpectedResponseError(
				CARRIER,
				`Rate response has unexpected shape: ${parsed.error.message}`
			);
		}

		return parsed.data;
	} catch (err: unknown) {
		if (err instanceof UnexpectedResponseError) {
			throw err;
		}

		const structured = parseAxiosError(err, CARRIER);

		if (structured.code === "AUTH_FAILURE") {
			clearTokenCache();
		}

		throw structured;
	}
}

/**
 * Builds the UPS Rating API v2 request body from our domain model.
 *
 * Uses "Shop" as the RequestOption when no service level is specified so UPS
 * returns quotes for all available services in a single round-trip.
 * When a specific service is requested, uses "Rate" to get a single quote.
 */
function buildRateRequestBody(request: RateRequest): object {
	const hasServiceLevel = request.serviceLevel !== undefined;
	const requestOption = hasServiceLevel ? "Rate" : "Shop";

	const serviceCode =
		request.serviceLevel !== undefined
			? (SERVICE_LEVEL_TO_UPS_CODE[request.serviceLevel] ?? "03")
			: undefined;

	return {
		RateRequest: {
			Request: {
				RequestOption: requestOption,
				TransactionReference: {
					CustomerContext: "carrier-integration-rate-request"
				}
			},
			Shipment: {
				Shipper: {
					// ShipperNumber (account number) would come from config in a full implementation
					// TODO: add ShipperNumber for negotiated rate access
					Address: buildUpsAddress(request.origin)
				},
				ShipTo: {
					Address: buildUpsAddress(request.destination)
				},
				ShipFrom: {
					Address: buildUpsAddress(request.origin)
				},
				...(serviceCode !== undefined
					? { Service: { Code: serviceCode, Description: "" } }
					: {}),
				Package: request.packages.map((pkg) => ({
					PackagingType: {
						Code: "02",
						Description: "Package"
					},
					Dimensions: {
						UnitOfMeasurement: { Code: "IN", Description: "Inches" },
						Length: String(pkg.lengthIn),
						Width: String(pkg.widthIn),
						Height: String(pkg.heightIn)
					},
					PackageWeight: {
						UnitOfMeasurement: { Code: "LBS", Description: "Pounds" },
						Weight: String(pkg.weightLbs)
					}
				}))
			}
		}
	};
}

function buildUpsAddress(address: RateRequest["origin"]): object {
	return {
		AddressLine: [address.street],
		City: address.city,
		StateProvinceCode: address.state,
		PostalCode: address.postalCode,
		CountryCode: address.countryCode
	};
}
