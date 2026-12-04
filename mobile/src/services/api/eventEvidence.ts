import type { Event } from "./types";

/** Stop polling once evidence is available or the event has been handled. */
export function evidenceRefreshInterval(
  event: Event | undefined,
): number | false {
  if (!event) return false;
  const assets = event.evidence || [];
  const pending = assets.some((asset) =>
    ["pending", "uploading", "processing"].includes(asset.status),
  );
  const awaiting =
    !assets.length && ["OPEN", "ACKNOWLEDGED"].includes(event.status);
  return pending || awaiting ? 5000 : false;
}
