# Kế hoạch triển khai Google Login cho Vite Frontend

## 1. Mục tiêu

Triển khai Google Login trong repo `vite-auth` theo luồng OAuth do backend quản lý:

```text
Frontend mở GET /auth/google
    → Backend redirect sang Google
    → Google redirect về backend /auth/google/callback
    → Backend xác thực/tạo user, tạo refresh session
    → Backend đặt refresh token trong HttpOnly cookie
    → Backend redirect về frontend /auth/callback
    → Frontend gọi POST /auth/refresh với credentials
    → Backend trả access token và thông tin user
```

Frontend không nhận Google authorization code, không lưu refresh token và không đọc token từ URL.

## 2. Cấu hình môi trường

Tạo `vite-auth/.env.example`:

```env
VITE_API_URL=http://localhost:3000
```

Tạo `vite-auth/.env` từ file mẫu.

Tạo `src/config.ts` để đọc và kiểm tra `VITE_API_URL`.

Yêu cầu:

- Không hard-code backend URL trong component.
- Báo lỗi rõ ràng khi thiếu `VITE_API_URL`.
- Chỉ đưa cấu hình public vào biến có prefix `VITE_`.

## 3. Khai báo kiểu dữ liệu authentication

Tạo:

```text
src/auth/auth.types.ts
```

Khai báo:

```ts
export interface AuthUser {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  avatarUrl: string | null
  emailVerified: boolean
  status: 'ACTIVE' | 'BLOCKED'
  createdAt: string
}

export interface AuthResponse {
  data: {
    user: AuthUser
    accessToken: string
    expiresIn: number
  }
}

export type AuthStatus =
  | 'loading'
  | 'anonymous'
  | 'authenticated'
  | 'error'
```

Không sử dụng `any`.

## 4. Tạo Auth API client

Tạo:

```text
src/auth/auth-api.ts
```

Triển khai các hàm:

```ts
loginWithGoogle(): void
refreshAuthentication(): Promise<AuthResponse>
logout(): Promise<void>
getCurrentUser(accessToken: string): Promise<UserResponse>
```

### Bắt đầu Google Login

Phải điều hướng toàn bộ browser:

```ts
window.location.assign(`${API_URL}/auth/google`)
```

Không bắt đầu Google OAuth bằng `fetch()`.

### Refresh và logout

Phải gửi cookie bằng:

```ts
fetch(url, {
  method: 'POST',
  credentials: 'include',
})
```

### Protected API

Gửi access token bằng:

```http
Authorization: Bearer <accessToken>
```

Không lưu access token hoặc refresh token vào `localStorage` hay `sessionStorage`.

## 5. Chống refresh trùng trong React StrictMode

`src/main.tsx` đang sử dụng `<StrictMode>`. Effect có thể chạy lại trong development và tạo hai request refresh.

Hai request cùng sử dụng một refresh token có thể kích hoạt reuse detection của backend và revoke toàn bộ token family.

Trong `auth-api.ts`, triển khai single-flight:

```ts
let refreshRequest: Promise<AuthResponse> | null = null

export function refreshAuthentication(): Promise<AuthResponse> {
  if (!refreshRequest) {
    refreshRequest = performRefresh().finally(() => {
      refreshRequest = null
    })
  }

  return refreshRequest
}
```

Mọi nơi trong ứng dụng phải dùng chung hàm này thay vì tự gọi `/auth/refresh`.

## 6. Tạo Auth Context

Tạo:

```text
src/auth/AuthContext.ts
src/auth/AuthProvider.tsx
src/auth/useAuth.ts
```

`AuthProvider` quản lý:

```ts
status
user
accessToken
loginWithGoogle
refreshSession
logout
```

Yêu cầu:

- Access token chỉ nằm trong React state/memory.
- Khi ứng dụng khởi động, thử gọi `/auth/refresh`.
- Refresh thành công: lưu user và access token.
- Refresh trả `401`: chuyển sang `anonymous`.
- Không hiển thị protected content trong khi trạng thái còn `loading`.
- Không để component tự quản lý các bản access token riêng biệt.

Thêm `<AuthProvider>` quanh `<App />` trong `src/main.tsx`.

## 7. Xử lý frontend callback

Backend redirect thành công về:

```text
http://localhost:5173/auth/callback
```

Repo hiện chưa có React Router, vì vậy có thể kiểm tra:

```ts
window.location.pathname === '/auth/callback'
```

Tại callback:

1. Hiển thị trạng thái `Đang hoàn tất đăng nhập...`.
2. Gọi `refreshAuthentication()`.
3. Browser tự gửi HttpOnly refresh cookie.
4. Lưu access token và user vào AuthContext.
5. Xóa callback path mà không reload:

```ts
window.history.replaceState({}, '', '/')
```

6. Hiển thị giao diện authenticated.

Không đọc `accessToken`, `refreshToken` hoặc Google code từ query string.

## 8. Tạo Google Login Button

Tạo:

```text
src/auth/GoogleLoginButton.tsx
```

