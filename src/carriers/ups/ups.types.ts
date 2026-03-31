import { z } from "zod";

/**
 * Raw UPS API shapes, these are internal to the UPS adapter.
 *
 * Validated with Zod so that unexpected response shapes surface as
 * UnexpectedResponseError rather than silent undefined bugs at runtime.
 * These types must never leak outside the ups/ directory.
 */

export const UpsTokenResponseSchema = z.object({
	access_token: z.string().min(1),
	token_type: z.string(),
	/** UPS returns expires_in as a string, not a number */
	expires_in: z.string().or(z.number()).transform(Number),
	status: z.string().optional()
});

export type UpsTokenResponse = z.infer<typeof UpsTokenResponseSchema>;

const UpsMonetaryValueSchema = z.object({
	CurrencyCode: z.string(),
	MonetaryValue: z.string()
});

const UpsServiceSchema = z.object({
	Code: z.string(),
	Description: z.string().optional()
});

const UpsEstimatedArrivalSchema = z.object({
	Arrival: z
		.object({
			Date: z.string().optional(),
			Time: z.string().optional()
		})
		.optional(),
	Pickup: z
		.object({
			Date: z.string().optional(),
			Time: z.string().optional()
		})
		.optional(),
	BusinessDaysInTransit: z.string().optional(),
	DayOfWeek: z.string().optional()
});

const UpsServiceSummarySchema = z.object({
	Service: z.object({ Description: z.string().optional() }).optional(),
	EstimatedArrival: UpsEstimatedArrivalSchema.optional(),
	SaturdayDelivery: z.string().optional()
});

const UpsTimeInTransitSchema = z.object({
	ServiceSummary: UpsServiceSummarySchema.optional()
});

const UpsRatedShipmentSchema = z.object({
	Service: UpsServiceSchema,
	TotalCharges: UpsMonetaryValueSchema,
	NegotiatedRateCharges: z
		.object({
			TotalCharge: UpsMonetaryValueSchema
		})
		.optional(),
	TimeInTransit: UpsTimeInTransitSchema.optional()
});

export const UpsRateResponseSchema = z.object({
	RateResponse: z.object({
		Response: z.object({
			ResponseStatus: z.object({
				Code: z.string(),
				Description: z.string()
			})
		}),
		RatedShipment: z.array(UpsRatedShipmentSchema).optional()
	})
});

export type UpsRateResponse = z.infer<typeof UpsRateResponseSchema>;
export type UpsRatedShipment = z.infer<typeof UpsRatedShipmentSchema>;

export const SERVICE_LEVEL_TO_UPS_CODE: Record<string, string> = {
	GROUND: "03",
	EXPRESS: "07",
	EXPRESS_PLUS: "54",
	TWO_DAY: "02",
	THREE_DAY: "12",
	OVERNIGHT: "01",
	OVERNIGHT_SAVER: "13",
	OVERNIGHT_EARLY: "14",
	STANDARD: "11"
};

export const UPS_CODE_TO_SERVICE_NAME: Record<string, string> = {
	"01": "UPS Next Day Air",
	"02": "UPS 2nd Day Air",
	"03": "UPS Ground",
	"07": "UPS Worldwide Express",
	"08": "UPS Worldwide Expedited",
	"11": "UPS Standard",
	"12": "UPS 3 Day Select",
	"13": "UPS Next Day Air Saver",
	"14": "UPS Next Day Air Early",
	"54": "UPS Worldwide Express Plus",
	"59": "UPS 2nd Day Air A.M.",
	"65": "UPS Worldwide Saver"
};
