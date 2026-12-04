# Thiết lập thông báo Android

Trạng thái hiện tại: cảnh báo nhận được qua WebSocket khi app đang mở đã có thông báo Android với tên AnNhà, biểu tượng ngôi nhà, âm thanh/rung và chạm để mở đúng sự kiện. Hệ thống Android quyết định cách trình bày thông báo; người dùng có thể điều chỉnh âm thanh và nội dung trên màn hình khóa trong cài đặt điện thoại.

Vào **Thêm → Thông báo an toàn → Thông báo trên điện thoại** để bật quyền hoặc **Gửi thử thông báo**. Chỉ thông báo sự kiện bất thường đang mở, mức cảnh báo/nguy hiểm, trong nhà đang chọn. Các bản cập nhật lặp không phát lại; tăng lên mức nguy hiểm hoặc mở lại sau khi đã xử lý sẽ được thông báo tiếp.

**Chưa có thông báo đẩy khi app ở nền hoặc đã đóng.** Làm các bước Firebase bên dưới để chuẩn bị phần này; không cần Firebase cho nút Gửi thử hoặc cảnh báo khi app đang mở.

## Chuẩn bị Firebase

1. Mở [Firebase Console](https://console.firebase.google.com/), chọn **Create a project / Tạo dự án**, đặt tên **AnNhà**. Google Analytics không bắt buộc cho thông báo.
2. Trong **Project overview / Tổng quan dự án**, bấm biểu tượng **Android** (hoặc Add app). Nhập Android package **`vn.annha.mobile`**, tên hiển thị **AnNhà**. SHA-1 không cần cho bước cấu hình thông báo này.
3. Tải file cấu hình Android **`google-services.json`**, đặt tại `mobile/google-services.json`.
4. Mở biểu tượng bánh răng → **Project settings → Cloud Messaging**, kiểm tra **Firebase Cloud Messaging API (V1)** được bật. Sau đó vào **Service accounts → Generate new private key**, tải khóa JSON dùng để gửi FCM V1. Đây là file khác với `google-services.json`; giữ ngoài repo và không gửi nội dung vào chat.

Tham khảo: [đăng ký Android trong Firebase](https://firebase.google.com/docs/android/setup), [cấu hình FCM V1 cho Expo](https://docs.expo.dev/push-notifications/fcm-credentials/).

## Liên kết Expo

Chạy từ `mobile/` khi đã có tài khoản Expo:

```bash
npx eas-cli login
npx eas-cli init
npx eas-cli credentials --platform android
```

Trong mục credentials, chọn Google Service Account → Push Notifications (FCM V1) và tải private key lên Expo. Lưu lại Expo project ID được tạo khi liên kết dự án.

## Công việc tích hợp còn lại sau khi có cấu hình

- `expo-notifications`, biểu tượng, notification channel và xin quyền đã tích hợp.
- Sau khi đặt `mobile/google-services.json`, thêm `android.googleServicesFile: "./google-services.json"` vào `app.config.js`, cấu hình `extra.eas.projectId` từ dự án Expo và lấy Expo push token theo project ID.
- Backend lưu token theo tài khoản/điện thoại sau xác thực; kiểm tra quyền xem camera khi gửi, xử lý logout/thu hồi quyền, token hết hạn và biên nhận gửi.
- Gửi thông báo qua Expo/FCM khi có sự kiện; chạm thông báo mở đúng sự kiện trong app.
- Build và cài APK mới. Thử ở foreground, background và màn hình khóa; kiểm tra âm thanh/quyền Android và giới hạn pin của điện thoại.

Không chỉ thêm `google-services.json` rồi xem như thông báo đã hoạt động. Cần hoàn tất cả luồng app → backend → FCM và thử trên thiết bị. [Hướng dẫn tích hợp Expo](https://docs.expo.dev/push-notifications/push-notifications-setup/).

App có thể dùng backend LAN để đăng ký token; backend cần Internet để gửi qua dịch vụ push và điện thoại cần Internet để nhận. Private key FCM không được đóng gói trong APK hoặc đặt vào biến `EXPO_PUBLIC_*`.

## Khi đã tải file cấu hình

Báo đã đặt `mobile/google-services.json` và đã liên kết Expo project. Không dán private key vào chat. Lúc đó mới hoàn tất đăng ký push token, API backend và gửi cảnh báo FCM, build lại APK và thử cảnh báo thật khi app ở nền. Không cần cài SDK Firebase thủ công theo các bước Gradle mẫu trong Console; dự án Expo sẽ cấu hình qua plugin/prebuild.

Thông báo thử hiện tại là thông báo cục bộ. Bản sửa bổ sung đối chiếu danh sách sự kiện đang mở mỗi 10 giây khi app hoạt động, khi khởi động và khi trở lại foreground, để nhận bù cảnh báo bị lỡ qua WebSocket. Dùng chung bộ chống trùng đã lưu; không tạo thông báo lặp mỗi lần đối chiếu. Đây chưa phải FCM và không nhận cảnh báo mới khi app bị đóng.

Android quyết định giao diện thẻ nổi và màn hình khóa. Sau khi tích hợp push, cần bật quyền hiển thị nổi/màn hình khóa, âm thanh cho kênh Cảnh báo an toàn AnNhà. Force stop/Buộc dừng có thể chặn nhận thông báo cho đến khi mở lại app; không cam kết hiển thị trong trạng thái này.
