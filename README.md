# NestJS MongoDB Authentication

API authentication production-oriented dùng NestJS 11, Mongoose, Passport, Google OAuth, access JWT ngắn hạn và refresh-token rotation.

## Kiến trúc và luồng xác thực

- `UsersService` sở hữu truy vấn và liên kết danh tính. User không có field `provider`: cùng một document có thể có cả `passwordHash` và `googleId`, nên tài khoản local có thể liên kết Google mà không mất phương thức đăng nhập cũ.
- `AuthService` xác thực, phát token và điều phối luồng; `SessionsService` băm/lưu/rotate/revoke refresh session.
- Local login qua Passport LocalStrategy. Mọi trường hợp email không tồn tại, sai mật khẩu hoặc tài khoản Google chưa đặt mật khẩu đều trả cùng lỗi 401.
- Google callback chỉ tự liên kết theo email đã được Google xác minh. Unique index trên email/googleId và xử lý riêng lỗi `11000` ngăn race tạo trùng. Không liên kết theo tên/avatar và không ghi đè mật khẩu/profile đã có.
- Access JWT (15 phút) đi trong JSON/Bearer header. Refresh JWT (7 ngày) nằm trong HttpOnly cookie và chỉ hash HMAC-SHA256 được lưu. HMAC phù hợp với token entropy cao và cho phép so sánh constant-time; bcrypt dành cho password entropy thấp.
- Khi rotate, session cũ được revoke và trỏ tới `replacedByTokenId`. Dùng lại token đã rotate sẽ revoke toàn bộ `familyId`.

MongoDB TTL chỉ dọn document theo lịch nền, không đúng chính xác thời điểm từng mili giây; API vẫn kiểm tra `expiresAt` trước khi chấp nhận token.

## Cài đặt và chạy

```bash
npm install
cp .env.example .env
docker compose up -d
npm run start:dev
```

API chạy tại `http://localhost:3000`, Swagger tại `http://localhost:3000/api/docs`.

Điền credential Google thật vào `.env`. Trong Google Cloud Console: tạo OAuth consent screen, tạo OAuth Client ID loại **Web application**, thêm authorized redirect URI chính xác `http://localhost:3000/auth/google/callback`, và thêm frontend origin nếu ứng dụng Google yêu cầu. Scope chỉ là `email` và `profile`.

## Cấu trúc

```text
src/
├── auth/       # controller, DTO, strategies, guards, token orchestration
├── users/      # users schema và persistence
├── sessions/   # refresh_sessions schema, rotation/reuse detection
├── common/     # filter, cookie/email/duration/Mongo utilities
├── config/     # typed namespaced config và Joi validation
├── app.module.ts
└── main.ts
```

## Ví dụ cURL

Đăng ký (lưu refresh cookie vào `cookies.txt`):

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":" User@Example.com ","password":"StrongPassword123!","firstName":"The","lastName":"Anh"}'
```

Đăng nhập và refresh:

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"user@example.com","password":"StrongPassword123!"}'

curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3000/auth/refresh
```

Lấy user hiện tại và logout:

```bash
curl http://localhost:3000/auth/me -H 'Authorization: Bearer ACCESS_TOKEN'
curl -i -b cookies.txt -X POST http://localhost:3000/auth/logout
```

Google login: mở `http://localhost:3000/auth/google`. Callback đặt cookie rồi redirect cố định tới `http://localhost:5173/auth/callback`; frontend gọi `POST /auth/refresh` với `credentials: 'include'` để lấy access token.

Response thành công:

```json
{"data":{"user":{"id":"6871234567890abcdef1234","email":"user@example.com","firstName":"The","lastName":"Anh","avatarUrl":null,"emailVerified":false,"status":"ACTIVE","createdAt":"2026-07-14T00:00:00.000Z"},"accessToken":"jwt-access-token","expiresIn":900}}
```

## Cookie, CORS và logout

Mặc định local dùng `SameSite=lax`, `Secure=false`. Production HTTPS phải dùng `COOKIE_SECURE=true`. Nếu frontend/backend thực sự cross-site, dùng `COOKIE_SAME_SITE=none` và bắt buộc `COOKIE_SECURE=true`. CORS chỉ cho `FRONTEND_URL` cụ thể và bật credentials; không dùng wildcard.

Logout revoke refresh session và xóa cookie cùng `path=/auth`. Access token không blacklist, nên có thể còn hiệu lực tối đa 15 phút; đây là trade-off giảm state/lookup trên mọi request. Hệ thống rủi ro cao có thể thêm token version hoặc deny-list.

## Test và kiểm tra

```bash
npm run build
npm run lint
npm test
```

Các test tập trung vào normalize/validation, duplicate-key guard, token hash/rotation/reuse và auth service. Với integration test MongoDB, nên dùng database test riêng hoặc container tạm thời.

## Security checklist

- Secrets khác nhau, tối thiểu 32 ký tự; env fail-fast và URI/secrets không được log.
- Password bcrypt, `select: false`, không trim/lowercase/log/serialize.
- Refresh token chỉ ở HttpOnly cookie; database chỉ giữ HMAC hash.
- Issuer, audience, expiry và token `type` đều được strategy kiểm tra.
- Helmet, strict DTO validation, CORS allowlist và throttling được bật toàn cục/route nhạy cảm.
- Google access token không được lưu hoặc dùng làm JWT nội bộ; token không xuất hiện trong URL.
- Partial unique index tránh nhiều `googleId=null`; TTL chỉ dùng dọn rác, không thay kiểm tra hạn.
- Auto-link email có rủi ro takeover nếu IdP không xác minh email; vì vậy chỉ link email Google verified, normalized exact match, không conflict googleId, cùng unique indexes.
