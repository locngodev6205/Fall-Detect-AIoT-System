import { ApiError, errorMessage, validateBase, socketUrl } from "./transport";
export { ApiError } from "./transport";
let credential = "";
let csrf = "";
let expired: (() => void) | undefined;
const configured =
  process.env.EXPO_PUBLIC_API_BASE_URL || "https://annha.invalid";
export const baseUrl = validateBase(
  configured,
  (__DEV__ || process.env.EXPO_PUBLIC_APP_ENV === "local") &&
    process.env.EXPO_PUBLIC_ALLOW_HTTP === "true",
);
export function setSession(token: string, protection: string) {
  credential = token;
  csrf = protection;
}
export function onSessionExpired(handler: () => void) {
  expired = handler;
}
export function authHeaders(): Record<string, string> {
  return credential ? { Authorization: `Session ${credential}` } : {};
}
export const mediaSource = (path: string) => ({
  uri: baseUrl + "/api" + path,
  headers: authHeaders(),
});
export const wsUrl = (path: string) => socketUrl(baseUrl, path);
export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  raw?: boolean;
  signal?: AbortSignal;
}
export async function api<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw new Error("Invalid API path");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort);
  if (options.signal?.aborted) controller.abort();
  const requestCredential = credential;
  try {
    const method = options.method || "GET";
    const response = await fetch(baseUrl + "/api" + path, {
      method,
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
      headers: {
        ...authHeaders(),
        ...(method !== "GET" ? { "X-CSRF-Token": csrf } : {}),
        ...(options.body !== undefined && !options.raw
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
      body:
        options.body === undefined
          ? undefined
          : options.raw
            ? (options.body as BodyInit)
            : JSON.stringify(options.body),
    });
    if (!response.ok) {
      if (
        response.status === 401 &&
        requestCredential &&
        credential === requestCredential
      )
        expired?.();
      // Validation/conflict details are intentional business messages; never surface 5xx bodies.
      let message = errorMessage(response.status);
      if ([400, 409, 422].includes(response.status)) {
        const data: unknown = await response.json().catch(() => null);
        if (
          data &&
          typeof data === "object" &&
          "detail" in data &&
          typeof data.detail === "string"
        )
          message = data.detail;
      }
      throw new ApiError(response.status, message);
    }
    return response.status === 204
      ? (undefined as T)
      : ((await response.json()) as T);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      0,
      controller.signal.aborted
        ? "Kết nối quá hạn. Vui lòng thử lại."
        : "Không thể kết nối. Kiểm tra mạng của bạn.",
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
