import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ApiError,
  errorMessage,
  queryString,
  retryQuery,
  socketUrl,
  validateBase,
} from "../src/services/api/transport";
import { can } from "../src/services/api/types";
test("only explicit local development allows cleartext; credentials and path prefixes rejected", () => {
  assert.equal(
    validateBase("https://example.com/", false),
    "https://example.com",
  );
  assert.equal(
    validateBase("http://10.0.2.2:8188", true),
    "http://10.0.2.2:8188",
  );
  for (const url of [
    "http://example.com",
    "https://u:secret@example.com",
    "https://example.com/api",
    "https://example.com?token=secret",
    "https://example.com/#token",
    "file:///tmp/file",
  ])
    assert.throws(() => validateBase(url, false));
});
test("websocket URL preserves TLS and never carries authentication in query parameters", () => {
  assert.equal(
    socketUrl("https://example.com", "/ws/cameras/id"),
    "wss://example.com/ws/cameras/id",
  );
  assert.equal(
    socketUrl("http://10.0.2.2:8188", "/ws/alerts?home_id=a"),
    "ws://10.0.2.2:8188/ws/alerts?home_id=a",
  );
});
test("query encoding preserves filter values and omits absent filters", () => {
  assert.equal(
    queryString({
      room_id: "",
      page: 2,
      active_only: false,
      kind: "fall",
      hours: undefined,
    }),
    "page=2&active_only=false&kind=fall",
  );
  assert.equal(
    new URLSearchParams(
      queryString({ start: "2026-11-28T00:00:00+07:00" }),
    ).get("start"),
    "2026-11-28T00:00:00+07:00",
  );
});
test("auth and permission failures never retry; transient reads have a bound", () => {
  for (const code of [400, 401, 403, 404, 409, 422, 429])
    assert.equal(retryQuery(0, new ApiError(code, "failure")), false);
  assert.equal(retryQuery(0, new ApiError(0, "offline")), true);
  assert.equal(retryQuery(1, new ApiError(503, "unavailable")), true);
  assert.equal(retryQuery(2, new ApiError(503, "unavailable")), false);
});
test("normalized errors do not expose server text", () => {
  assert.match(errorMessage(401), /hết hạn/);
  assert.match(errorMessage(403), /quyền/);
  assert.match(errorMessage(500), /tạm thời/);
});
test("missing permissions deny all camera operations", () => {
  for (const permission of [
    "view",
    "events",
    "audio",
    "schedules",
    "manage",
  ] as const)
    assert.equal(can(undefined, permission), false);
});

import {
  activeUpdate,
  compatibleRelease,
  updateResult,
} from "../src/services/api/updates";
test("OTA success waits for matching online device heartbeat", () => {
  const job = {
    id: "job",
    version: "1.2.3",
    status: "succeeded",
    progress: 100,
    message: "",
    created_at: 100,
  };
  assert.equal(
    updateResult(job, null, false),
    "Chờ thiết bị xác nhận phiên bản",
  );
  const state = {
    current_version: "1.2.3",
    ready: true,
    reason: "",
    last_seen: 101,
  };
  assert.equal(updateResult(job, state, true), "Cập nhật đã xác nhận");
  assert.equal(
    updateResult(job, { ...state, last_seen: 99 }, true),
    "Chờ thiết bị xác nhận phiên bản",
  );
  assert.equal(activeUpdate([job]), false);
  assert.equal(activeUpdate([{ ...job, status: "installing" }]), true);
  assert.equal(
    compatibleRelease(
      { target: "a", model_sha256: "m", runtime_sha256: "r" },
      { ...state, target: "b", model_sha256: "m", runtime_sha256: "r" },
    ),
    false,
  );
});
