import type { NormalizedQuote, RateRequest } from "../../schemas/domain.schemas";
import { UPS_CODE_TO_SERVICE_NAME } from "./ups.types";
import type { UpsRateResponse, UpsRatedShipment } from "./ups.types";

/**
 * Maps a raw UPS Rating API response to our normalized domain model.
 *
 * Pure function. No side effects, which makes it easy to unit-test
 * the mapping logic independently of auth or HTTP concerns.
 */
export function mapUpsRateResponse(raw: UpsRateResponse, request: RateRequest): NormalizedQuote[] {
	const shipments = raw.RateResponse.RatedShipment ?? [];
	return shipments.map((shipment) => mapShipment(shipment, request));
}

function mapShipment(shipment: UpsRatedShipment, _request: RateRequest): NormalizedQuote {
	const serviceCode = shipment.Service.Code;

	// Prefer negotiated rates (account-specific pricing) over published rates.
	// Negotiated rates are only present when the shipper account has a contract.
	const chargeSource =
		shipment.NegotiatedRateCharges?.TotalCharge ?? shipment.TotalCharges;

	const totalAmount = parseFloat(chargeSource.MonetaryValue);
	const currency = chargeSource.CurrencyCode;

	const serviceName =
		shipment.TimeInTransit?.ServiceSummary?.Service?.Description ??
		UPS_CODE_TO_SERVICE_NAME[serviceCode] ??
		`UPS Service ${serviceCode}`;

	const transitInfo = shipment.TimeInTransit?.ServiceSummary?.EstimatedArrival;
	const estimatedDays =
		transitInfo?.BusinessDaysInTransit !== undefined
			? parseInt(transitInfo.BusinessDaysInTransit, 10)
			: undefined;

	// UPS returns dates as "YYYYMMDD" — normalize to "YYYY-MM-DD"
	const formatUpsDate = (raw: string | undefined): string | undefined =>
		raw !== undefined && raw.length === 8
			? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
			: undefined;

	const estimatedDeliveryDate = formatUpsDate(transitInfo?.Arrival?.Date);
	const estimatedPickupDate = formatUpsDate(transitInfo?.Pickup?.Date);

	const quote: NormalizedQuote = {
		carrier: "ups",
		serviceCode,
		serviceName,
		totalAmount,
		currency,
		...(estimatedDays !== undefined && !isNaN(estimatedDays) ? { estimatedDays } : {}),
		...(estimatedDeliveryDate !== undefined ? { estimatedDeliveryDate } : {}),
		...(estimatedPickupDate !== undefined ? { estimatedPickupDate } : {})
	};

	return quote;
}
