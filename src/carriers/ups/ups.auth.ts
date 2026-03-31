import axios from "axios";
import { AuthError, UnexpectedResponseError } from "../../errors/carrier.errors";
import { UpsTokenResponseSchema } from "./ups.types";

interface CachedToken {
	accessToken: string;
	expiresAt: number;
}

// TODO: replace with Redis or a distributed cache for multi-instance deployments.
let cachedToken: CachedToken | null = null;

const EXPIRY_BUFFER_MS = 60_000;

export async function getAccessToken(
	baseURL: string,
	clientId: string,
	clientSecret: string
): Promise<string> {
	const now = Date.now();

	if (cachedToken !== null && now < cachedToken.expiresAt) {
		return cachedToken.accessToken;
	}

	const token = await fetchNewToken(baseURL, clientId, clientSecret);
	cachedToken = token;
	return token.accessToken;
}

export function clearTokenCache(): void {
	cachedToken = null;
}

async function fetchNewToken(
	baseURL: string,
	clientId: string,
	clientSecret: string
): Promise<CachedToken> {
	const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

	let rawResponse: unknown;

	try {
		const response = await axios.post(
			`${baseURL}/security/v1/oauth/token`,
			"grant_type=client_credentials",
			{
				headers: {
					Authorization: `Basic ${credentials}`,
					"Content-Type": "application/x-www-form-urlencoded"
				},
				timeout: 10_000
			}
		);
		rawResponse = response.data;
	} catch (err: unknown) {
		if (err !== null && typeof err === "object") {
			const axiosErr = err as Record<string, unknown>;
			if (axiosErr["response"] !== null && typeof axiosErr["response"] === "object") {
				const res = axiosErr["response"] as Record<string, unknown>;
				if (res["status"] === 401 || res["status"] === 403) {
					throw new AuthError("ups", "Invalid client credentials");
				}
			}
		}
		throw new AuthError("ups", err instanceof Error ? err.message : "Token request failed");
	}

	const parsed = UpsTokenResponseSchema.safeParse(rawResponse);
	if (!parsed.success) {
		throw new UnexpectedResponseError("ups", `Token response has unexpected shape: ${parsed.error.message}`);
	}

	const { access_token, expires_in } = parsed.data;

	return {
		accessToken: access_token,
		expiresAt: Date.now() + expires_in * 1000 - EXPIRY_BUFFER_MS
	};
}