Yêu cầu:

- Click gọi `loginWithGoogle()`.
- Disable button sau khi bắt đầu redirect.
- Hiển thị `Đang chuyển tới Google...`.
- Không dùng Google SDK phía frontend.
- Không mở popup trong phiên bản đầu tiên.

## 9. Cập nhật App

Sửa:

```text
src/App.tsx
```

Hiển thị theo trạng thái:

```text
loading       → Loading screen
anonymous     → GoogleLoginButton
authenticated → Avatar, email và logout button
error         → Thông báo lỗi và nút thử lại
```

Không đặt API/business logic trực tiếp trong `App.tsx`.

## 10. Tạo API client cho protected request

Tạo:

```text
src/api/api-client.ts
```

Luồng request:

1. Nhận access token hiện tại từ AuthContext/auth store.
2. Gắn Bearer token vào request.
3. Nếu API trả `401`, gọi single-flight refresh.
4. Lặp lại request ban đầu đúng một lần với token mới.
5. Nếu refresh thất bại, xóa auth state và chuyển về anonymous.

Ràng buộc:

- Không retry vô hạn.
- Không tự refresh khi request `/auth/refresh` trả `401`.
- Không refresh khi lỗi là `403`.
- Các request đồng thời phải dùng chung một refresh Promise.

## 11. Logout

Gọi:

```http
POST http://localhost:3000/auth/logout
credentials: include
```

Sau logout:

- Xóa access token khỏi memory.
- Xóa user khỏi AuthContext.
- Chuyển trạng thái thành `anonymous`.
- Không cố đọc hoặc tự xóa HttpOnly cookie bằng JavaScript.

Nếu backend trả `401` vì session đã hết, frontend vẫn nên xóa local auth state.

## 12. Cấu hình backend cần khớp

Local backend `.env`:

```env
FRONTEND_URL=http://localhost:5173
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
```

Google Cloud Console:

```text
Authorized redirect URI:
http://localhost:3000/auth/google/callback
```

Không cấu hình frontend callback làm Google redirect URI:

```text
http://localhost:5173/auth/callback
```

Google redirect về backend; backend mới redirect tiếp về frontend.

## 13. Test cần triển khai

### Google Login

- Click button điều hướng đúng `${VITE_API_URL}/auth/google`.
- Không gọi Google login bằng AJAX.
- Button được disable trong lúc redirect.

### Callback

- `/auth/callback` gọi refresh với `credentials: 'include'`.
- Refresh thành công lưu user và access token.
- Callback xóa path khỏi URL sau khi thành công.
- Callback không đọc token từ query string.
- Refresh thất bại chuyển về anonymous/error.

### Refresh

- Hai lời gọi refresh đồng thời chỉ tạo một HTTP request.
- Refresh thành công cập nhật access token.
- Refresh `401` xóa auth state.
- Không tạo vòng lặp refresh vô hạn.

### Protected API

- Request gắn đúng Bearer token.
- API `401` refresh rồi retry đúng một lần.
- API `403` không tự refresh.

### Logout

- Logout gửi `credentials: 'include'`.
- Logout xóa user/access token khỏi memory.
- Logout thất bại vẫn có thể reset local auth state.

## 14. Kiểm tra thủ công

1. Khởi động MongoDB.
2. Khởi động backend tại `http://localhost:3000`.
3. Khởi động Vite tại `http://localhost:5173`.
4. Click `Tiếp tục với Google`.
5. Hoàn thành đăng nhập Google.
6. Xác nhận Google redirect về backend callback.
7. Xác nhận backend redirect về frontend `/auth/callback`.
8. Xác nhận frontend gọi `POST /auth/refresh`.
9. Xác nhận response chứa access token và user.
10. Xác nhận URL không chứa token.
11. Xác nhận `localStorage` và `sessionStorage` không chứa token.
12. Xác nhận refresh cookie có thuộc tính `HttpOnly`.
13. Reload trang và xác nhận phiên được khôi phục.
14. Gọi protected API và xác nhận Bearer token được gửi.
15. Logout và xác nhận không thể refresh lại bằng session cũ.

## 15. Kiểm chứng code

Chạy trong repo `vite-auth`:

```bash
npm run lint
npm run build
```

Nếu bổ sung test framework, chạy toàn bộ unit/component test trước khi bàn giao.

## 16. Tiêu chí hoàn thành

- Google Login hoạt động end-to-end.
- Refresh token chỉ tồn tại trong HttpOnly cookie.
- Access token chỉ nằm trong memory.
- Không có token trong URL hoặc browser storage.
- Reload trang khôi phục được session.
- React StrictMode không tạo refresh request trùng.
- Protected request có Bearer token và retry tối đa một lần.
- Logout xóa cả backend session và frontend auth state.
- Lint và build thành công.

## 17. Lưu ý backend trước production

Backend hiện cần bổ sung và kiểm tra OAuth `state` để chống login-CSRF. Đây là thay đổi backend, không nên tự mô phỏng hoặc thay thế bằng logic frontend.
