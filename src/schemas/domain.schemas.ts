import { z } from "zod";

export const AddressSchema = z.object({
	street: z.string().min(1, "Street is required"),
	city: z.string().min(1, "City is required"),
	state: z.string().length(2, "State must be a 2-letter code"),
	postalCode: z.string().min(1, "Postal code is required"),
	countryCode: z.string().length(2, "Country code must be ISO 3166-1 alpha-2").default("US")
});

export const PackageSchema = z.object({
	weightLbs: z.number().positive("Weight must be positive"),
	lengthIn: z.number().positive("Length must be positive"),
	widthIn: z.number().positive("Width must be positive"),
	heightIn: z.number().positive("Height must be positive")
});

/**
 * Standard service levels — carrier adapters map these to carrier-specific codes.
 * New levels can be added here without changing any adapter that doesn't support them.
 */
export const ServiceLevelSchema = z.enum([
	"GROUND",
	"EXPRESS",
	"EXPRESS_PLUS",
	"TWO_DAY",
	"THREE_DAY",
	"OVERNIGHT",
	"OVERNIGHT_SAVER",
	"OVERNIGHT_EARLY",
	"STANDARD"
]);

export const RateRequestSchema = z.object({
	origin: AddressSchema,
	destination: AddressSchema,
	packages: z.array(PackageSchema).min(1, "At least one package is required"),
	serviceLevel: ServiceLevelSchema.optional()
});

/**
 * A normalized rate quote returned to the caller regardless of which carrier
 * provided it. All money values are in the currency specified by `currency`.
 */
export const NormalizedQuoteSchema = z.object({
	carrier: z.string(),
	serviceCode: z.string(),
	serviceName: z.string(),
	totalAmount: z.number(),
	currency: z.string().length(3),
	estimatedDays: z.number().int().nonnegative().optional(),
	estimatedDeliveryDate: z.string().optional(),
	estimatedPickupDate: z.string().optional()
});

export type Address = z.infer<typeof AddressSchema>;
export type Package = z.infer<typeof PackageSchema>;
export type ServiceLevel = z.infer<typeof ServiceLevelSchema>;
export type RateRequest = z.infer<typeof RateRequestSchema>;
export type NormalizedQuote = z.infer<typeof NormalizedQuoteSchema>;
