# Dashboard Tuyển sinh – Tân Thời Đại

Trang tĩnh (thư mục `docs/`) chạy trên GitHub Pages: https://chiennv2311.github.io/report-with-m365/

- Trang **không chứa số liệu**. Số chỉ trả về từ web app Apps Script "TTĐ Dashboard API"
  sau khi máy chủ kiểm tra đăng nhập (Microsoft 365 hoặc Google thuộc tanthoidai.edu.vn).
- Repo không chứa mật khẩu, khoá API hay số liệu. Client ID đăng nhập là thông tin công khai, do web app trả về.
- Mã máy chủ (Apps Script) nằm ở repo riêng tư `ttd-gas`, thư mục `gas/ttd-dashboard-api/`.
- GitHub Pages với gói miễn phí cần repo để **Public**.

## GitHub Pages
Settings › Pages › Source: Deploy from a branch › Branch `main`, thư mục `/docs`.
Mỗi lần đẩy mã lên `main`, trang tự cập nhật sau khoảng 1 phút.

## Cấu hình
`docs/config.js`: `apiUrl` = link `/exec` của web app Apps Script.
Đăng nhập Microsoft: Redirect URI (SPA) = `https://chiennv2311.github.io/report-with-m365/auth.html`
Đăng nhập Google: Authorized JavaScript origin = `https://chiennv2311.github.io`
