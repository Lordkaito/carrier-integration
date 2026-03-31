import nock from "nock";
import { RatingService } from "../src/services/rating.service";
import { clearTokenCache } from "../src/carriers/ups/ups.auth";
import {
	AuthError,
	HttpError,
	NetworkTimeoutError,
	RateLimitError,
	UnknownCarrierError,
	ValidationError
} from "../src/errors/carrier.errors";
import tokenFixture from "./fixtures/ups.token.response.json";
import rateResponseFixture from "./fixtures/ups.rate.response.json";
import singleRateFixture from "./fixtures/ups.rate.response.single.json";
import type { RateRequest } from "../src/schemas/domain.schemas";

const BASE_URL = "https://wwwcie.ups.com";

const validRequest: RateRequest = {
	origin: {
		street: "123 Main St",
		city: "Atlanta",
		state: "GA",
		postalCode: "30301",
		countryCode: "US"
	},
	destination: {
		street: "456 5th Ave",
		city: "New York",
		state: "NY",
		postalCode: "10001",
		countryCode: "US"
	},
	packages: [
		{
			weightLbs: 5,
			lengthIn: 10,
			widthIn: 8,
			heightIn: 6
		}
	]
};

function stubTokenAndRates(rateStatusCode: number, rateBody: Record<string, unknown>) {
	nock(BASE_URL)
		.post("/security/v1/oauth/token")
		.reply(200, tokenFixture);

	nock(BASE_URL)
		.post("/api/rating/v2409/Rate")
		.reply(rateStatusCode, rateBody);
}

