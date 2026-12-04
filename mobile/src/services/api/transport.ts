export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export function validateBase(value: string, allowHttp: boolean): string {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["https:", ...(allowHttp ? ["http:"] : [])].includes(url.protocol)
  )
    throw new Error(
      "Cấu hình API cần HTTPS; HTTP chỉ dành cho phát triển cục bộ.",
    );
  if (url.pathname !== "/")
    throw new Error("Địa chỉ API phải là origin, không có /api.");
  return url.origin;
}
export function socketUrl(base: string, path: string): string {
  return base.replace(/^http/, "ws") + path;
}
export function queryString(
  values: Record<string, string | number | boolean | undefined>,
): string {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") result.set(key, String(value));
  return result.toString();
}
export function errorMessage(status: number): string {
  return status === 401
    ? "Phiên đăng nhập đã hết hạn."
    : status === 403
      ? "Bạn chưa được cấp quyền thực hiện."
      : status === 404
        ? "Không tìm thấy hoặc ngoài phạm vi truy cập."
        : status === 429
          ? "Quá nhiều lần thử. Vui lòng đợi."
          : status >= 500
            ? "Máy chủ tạm thời không khả dụng."
            : "Yêu cầu chưa hợp lệ. Kiểm tra thông tin và thử lại.";
}
export function retryQuery(count: number, error: Error): boolean {
  return (
    count < 2 &&
    (!(error instanceof ApiError) || error.status >= 500 || error.status === 0)
  );
}
