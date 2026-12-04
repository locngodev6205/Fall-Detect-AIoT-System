import type { UpdateJob, Updates } from "./types";
const terminal = new Set([
  "succeeded",
  "failed",
  "rolled_back",
  "cancelled",
  "expired",
]);
export function compatibleRelease(
  release: { model_sha256?: string; runtime_sha256?: string; target?: string },
  state: Updates["state"],
): boolean {
  return (
    !!state &&
    (["model_sha256", "runtime_sha256", "target"] as const).every(
      (key) => !!state[key] && state[key] === release[key],
    )
  );
}
export function updateResult(
  job: UpdateJob,
  state: Updates["state"],
  online: boolean,
): string {
  if (job.status !== "succeeded" && job.status !== "rolled_back")
    return job.status;
  const target = job.status === "rolled_back" ? job.from_version : job.version;
  const stamp = job.status === "rolled_back" ? job.updated_at : job.created_at;
  const confirmed =
    online &&
    !!target &&
    state?.current_version === target &&
    typeof stamp === "number" &&
    (state.last_seen || 0) >= stamp;
  return confirmed
    ? job.status === "rolled_back"
      ? "Khôi phục đã xác nhận"
      : "Cập nhật đã xác nhận"
    : "Chờ thiết bị xác nhận phiên bản";
}
export function activeUpdate(jobs: UpdateJob[]): boolean {
  return jobs.some((job) => !terminal.has(job.status));
}
