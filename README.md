# VNQuant Pro & VNQuant LIVE

Ứng dụng web giao dịch chứng khoán Việt Nam (sàn **HOSE**) tự động hóa bằng thuật toán định lượng, chạy **100% dữ liệu thật** với **2 phiên bản độc lập chạy song song** (mỗi tài khoản vốn mặc định **500.000.000 VNĐ**):

1. **Bản EOD & Backtest Lịch Sử (`/`)** — Giao dịch giấy hằng ngày cuối phiên (Live Paper Trade Daily) và Backtest dữ liệu thật từ **60 → 480 phiên (2 năm: 2025–2026)**.
2. **Bản LIVE Trong Ngày (`/live`)** — Quét sổ lệnh thực tế **3 bước giá (`Bid 1–3` / `Ask 1–3`)** mỗi 5 giây trong phiên HOSE (`9:00–11:30` & `13:00–14:45`, UTC+7), tự động khớp mua theo **Bán 1**, bán theo **Mua 1**, tính áp lực mua chủ động **OBI (%)**, **VWAP**, và dòng tiền **Khối ngoại**.

---

## Tính năng chính

- **Rổ 36 cổ phiếu HOSE đa ngành (12 nhóm ngành)**:
  - Ngân hàng: `VCB, TCB, MBB, CTG, ACB, STB, BID`
  - Chứng khoán: `SSI, VND, VCI`
  - Công nghệ: `FPT, CMG`
  - Bán lẻ: `MWG, FRT, PNJ`
  - Thép: `HPG, HSG, NKG`
  - BĐS: `VHM, DXG, KDH`
  - Khu công nghiệp: `KBC, SZC, GVR`
  - Dầu khí: `GAS, PVD, PLX`
  - Điện & Nước: `POW, REE, PC1`
  - Hóa chất: `DGC, DCM`
  - Cảng & Vận tải: `GMD, HAH`
  - Tiêu dùng & Xuất khẩu: `VNM, VHC`
- **Chuẩn luật giao dịch HOSE**: lô 100 cổ phiếu, thanh toán **T+2.5** (bản `/live` có tùy chọn tắt để test T+0), bước giá HOSE, biên độ trần/sàn ±7%, phí môi giới 0,15%/chiều, thuế bán 0,1%.
- **Lãi suất tiền mặt nhàn rỗi (`cashYieldPct`, mặc định `4,0%/năm`)**: tự động tích lũy khi Bot đứng ngoài giữ tiền mặt trong thị trường giảm (chỉnh `0–15%`).
- **Luật bảo toàn vốn v2**: lọc xu hướng VN-Index + độ rộng thị trường (`0%` mua mới trong Downtrend), chống mua đuổi, cooldown sau cắt lỗ.
- **Đăng nhập Google & lưu trữ đám mây (Firebase Auth + Firestore)** — dữ liệu mỗi người dùng tách biệt theo `uid` và được kiểm toán bảo mật bằng `firestore.rules`.

---

## Cấu trúc mã nguồn

```text
├── index.html                  # Trang chính: EOD Live Paper Trade & Backtest 2 năm (/)
├── live.html                   # Trang song song: Intraday Live Real-Time (/live)
├── server.js                   # Express server + proxy dữ liệu thật VNDirect & VPS
├── vite.config.js              # Cấu hình Vite multi-page build (index.html + live.html)
├── package.json                # Dependencies & scripts
├── firestore.rules             # Quy tắc bảo mật Firestore cho cả 6 collections
├── firebase-blueprint.json     # Schema dữ liệu Firestore
├── firebase-applet-config.json # Cấu hình Firebase Web Client (thay khi deploy project mới)
├── eslint.config.js            # ESLint kiểm tra firestore.rules
└── src/
    ├── engine.js               # Lõi định lượng EOD + Backtest 36 mã & lãi tiền nhàn rỗi
    ├── intraday-engine.js      # Lõi giao dịch Real-Time theo sổ lệnh 3 bước giá
    ├── main.js                 # Controller giao diện bản EOD (/)
    ├── live.js                 # Controller giao diện bản LIVE (/live)
    ├── firebase.js             # Firebase Auth & Firestore helpers cho 2 tài khoản song song
    └── styles.css              # Giao diện chung (Dark/Light, bảng điện, sổ lệnh, radar)
```

---

## Chạy cục bộ (Local Development)

```bash
npm install
npm run build
npm start
```

Mở trình duyệt:
- Bản EOD & Backtest: `http://localhost:8080/`
- Bản LIVE Trong Ngày: `http://localhost:8080/live`

Kiểm tra cú pháp server và lint quy tắc Firestore:

```bash
node --check server.js
npx eslint firestore.rules
```

---

## Tài liệu bàn giao

Xem chi tiết kiến trúc, nguồn API thật, kết quả backtest thực tế và hướng dẫn triển khai tiếp trên tài khoản mới trong [HANDOFF.md](./HANDOFF.md).
