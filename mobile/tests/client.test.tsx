import { api, onSessionExpired, setSession } from "../src/services/api/client";
import { ApiError } from "../src/services/api/transport";
const fetchMock = jest.fn();
beforeEach(() => {
  global.fetch = fetchMock;
  fetchMock.mockReset();
  setSession("opaque-session", "csrf-protection");
});
afterEach(() => {
  jest.useRealTimers();
  setSession("", "");
});
test("protected mutations carry session and CSRF headers without cookies", async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ ok: true }),
  });
  await api("/events/a/read", { method: "POST" });
  const [url, request] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/api\/events\/a\/read$/);
  expect(request.headers.Authorization).toBe("Session opaque-session");
  expect(request.headers["X-CSRF-Token"]).toBe("csrf-protection");
  expect(request.credentials).toBe("omit");
  expect(request.redirect).toBe("error");
});
test("unsafe mutations are sent once on network failure", async () => {
  fetchMock.mockRejectedValue(new Error("Internal socket secret"));
  await expect(
    api("/homes", { method: "POST", body: { name: "Nhà" } }),
  ).rejects.toMatchObject({ status: 0 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
test("server failures never expose arbitrary response details", async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 500,
    json: async () => ({ detail: "postgres://secret" }),
  });
  await expect(api("/homes")).rejects.toThrow(
    "Máy chủ tạm thời không khả dụng.",
  );
});
test("unauthorized authenticated calls trigger session clearing", async () => {
  const expire = jest.fn();
  onSessionExpired(expire);
  fetchMock.mockResolvedValue({ ok: false, status: 401 });
  await expect(api("/homes")).rejects.toBeInstanceOf(ApiError);
  expect(expire).toHaveBeenCalledTimes(1);
});
test("anonymous login failures do not expire another session", async () => {
  setSession("", "");
  const expire = jest.fn();
  onSessionExpired(expire);
  fetchMock.mockResolvedValue({ ok: false, status: 401 });
  await expect(
    api("/auth/native/login", { method: "POST" }),
  ).rejects.toMatchObject({ status: 401 });
  expect(expire).not.toHaveBeenCalled();
});
test("business conflicts keep the backend safety explanation", async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 409,
    json: async () => ({ detail: "Còn bất thường; cần xác nhận và ghi chú." }),
  });
  await expect(api("/events/a/actions", { method: "POST" })).rejects.toThrow(
    "Còn bất thường; cần xác nhận và ghi chú.",
  );
});
test("request timeout aborts the underlying fetch", async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementation(
    (_url, request) =>
      new Promise((_resolve, reject) =>
        request.signal.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      ),
  );
  const pending = api("/homes");
  const checked = expect(pending).rejects.toMatchObject({ status: 0 });
  await jest.advanceTimersByTimeAsync(20000);
  await checked;
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
});
