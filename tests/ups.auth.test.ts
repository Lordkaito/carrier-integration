import nock from "nock";
import { getAccessToken, clearTokenCache } from "../src/carriers/ups/ups.auth";
import { AuthError, UnexpectedResponseError } from "../src/errors/carrier.errors";
import tokenFixture from "./fixtures/ups.token.response.json";

const BASE_URL = "https://wwwcie.ups.com";
const CLIENT_ID = "test_client_id";
const CLIENT_SECRET = "test_client_secret";

// Helper to stub the UPS token endpoint
function stubTokenEndpoint(statusCode: number, responseBody: Record<string, unknown>) {
	return nock(BASE_URL)
		.post("/security/v1/oauth/token", "grant_type=client_credentials")
		.reply(statusCode, responseBody);
}

describe("UPS Auth — token lifecycle", () => {
	beforeEach(() => {
		clearTokenCache();
		nock.cleanAll();
	});

	afterAll(() => {
		nock.restore();
	});

	it("fetches a new token when cache is empty", async () => {
		const scope = stubTokenEndpoint(200, tokenFixture);

		const token = await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);

		expect(token).toBe(tokenFixture.access_token);
		scope.done(); // asserts the HTTP call was made exactly once
	});

	it("reuses the cached token on subsequent calls", async () => {
		// Stub endpoint only once — nock will throw if called a second time
		const scope = stubTokenEndpoint(200, tokenFixture);

		const token1 = await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);
		const token2 = await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);

		expect(token1).toBe(token2);
		expect(token1).toBe(tokenFixture.access_token);
		scope.done();
	});

	it("fetches a fresh token after the cached one expires", async () => {
		stubTokenEndpoint(200, { ...tokenFixture, expires_in: "0" });
		await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);

		const scope2 = stubTokenEndpoint(200, { ...tokenFixture, access_token: "new_token_after_refresh" });
		const token2 = await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);

		expect(token2).toBe("new_token_after_refresh");
		scope2.done();
	});

	it("throws AuthError on 401 from token endpoint", async () => {
		stubTokenEndpoint(401, { fault: { faultstring: "Invalid client credentials" } });

		await expect(getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET)).rejects.toBeInstanceOf(
			AuthError
		);
	});

	it("throws AuthError on 403 from token endpoint", async () => {
		stubTokenEndpoint(403, { fault: { faultstring: "Access forbidden" } });

		await expect(getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET)).rejects.toBeInstanceOf(
			AuthError
		);
	});

	it("throws UnexpectedResponseError when token response shape is invalid", async () => {
		stubTokenEndpoint(200, { invalid: "shape", missing_access_token: true });

		await expect(
			getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET)
		).rejects.toBeInstanceOf(UnexpectedResponseError);
	});

	it("AuthError has the correct code and carrier", async () => {
		stubTokenEndpoint(401, {});

		try {
			await getAccessToken(BASE_URL, CLIENT_ID, CLIENT_SECRET);
			fail("Expected AuthError to be thrown");
		} catch (err) {
			expect(err).toBeInstanceOf(AuthError);
			if (err instanceof AuthError) {
				expect(err.code).toBe("AUTH_FAILURE");
				expect(err.carrier).toBe("ups");
				expect(err.statusCode).toBe(401);
			}
		}
	});
});
