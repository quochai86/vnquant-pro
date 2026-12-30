# HANDOFF — VNQuant Pro & VNQuant LIVE

Tài liệu bàn giao dự án để tiếp tục phát triển trên tài khoản Antigravity mới.

---

## 1. Trạng thái hiện tại (25/12/2026)

Dự án đã hoàn thiện và chạy ổn định **2 phiên bản song song** trên Cloud Run (`asia-south1`):

- **Bản chính (EOD Live Paper Trade & Backtest 2 năm)**: `https://vnquant-demo.cloud.run/` (`index.html`, `src/main.js`, `src/engine.js`)
- **Bản song song (LIVE Intraday Real-Time theo sổ lệnh)**: `https://vnquant-demo.cloud.run/live` (`live.html`, `src/live.js`, `src/intraday-engine.js`)
- **Lưu trữ**: Firebase Auth (Google Sign-In) + Firestore Enterprise (`vnquant-db`, 6 collections: `portfolios`, `trades`, `dailyLogs`, `intradayPortfolios`, `intradayTrades`, `intradaySnapshots`).
- **Quy tắc bảo mật**: `firestore.rules` đã được kiểm toán độc lập đạt **5/5** và lint sạch bằng `npx eslint firestore.rules`.

---

## 2. Nguồn dữ liệu HOSE thật (quan trọng!)

Backend `server.js` chỉ dùng **100% dữ liệu thật**, không có chế độ offline/giả lập:

- **Lịch sử & giá EOD (`api-finfo.vndirect.com.vn`)**:
  - `GET /api/market-history?days=60|120|180|240|480` → lấy từ `api-finfo.vndirect.com.vn/v4/stock_prices` và `v4/vnmarket_prices` (đã tối ưu pool concurrency 18, cache 30 phút, dedup request đồng thời, warm-up khi khởi động).
  - `GET /api/market-live` → chia 2 batch × 18 mã + `VNINDEX`, cache 15 giây.
  - **Không dùng `dchart-api.vndirect.com.vn`** vì bị trả `HTTP 406` từ Cloud Run.
- **Sổ lệnh Real-Time 3 bước giá (`bgapidatafeed.vps.com.vn`)**:
  - `GET /api/intraday-live` → lấy sổ lệnh `g1–g3` (Bid 1–3), `g4–g6` (Ask 1–3), `avePrice` (VWAP), `lot`/`lastVolume`, khối ngoại `fBVol`/`fSVolume` từ VPS (cache 4 giây), kèm `VNINDEX` độ rộng từ VNDirect; tự động fallback về VNDirect nếu VPS tạm lỗi.
- **Cache HTTP**: luôn trả `Cache-Control: no-store, no-cache, must-revalidate` cho `index.html` và `live.html`, còn `/assets/*` dùng `maxAge: '1y', immutable: true`.

---

## 3. Ràng buộc thiết kế & kinh doanh cần giữ nguyên

- **Không thêm lại chế độ offline / dữ liệu giả**.
- **Rổ 36 mã HOSE / 12 ngành** khai báo đồng bộ ở cả `server.js` (`SYMBOLS`) và `src/engine.js` (`STOCK_UNIVERSE`).
- **Luật HOSE**: lô 100 cp, thanh toán T+2.5, trần/sàn ±7%, phí 0,15%/chiều, thuế bán 0,1%.
- **Bot v2 (EOD)**: `0%` mua mới khi Downtrend, bộ lọc độ rộng (`breadth20`/`breadth50`), `absRet20 > 1.5%`, chống mua đuổi (`<= 1.075 * MA20`, `chgPct <= 4.8%`), cooldown 8 phiên sau cắt lỗ, giữ guard `h.entryTag !== 'BOUNCE'`.
- **Lãi tiền mặt nhàn rỗi (`cashYieldPct`)**: mặc định `4.0%/năm`, cộng theo từng phiên `cash * (rate/100) / 250`.
- **Firestore rules**: luôn ràng buộc deterministic document ID (`${uid}_t_${seqId}`, `${uid}_d_${day}`, `${uid}_it_${seqId}`, `${uid}_is_${seq}`) và kiểm tra `is int` cho mọi trường số nguyên (`dayIndex`, `seqId`, `day`, `seq`, `qty` trước `% 100`, `tradesCount`, `maxPositions`, `minBuyScore`, `scanIntervalSec`).

