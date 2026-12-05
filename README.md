# Hạt Việt Food

Ứng dụng React quản lý danh sách công nhân và ghi nhận giờ vào ca, tan ca bằng Firebase Realtime Database.

## Chạy ứng dụng

```sh
npm install
npm run dev
```

Ứng dụng đã có sẵn cấu hình Firebase Web của dự án trong `src/firebase.js`, vì vậy chạy local hoặc deploy Netlify không cần tạo biến môi trường Firebase. Nếu muốn ghi đè cấu hình khi phát triển, có thể dùng `.env.local` và không đưa file này lên Git. Cấu hình Firebase Web được gửi tới trình duyệt; không đặt khóa tài khoản dịch vụ Firebase Admin trong ứng dụng.

## Firebase Realtime Database

Ứng dụng đọc và ghi hai nhánh:

- `workers/{workerId}`: họ tên, mã công nhân, bộ phận, mức lương (`salaryAmount`), hình thức tính lương (`salaryType`: `monthly` hoặc `daily`) và thời điểm tạo.
- `attendance/{YYYY-MM-DD}/{workerId}`: mã công nhân, thứ trong tuần, giờ vào, giờ ra, số ngày công (`workDays`), tổng tiền tăng ca trong ngày (`overtimeAmount`), trạng thái nghỉ tùy chọn (`leaveStatus: "leave"`), ghi chú nghỉ tùy chọn (`leaveNote`) và thời điểm cập nhật.

Hồ sơ công nhân có thể thêm, sửa hoặc xóa. Xóa yêu cầu xác nhận và sẽ xóa vĩnh viễn hồ sơ cùng tất cả bản ghi chấm công của công nhân đó. Để xóa lịch sử theo ngày, tài khoản quản trị cần quyền đọc nhánh `attendance` và quyền ghi các bản ghi bị xóa; nếu thiếu quyền, thao tác sẽ báo lỗi và không thực hiện cập nhật.

Cần tạo Realtime Database cho dự án Firebase và cấu hình quy tắc truy cập phù hợp trước khi ghi dữ liệu. Không bật quyền đọc/ghi công khai trên dữ liệu chấm công; hãy cấu hình Firebase Authentication và quy tắc bảo mật trước khi đưa ứng dụng vào sử dụng thực tế. Lỗi quyền truy cập sẽ hiển thị trong ứng dụng.

## Đưa giao diện lên hosting miễn phí

Firebase Hosting phục vụ giao diện React tĩnh; nó không tự chạy lịch chấm công. Cấu hình trong `firebase.json` dùng thư mục `dist` và hỗ trợ các đường dẫn của ứng dụng.

Từ thư mục dự án chạy:

```sh
npm run build
firebase login
firebase use chamcongtud
firebase deploy --only hosting
```

Nếu chưa có Firebase CLI, cài một lần bằng `npm install -g firebase-tools`. Sau khi triển khai, Firebase sẽ hiển thị địa chỉ hosting dạng `https://chamcongtud.web.app`.

### Netlify

Kết nối repository GitHub với Netlify và chọn nhánh `main`. Tệp `netlify.toml` tự đặt lệnh build `npm run build` và thư mục xuất bản `dist`; không cần nhập biến Firebase trong Netlify. Sau lần kết nối đầu tiên, mỗi lần cập nhật nhánh đã chọn, Netlify sẽ tự build và deploy lại. Netlify chỉ host giao diện; lịch chấm công vẫn chạy riêng bằng GitHub Actions.

## Tự động chấm công

GitHub Actions chạy lịch vào 00:00 và 10:00 UTC (tương ứng 07:00 và 17:00 giờ Việt Nam), từ Thứ 2 đến Thứ 7. Workflow gọi `functions/run-auto-attendance.js`, dùng Firebase Admin SDK để ghi giờ vào 07:00, giờ ra 17:00 và đánh dấu `workDays: 1`; Chủ nhật không tạo chấm công. Lịch GitHub Actions có thể khởi chạy trễ, nên không đảm bảo đúng từng phút. Việc ghi công chạy độc lập với trang web và không cần triển khai Cloud Function.

Nút **Chấm công thủ công** cho phép chọn một hoặc nhiều công nhân cùng lúc rồi bấm **Vào ca** hoặc **Ra ca**. Hệ thống ghi thời điểm thực tế lúc bấm theo ngày đang chọn; không ghi đè giờ đã có. Chỉ có thể ra ca sau khi đã ghi giờ vào. Ngày đã qua có thể được chọn để bổ sung thủ công; Chủ nhật và ngày tương lai không cho chấm.

Để bật lịch:

1. Đưa dự án lên GitHub và bảo đảm workflow `.github/workflows/auto-attendance.yml` nằm trên nhánh mặc định.
2. Trong Firebase Console của dự án `chamcongtud`, mở **Project settings → Service accounts** và tạo khóa riêng cho Firebase Admin SDK. Khóa này có quyền quản trị: không commit khóa vào mã nguồn và không gửi qua chat.
3. Trong GitHub, mở **Settings → Secrets and variables → Actions → New repository secret**. Thêm:
   - `FIREBASE_SERVICE_ACCOUNT`: toàn bộ nội dung JSON của khóa tài khoản dịch vụ.
   - `FIREBASE_DATABASE_URL`: URL Realtime Database của dự án.
4. Vào tab **Actions** của repository để kiểm tra các lần chạy sau khi workflow được đưa lên nhánh mặc định.

Lịch sử dụng giờ UTC cố định, tương ứng giờ Việt Nam. GitHub Actions miễn phí có giới hạn sử dụng và lịch có thể trễ; trang web chỉ được host tĩnh thì không tự chạy tác vụ nền. Không cần bật gói Blaze hay triển khai Cloud Function cho cách này.

Tại trang chấm công, quản trị viên có thể chọn ngày và công nhân rồi cộng thêm tiền tăng ca. Mỗi lần nhập được cộng dồn vào `overtimeAmount` của đúng công nhân/ngày bằng transaction để tránh ghi đè khi có cập nhật đồng thời.

## Tính lương và xuất Excel

Trang **Tính lương** tổng hợp hồ sơ lương và chấm công theo tháng. Lương tháng được chia theo số ngày làm Thứ 2–Thứ 7 trong tháng rồi nhân với số ngày công đã chấm; lương ngày được nhân với ngày công. Tiền tăng ca trong từng ngày được cộng riêng vào lương cơ bản. Chủ nhật không tính vào ngày làm tiêu chuẩn; khoản tăng ca đã nhập vào Chủ nhật vẫn được tính.

Trong bảng chi tiết từng ngày, nút ba chấm mở phần đánh dấu hoặc sửa ngày nghỉ và ghi chú. Ngày được đánh dấu nghỉ sẽ tô màu, không tính ngày công/lương cơ bản; khoản tăng ca đã ghi nhận vẫn được giữ. Có thể bỏ đánh dấu nghỉ để khôi phục tính lương theo dữ liệu chấm công.

Nút **Xuất Excel** tải tệp `.xlsx` có hai trang tính: **Tổng hợp** theo công nhân và **Chi tiết ngày** theo từng ngày trong tháng, gồm lương cơ bản, tăng ca và tổng phải trả.

Sau khi chỉnh logic lịch, chạy kiểm tra bằng `npm --prefix functions test`.

## Kiểm tra

```sh
npm run lint
npm run build
```
# chamconghatviet
