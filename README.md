# Dashboard Tuyển sinh – Tân Thời Đại

Trang tĩnh (gốc repo) chạy trên GitHub Pages: https://report.tanthoidai.edu.vn/

- Trang **không chứa số liệu**. Số chỉ trả về từ web app Apps Script "TTĐ Dashboard API"
  sau khi máy chủ kiểm tra đăng nhập Microsoft 365 (tài khoản @tanthoidai.edu.vn).
- Repo không chứa mật khẩu, khoá API hay số liệu. Client ID đăng nhập là thông tin công khai, do web app trả về.
- Mã máy chủ (Apps Script) nằm ở repo riêng tư `ttd-gas`, thư mục `gas/ttd-dashboard-api/`.
- GitHub Pages với gói miễn phí cần repo để **Public**.

## GitHub Pages
Settings › Pages › Source: Deploy from a branch › Branch `main`, thư mục `/ (root)`. Custom domain: report.tanthoidai.edu.vn (file CNAME).
Mỗi lần đẩy mã lên `main`, trang tự cập nhật sau khoảng 1 phút.

## Cấu hình
`config.js`: `apiUrl` = link `/exec` của web app Apps Script.
Đăng nhập Microsoft: Redirect URI (SPA) = `https://report.tanthoidai.edu.vn/auth.html`
Đăng nhập Google: tắt (TTĐ không còn dùng Google Workspace). Muốn bật lại: khai `GOOGLE_CLIENT_ID` trong Apps Script, nút Google tự hiện.