---

## 4. Kết quả Backtest thật đã kiểm chứng (36 mã · vốn 500tr · Đa nhân tố)

Dữ liệu đóng cửa tới `24/12/2026`:

| Giai đoạn | VN-Index | Gửi NH 5,5%/năm | Bot (lãi tiền mặt 0%) | Bot (lãi tiền mặt 4%/năm) | Max DD |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 6 tháng (`03/07/2026 → 24/12/2026`) | `-15,63%` | `+2,60%` | `490,59 tr (-1,88%)` | `498,47 tr (-0,31%)` | `-3,02%` |
| 1 năm (`06/01/2026 → 24/12/2026`) | `-13,50%` | `+5,27%` | `522,22 tr (+4,44%)` | `537,89 tr (+7,58%)` | `-4,91%` |
| 2 năm (`16/01/2025 → 24/12/2026`) | `+26,46%` | `+10,83%` | `595,13 tr (+19,03%)` | `625,86 tr (+25,17%)` | `-11,13%` |

---

## 5. Lưu ý khi tiếp tục trên tài khoản Google / Antigravity mới

1. **Repo & code**: Đã nằm trọn trên GitHub (`vnquant-pro`). Trên nick Antigravity mới → `Create Project` → `+ Add Resource` → `GitHub` → gắn repo này.
2. **Triển khai Google Cloud / Firebase**:
   - File `firebase-applet-config.json` và `.firebaserc` hiện trỏ tới project cũ của tài khoản trước.
   - Nếu deploy mới trên **tài khoản Google Cloud mới**:
     1. Kết nối plugin `Google Cloud: Antigravity Apps` trên nick mới.
     2. Tạo project/Firestore DB mới, cập nhật `firebase-applet-config.json` và `.firebaserc` theo config mới.
     3. Kiểm toán & release `firestore.rules` lên DB mới.
     4. Deploy Cloud Run (với Node.js 22, không cần Dockerfile) và thêm domain mới vào danh sách Authorized Domains của Firebase Auth.
3. **Dữ liệu tài khoản demo cũ**: Mỗi người dùng đăng nhập Google có dữ liệu riêng theo Firebase UID. Trước khi bỏ tài khoản cũ trên web, hãy bấm **Xuất CSV** ở cả 2 bản (`/` và `/live`) để sao lưu lịch sử lệnh.
4. **Hạn chế hiện tại & ý tưởng phát triển tiếp**:
   - Auto-Bot bản `/live` hiện chạy trên trình duyệt khi mở tab (mỗi `15s/30s/1p/5p`). Nếu muốn Bot tự chạy kể cả khi tắt máy tính, có thể bổ sung worker phía server / Cloud Scheduler.
   - Có thể bổ sung biểu đồ nến intraday 1m/5m, cảnh báo Telegram khi Bot khớp lệnh, hoặc so sánh thêm nhiều chiến lược trên Backtest 2 năm.

---

## 6. Prompt gợi ý để mở đầu ở nick mới

> Đọc `README.md` và `HANDOFF.md` trong repo `vnquant-pro` để nắm toàn bộ bối cảnh dự án (bản EOD `/` và bản LIVE Real-Time `/live`, 36 mã HOSE, Firestore 6 collections). Kiểm tra build (`npm run build && node --check server.js && npx eslint firestore.rules`) rồi sẵn sàng làm tiếp theo yêu cầu mới của anh.