describe("RatingService — UPS rate shopping", () => {
	beforeEach(() => {
		clearTokenCache();
		nock.cleanAll();
		process.env["UPS_BASE_URL"] = BASE_URL;
		process.env["UPS_CLIENT_ID"] = "test_client_id";
		process.env["UPS_CLIENT_SECRET"] = "test_client_secret";
	});

	afterAll(() => {
		nock.restore();
	});

	// ── Happy path ───────────────────────────────────────────────────────────

	it("returns normalized quotes sorted cheapest first", async () => {
		stubTokenAndRates(200, rateResponseFixture);

		const quotes = await RatingService.getRates("ups", validRequest);

		expect(quotes).toHaveLength(3);
		expect(quotes[0]?.totalAmount).toBeLessThanOrEqual(quotes[1]?.totalAmount ?? Infinity);
		expect(quotes[1]?.totalAmount).toBeLessThanOrEqual(quotes[2]?.totalAmount ?? Infinity);
	});

	it("maps carrier, serviceCode, serviceName, totalAmount, currency correctly", async () => {
		stubTokenAndRates(200, singleRateFixture);

		const quotes = await RatingService.getRates("ups", validRequest);

		expect(quotes).toHaveLength(1);
		const quote = quotes[0];
		expect(quote?.carrier).toBe("ups");
		expect(quote?.serviceCode).toBe("03");
		expect(quote?.serviceName).toBe("UPS Ground");
		expect(quote?.totalAmount).toBe(24.17);
		expect(quote?.currency).toBe("USD");
	});

	it("includes estimatedDays, estimatedDeliveryDate, and estimatedPickupDate when transit info is present", async () => {
		stubTokenAndRates(200, singleRateFixture);

		const quotes = await RatingService.getRates("ups", validRequest);
		const quote = quotes[0];

		expect(quote?.estimatedDays).toBe(3);
		expect(quote?.estimatedDeliveryDate).toBe("2024-04-18");
		expect(quote?.estimatedPickupDate).toBe("2024-04-15");
	});

	it("builds a Rate request (not Shop) when serviceLevel is specified", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		// Intercept and inspect the request body
		let capturedBody: Record<string, unknown> | undefined;
		nock(BASE_URL)
			.post("/api/rating/v2409/Rate", (body: Record<string, unknown>) => {
				capturedBody = body;
				return true;
			})
			.reply(200, singleRateFixture);

		await RatingService.getRates("ups", { ...validRequest, serviceLevel: "GROUND" });

		const rateRequest = capturedBody?.["RateRequest"] as Record<string, unknown> | undefined;
		const requestOptions = rateRequest?.["Request"] as Record<string, unknown> | undefined;
		expect(requestOptions?.["RequestOption"]).toBe("Rate");

		const shipment = rateRequest?.["Shipment"] as Record<string, unknown> | undefined;
		const service = shipment?.["Service"] as Record<string, unknown> | undefined;
		expect(service?.["Code"]).toBe("03");
	});

	it("builds a Shop request when no serviceLevel is specified", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		let capturedBody: Record<string, unknown> | undefined;
		nock(BASE_URL)
			.post("/api/rating/v2409/Rate", (body: Record<string, unknown>) => {
				capturedBody = body;
				return true;
			})
			.reply(200, rateResponseFixture);

		await RatingService.getRates("ups", validRequest);

		const rateRequest = capturedBody?.["RateRequest"] as Record<string, unknown> | undefined;
		const requestOptions = rateRequest?.["Request"] as Record<string, unknown> | undefined;
		expect(requestOptions?.["RequestOption"]).toBe("Shop");
	});

	it("serializes package dimensions and weight correctly in the UPS request", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		let capturedBody: Record<string, unknown> | undefined;
		nock(BASE_URL)
			.post("/api/rating/v2409/Rate", (body: Record<string, unknown>) => {
				capturedBody = body;
				return true;
			})
			.reply(200, singleRateFixture);

		await RatingService.getRates("ups", validRequest);

		const shipment = (capturedBody?.["RateRequest"] as Record<string, unknown>)?.["Shipment"] as
			| Record<string, unknown>
			| undefined;
		const packages = shipment?.["Package"] as Array<Record<string, unknown>> | undefined;
		const pkg = packages?.[0];

		const dims = pkg?.["Dimensions"] as Record<string, unknown> | undefined;
		expect(dims?.["Length"]).toBe("10");
		expect(dims?.["Width"]).toBe("8");
		expect(dims?.["Height"]).toBe("6");

		const weight = pkg?.["PackageWeight"] as Record<string, unknown> | undefined;
		expect(weight?.["Weight"]).toBe("5");
	});

	// ── Error paths ──────────────────────────────────────────────────────────

	it("throws ValidationError when request is missing required fields", async () => {
		await expect(
			RatingService.getRates("ups", { origin: {}, packages: [] })
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("includes the failing field paths in ValidationError.issues", async () => {
		try {
			await RatingService.getRates("ups", { packages: [{ weightLbs: -1 }] });
			fail("Expected ValidationError");
		} catch (err) {
			expect(err).toBeInstanceOf(ValidationError);
			if (err instanceof ValidationError) {
				expect(err.issues.length).toBeGreaterThan(0);
				expect(err.code).toBe("VALIDATION_ERROR");
			}
		}
	});

	it("throws UnknownCarrierError for unregistered carriers", async () => {
		await expect(RatingService.getRates("dhl", validRequest)).rejects.toBeInstanceOf(
			UnknownCarrierError
		);
	});

	it("throws RateLimitError on HTTP 429 from UPS", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		nock(BASE_URL)
			.post("/api/rating/v2409/Rate")
			.reply(429, { errors: [{ code: "429", message: "Rate limit exceeded" }] });

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(
			RateLimitError
		);
	});

	it("throws AuthError on HTTP 401 from rating endpoint", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		nock(BASE_URL)
			.post("/api/rating/v2409/Rate")
			.reply(401, { errors: [{ code: "401", message: "Unauthorized" }] });

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(AuthError);
	});

	it("throws HttpError on HTTP 500 from UPS", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		nock(BASE_URL)
			.post("/api/rating/v2409/Rate")
			.reply(500, { errors: [{ code: "500", message: "Internal Server Error" }] });

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(HttpError);
	});

	it("throws NetworkTimeoutError on connection timeout", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		nock(BASE_URL)
			.post("/api/rating/v2409/Rate")
			.replyWithError({ code: "ECONNABORTED", message: "socket hang up" });

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(
			NetworkTimeoutError
		);
	});

	it("throws NetworkTimeoutError on malformed / no-response network error", async () => {
		nock(BASE_URL)
			.post("/security/v1/oauth/token")
			.reply(200, tokenFixture);

		nock(BASE_URL)
			.post("/api/rating/v2409/Rate")
			.replyWithError("connect ECONNREFUSED 127.0.0.1:443");

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(
			NetworkTimeoutError
		);
	});

	it("clears token cache after 401 so next call fetches a fresh token", async () => {
		// First call: token OK but rate endpoint returns 401
		nock(BASE_URL).post("/security/v1/oauth/token").reply(200, tokenFixture);
		nock(BASE_URL).post("/api/rating/v2409/Rate").reply(401, {});

		await expect(RatingService.getRates("ups", validRequest)).rejects.toBeInstanceOf(AuthError);

		// Second call: fresh token is fetched (cache was cleared)
		const freshToken = { ...tokenFixture, access_token: "fresh_token" };
		nock(BASE_URL).post("/security/v1/oauth/token").reply(200, freshToken);
		nock(BASE_URL).post("/api/rating/v2409/Rate").reply(200, singleRateFixture);

		const quotes = await RatingService.getRates("ups", validRequest);
		expect(quotes).toHaveLength(1);
	});

	// ── Registry ─────────────────────────────────────────────────────────────

	it("getRegisteredCarriers returns at least 'ups'", () => {
		const carriers = RatingService.getRegisteredCarriers();
		expect(carriers).toContain("ups");
	});
});
