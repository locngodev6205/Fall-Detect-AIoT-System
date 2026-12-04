import { evidenceRefreshInterval } from "../src/services/api/eventEvidence";
import type { Event, Asset } from "../src/services/api/types";
const event = (status: Event["status"], evidence: Asset[] = []) =>
  ({ status, evidence }) as Event;
test("open events without evidence refresh until the late image becomes ready", () => {
  expect(evidenceRefreshInterval(event("OPEN"))).toBe(5000);
  expect(evidenceRefreshInterval(event("ACKNOWLEDGED"))).toBe(5000);
  expect(
    evidenceRefreshInterval(event("OPEN", [{ status: "uploading" } as Asset])),
  ).toBe(5000);
  expect(
    evidenceRefreshInterval(event("OPEN", [{ status: "ready" } as Asset])),
  ).toBe(false);
});
test("handled events without images do not poll indefinitely", () => {
  expect(evidenceRefreshInterval(event("RESOLVED"))).toBe(false);
  expect(evidenceRefreshInterval(event("FALSE_ALARM"))).toBe(false);
  expect(evidenceRefreshInterval(undefined)).toBe(false);
});
