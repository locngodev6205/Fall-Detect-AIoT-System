# ThingsBoard cho AnNhà

Dashboard **AnNhà — AIoT Monitor** của thiết bị `RASPI_ROOM_101` hiển thị kết quả AI từ camera Pi, số đo môi trường trực tiếp và biểu đồ môi trường theo thời gian thực. Dashboard báo dữ liệu camera cũ sau 8 giây vắng telemetry. `P(Fall)` là N/A khi camera chưa có inference hợp lệ. Số đo gas trên dashboard dùng ADC.

## Thiết lập

1. Chạy ThingsBoard và chọn tài khoản quản trị của tenant. Cấu hình `TB_URL`, `TB_USERNAME`, `TB_PASSWORD` trong môi trường terminal.
2. Từ gốc repository, chạy `python thingsboard/setup_thingsboard.py`. Script tạo tài nguyên còn thiếu và thay dashboard SmartFall cũ bằng dashboard AnNhà. Nếu dashboard AnNhà đã tồn tại, chạy với `--update-dashboard` để chủ động cập nhật widget. Script bảo toàn thiết bị, token, thuộc tính chia sẻ và rule chain đang dùng.
3. Lấy access token của thiết bị trong trang Credentials, đặt `THINGSBOARD_ENABLED=true`, `TB_HOST`, `TB_PORT` và `TB_TOKEN` trong file env mà Edge sử dụng. `TB_HOST` phải là địa chỉ broker Pi truy cập được. Script có thể nhận `TB_TOKEN` khi tạo thiết bị mới. Lưu token riêng.
4. Khởi động Edge rồi mở dashboard. Edge gửi trạng thái camera khoảng 1 Hz. Khi camera không thấy người hoặc chưa đủ mẫu, Edge gửi `fall_score_valid=false` và bỏ qua `fall_prob`. Edge chỉ công bố số đo môi trường `live_*` hợp lệ khi có Arduino thật. Biểu đồ dùng các điểm xác suất có sẵn trong khoảng chọn.
5. Dùng dãy nút Pan/Tilt để gửi lệnh hai chiều. Chỉ khi Arduino trả ACK thì widget mới hiển thị góc mục tiêu và thành công.

## RPC và biểu đồ môi trường

- RPC `annha_ptz` nhận `{"direction":"LEFT","degrees":5}` với `LEFT`, `RIGHT`, `UP`, `DOWN` và bước 5, 10 hoặc 15 độ, hoặc `{"direction":"CENTER"}`. Edge dùng chính ArduinoBridge của Web PTZ. Pan giới hạn 30–150°, Tilt 45–135°. ID MQTT được giữ ngắn hạn để tránh thực thi lại. Lệnh lỗi hoặc thiếu ACK trả `ok=false`.
- Ba biểu đồ môi trường đọc `live_temperature`, `live_humidity`, `live_gas` theo cửa sổ thời gian của dashboard. Edge chỉ gửi số đo hợp lệ từ Arduino thật. Các khóa `history_*` từng nhập để chụp ảnh không được dùng cho biểu đồ trực tiếp.
- MQTT có thể xem bằng `journalctl -u annha-edge.service -f | grep -E 'ThingsBoard|FallDetection'`. API truy vấn telemetry dùng `/api/plugins/telemetry/DEVICE/<id>/values/timeseries`. Widget không điều khiển chức năng bất động.

## Hồi quy

```bash
PYTHONPATH="$PWD/fall_detect:$PWD" python -m unittest \
  fall_detect.tests.test_thingsboard \
  fall_detect.tests.test_group1_sensors \
  fall_detect.tests.test_group3_tracking_ptz \
  fall_detect.tests.test_camera_discovery
```
