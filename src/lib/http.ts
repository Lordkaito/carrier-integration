import axios from "axios";
import type { AxiosInstance } from "axios";

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Factory for carrier HTTP clients.
 *
 * Each carrier adapter creates its own instance via this factory so that
 * base URLs and timeouts are isolated. Auth headers are injected per-request
 * by the adapter so that token refresh is transparent.
 */
export function createHttpClient(baseURL: string, timeoutMs?: number): AxiosInstance {
	return axios.create({
		baseURL,
		timeout: timeoutMs ?? DEFAULT_TIMEOUT_MS,
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json"
		}
	});
}
