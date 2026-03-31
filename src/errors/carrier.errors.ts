/**
 * Structured error hierarchy for carrier integrations.
 *
 * Every error that escapes this service is a CarrierError subclass. Callers
 * can switch on `error.code` without using instanceof chains, and the `carrier`
 * field tells them which integration produced the error.
 */

export type CarrierErrorCode =
	| "AUTH_FAILURE"
	| "RATE_LIMITED"
	| "NETWORK_TIMEOUT"
	| "HTTP_ERROR"
	| "VALIDATION_ERROR"
	| "UNKNOWN_CARRIER"
	| "UNEXPECTED_RESPONSE";

export class CarrierError extends Error {
	readonly code: CarrierErrorCode;
	readonly carrier: string;
	readonly statusCode?: number;

	constructor(message: string, code: CarrierErrorCode, carrier: string, statusCode?: number) {
		super(message);
		this.name = "CarrierError";
		this.code = code;
		this.carrier = carrier;
		if (statusCode !== undefined) {
			this.statusCode = statusCode;
		}
	}
}

export class AuthError extends CarrierError {
	constructor(carrier: string, detail?: string) {
		super(
			`Authentication failed for carrier "${carrier}"${detail ? `: ${detail}` : ""}`,
			"AUTH_FAILURE",
			carrier,
			401
		);
		this.name = "AuthError";
	}
}

export class RateLimitError extends CarrierError {
	constructor(carrier: string) {
		super(`Rate limit exceeded for carrier "${carrier}"`, "RATE_LIMITED", carrier, 429);
		this.name = "RateLimitError";
	}
}

export class NetworkTimeoutError extends CarrierError {
	constructor(carrier: string) {
		super(`Network timeout reaching carrier "${carrier}"`, "NETWORK_TIMEOUT", carrier);
		this.name = "NetworkTimeoutError";
	}
}

export class HttpError extends CarrierError {
	constructor(carrier: string, statusCode: number, detail?: string) {
		super(
			`HTTP ${statusCode} from carrier "${carrier}"${detail ? `: ${detail}` : ""}`,
			"HTTP_ERROR",
			carrier,
			statusCode
		);
		this.name = "HttpError";
	}
}

export class ValidationError extends CarrierError {
	readonly issues: string[];

	constructor(issues: string[]) {
		super(`Request validation failed: ${issues.join("; ")}`, "VALIDATION_ERROR", "internal");
		this.name = "ValidationError";
		this.issues = issues;
	}
}

export class UnknownCarrierError extends CarrierError {
	constructor(carrier: string) {
		super(`No adapter registered for carrier "${carrier}"`, "UNKNOWN_CARRIER", carrier);
		this.name = "UnknownCarrierError";
	}
}

export class UnexpectedResponseError extends CarrierError {
	constructor(carrier: string, detail: string) {
		super(`Unexpected response shape from carrier "${carrier}": ${detail}`, "UNEXPECTED_RESPONSE", carrier);
		this.name = "UnexpectedResponseError";
	}
}

export function parseAxiosError(err: unknown, carrier: string): CarrierError {
	if (err !== null && typeof err === "object") {
		const axiosErr = err as Record<string, unknown>;

		if (axiosErr["code"] === "ECONNABORTED" || axiosErr["code"] === "ETIMEDOUT") {
			return new NetworkTimeoutError(carrier);
		}

		if (axiosErr["response"] !== null && typeof axiosErr["response"] === "object") {
			const response = axiosErr["response"] as Record<string, unknown>;
			const status = typeof response["status"] === "number" ? response["status"] : 0;

			if (status === 401 || status === 403) {
				return new AuthError(carrier);
			}
			if (status === 429) {
				return new RateLimitError(carrier);
			}
			return new HttpError(carrier, status);
		}

		if (axiosErr["request"] !== undefined) {
			return new NetworkTimeoutError(carrier);
		}
	}

	return new CarrierError(
		err instanceof Error ? err.message : "Unknown error",
		"HTTP_ERROR",
		carrier
	);
}
