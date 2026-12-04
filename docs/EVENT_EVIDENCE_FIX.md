# Sửa thiếu ảnh cảnh báo — 03/12/2026

Log annha-edge cho thấy IP backend từng là 192.168.1.6, sau đó đổi sang 192.168.1.12. Trong khoảng chuyển mạng có lỗi timeout, No route to host, 502 và Connection refused. Upload ảnh cũng bị ngắt bởi read timeout 8 giây. Các ảnh snapshot mới tải lên thành công không đồng nghĩa đã có ảnh gắn với sự kiện cũ.

## Bản sửa đã chuẩn bị

- Backend PostgreSQL: ảnh event_image được lưu staging và tạo job bền vững, trả receipt uploading ngay; worker tải cloud và thử lại. Không bắt Pi chờ cloud hoàn tất trong cùng HTTP request. Các đường audio/snapshot khác giữ quy trình hiện tại.
- Pi: giữ nguyên JPEG và event_id để thử lại đến 30 phút, thay vì bỏ sau 5 phút; hàng đợi vẫn giới hạn 20 ảnh trong RAM. Việc khởi động lại Pi/service có thể làm mất ảnh còn trong RAM.
- App: chi tiết sự kiện tự tải lại mỗi 5 giây khi sự kiện đang mở chưa có ảnh hoặc media đang xử lý; dừng khi ảnh đã sẵn sàng. Không lấy ảnh hiện tại gắn giả vào sự kiện cũ.

## Áp dụng phần Pi

SSH của phiên trợ lý bị từ chối xác thực. Chạy từ thư mục dự án trên máy tính:

```bash
scp scripts/qa/patch_edge_evidence_retry.py piuser@192.168.1.18:/tmp/
ssh -t piuser@192.168.1.18 'sudo python3 /tmp/patch_edge_evidence_retry.py /opt/annha/current && sudo systemctl restart annha-edge'
```

Script tìm file ở edge/client hoặc fall_detect/edge/client, kiểm tra khả năng gắn ảnh telemetry, tạo backup .before-evidence-retry.bak và chỉ thay TTL thử lại. Nếu phiên bản không phù hợp, script thoát mà không sửa. Mật khẩu chỉ nhập ở terminal.

## Kiểm tra

40 kiểm tra backend/Pi và 68 kiểm tra app đã qua; helper Pi đã kiểm tra backup và áp dụng lặp an toàn trên thư mục thử. Backend đã triển khai và /api/health trả 200; mã staging bất đồng bộ đã được xác nhận trong container đang chạy. Chưa xác nhận ảnh của cảnh báo thực mới sau bản sửa; không tạo cảnh báo thật hoặc gửi tin nhắn thử đến người nhận để kiểm tra.
