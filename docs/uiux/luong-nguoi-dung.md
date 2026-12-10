# Mục 8. Luồng người dùng (8.1 đến 8.12)

Tách từ CLAUDE.md để giảm kích thước. Chỗ nào ghi "Mục 8.x" thì xem tệp này.

Các luồng dưới đây theo prototype `[FIGMA]` (bảng flow của từng page: Khách hàng 45, Tác nghiệp 35, Quản trị 29, Quản trị hệ thống 10, Quản trị chính sách 4) và use case `[REPORT]`.

### 8.1. Đặt xe trực tuyến và đặt cọc (UC-04, UC-05, UC-06)

```mermaid
flowchart TD
  A[KH-00 Trang chủ] --> B[KH-04 Tìm xe]
  B -->|không có kết quả| B2[KH-04b]
  B --> C[KH-05 Chi tiết mẫu xe]
  C -->|chưa đăng nhập| L[KH-02 Đăng nhập] --> C
  C --> D[KH-06 Xác nhận đặt xe]
  D -->|giá đổi| D2[KH-06b] --> E
  D --> E[KH-07a Đang xử lý]
  E -->|CONFIRMED| F[KH-07b Đã giữ chỗ]
  E -->|PENDING_APPROVAL| G[KH-07c Chờ cơ sở xác nhận]
  E -->|REJECTED hết xe| H[KH-07d Mẫu tương tự] --> D
  F --> I[KH-08a Hợp đồng]
  I -->|Quay lại| D
  I --> J[KH-08b Đã đồng ý] --> K[KH-08c Sang VNPay] --> M[KH-08d Chờ kết quả]
  M -->|IPN thành công| N[KH-08e Đặt cọc thành công] --> O[KH-09b Đơn của tôi]
  M -->|thất bại| P[KH-08f] --> K
  M -->|chưa có IPN| Q[KH-08g Đang đối soát]
  I -->|hết P phút| R[KH-08h Hết giữ chỗ] --> B
  G -->|ROM duyệt QT-02| I
```

### 8.2. Hủy và gia hạn (UC-07, UC-08)

```mermaid
flowchart LR
  A[KH-09 / KH-10] -->|chưa cọc| B[OV-cancel-unpaid] --> C[KH-11e]
  A -->|đã cọc, trước nhận xe| D[OV-cancel-held] --> E[KH-11d]
  A -->|đã nhận xe| F[OV-cancel-blocked]
  A -->|đang thuê| G[KH-12a Gia hạn]
  G -->|quá hạn| G2[KH-12b]
  G -->|giấy tờ xe| G3[KH-12c]
  G -->|trùng đơn kế| G4[KH-12d] --> H
  G -->|vừa bị giữ| G5[KH-12e] --> H
  G --> H[KH-12f Thành công]
```

### 8.3. Giao xe tại chi nhánh (UC-12, UC-14)

```mermaid
flowchart TD
  A[TN-01 Việc hôm nay] --> B[TN-04a Chi tiết đơn]
  B --> C[TN-19a Kiểm tra trước giao]
  C -->|chưa đạt| C2[TN-19b]
  C2 -->|hợp đồng chưa chấp nhận| C3[TN-19c] --> T
  C2 -->|cọc chưa giữ| T[TN-07a Thu tiền] --> T2[TN-07c] --> C
  C --> D[TN-06a Giấy tờ]
  D -->|không đạt| D2[TN-06b]
  D --> E[TN-12a Biên bản bàn giao]
  E -->|ngoại tuyến| E2[TN-12d]
  E --> F[TN-03a Khách xác nhận]
  F -->|đồng ý| G[TN-03c Đã bàn giao, đơn IN_PROGRESS]
  F -->|không đồng ý| H[TN-03d]
  H -->|chỉnh lại| E
  H -->|báo quản lý| I[TN-03e]
```

### 8.4. Nhận lại xe, đối chiếu, quyết toán, quay vòng (UC-13, UC-15)

```mermaid
flowchart TD
  A[TN-04b/c] --> B[TN-08a Nhận lại]
  B --> C[TN-12b/c Biên bản nhận lại]
  C --> D[TN-03b Khách xác nhận]
  D -->|không đồng ý| D2[TN-03f] --> D3[TN-03g] --> Q[QT-23a ROM xác nhận]
  D -->|đồng ý| E[TN-13 Kết quả đối chiếu]
  E -->|có hư hỏng| S[TN-17a Sự cố]
  E --> F[TN-08b Quyết toán cọc]
  F -->|đủ| G[TN-08c Chờ hoàn tiền]
  F -->|thiếu| H[TN-08d] --> I[TN-07d] --> I2[TN-07e]
  G --> J[TN-14 Kiểm tra sẵn sàng]
  J -->|C1 không đạt| J1[Vệ sinh / bảo dưỡng]
  J -->|C4, C5 chờ ROM| J2[TN-14b]
  J -->|đạt| K[TN-14c Xe AVAILABLE]
```

### 8.5. Sự cố từ ghi nhận đến khiếu nại (UC-16, UC-20, UC-09)

```mermaid
sequenceDiagram
  participant KH as Khách (KH-16)
  participant TN as NVVH (TN-16/17)
  participant SYS as Hệ thống, RP-01
  participant QT as ROM (QT-06/07)
  KH->>SYS: Gửi sự cố
  TN->>SYS: hoặc ghi nhận sự cố
  SYS-->>TN: Sự cố cần xác minh, hạn V giờ (TN-01)
  TN->>SYS: Xác minh đủ căn cứ (I02)
  SYS-->>SYS: Mức nền theo luật + đề xuất AI (chờ tối đa thời hạn RP-01)
  SYS-->>QT: Mục mới trong Hộp thư quyết định
  QT->>SYS: Phê duyệt / điều chỉnh / từ chối, sửa thông báo khách (I04)
  SYS-->>TN: Phương án cần thực hiện (TN-17d)
  TN->>SYS: Hoàn tất (TN-17e)
  SYS-->>KH: Kết quả sự cố (KH-13a)
  alt trong K ngày
    KH->>SYS: Khiếu nại (I05)
    SYS-->>QT: QT-07a
    QT->>SYS: Quyết định (I06)
    SYS-->>KH: KH-13f
  else chấp nhận hoặc hết hạn
    KH->>SYS: Chấp nhận (I07) / KH-13g
  end
```

### 8.6. Bàn giao ca (UC-18, UC-23)

```mermaid
flowchart LR
  A[TN-00b] --> B[TN-09a Bàn giao ca]
  B -->|chưa đồng bộ| B2[TN-09b] --> OV[OV-sync] --> C
  B --> C[TN-09c Đã gửi]
  C --> D[TN-00a ca sau] --> E[TN-10a Tiếp nhận]
  E -->|khớp| F[TN-10d] --> G[TN-00b]
  E -->|chênh lệch| H[TN-10b] --> I[TN-10c] --> J[QT-05a ROM] --> K[QT-05b]
  C -->|quá T phút| L[QT-13a ROM chỉ định] --> M[QT-13b]
```

### 8.7. Đơn chờ duyệt (UC-19)

```mermaid
flowchart LR
  A[QT-01] --> B[QT-02a]
  B -->|hết xe trống| B2[QT-02b]
  B -->|Duyệt| C[Đơn CONFIRMED, khách nhận thông báo, KH-08a]
  B -->|Từ chối| D[OV-reject] --> E[Đơn REJECTED]
```

### 8.8. Vi phạm giao thông (UC-21)

```mermaid
flowchart LR
  A[QT-16a nhập biển số, thời điểm] -->|khớp đơn| B[Soạn thông báo khách] --> C[QT-16c]
  A -->|ngoài thời gian thuê| D[QT-16b]
  A -->|không khớp xe| E[QT-16d]
  C --> F[Khấu trừ từ cọc dự phòng hoặc tạo công nợ]
```

### 8.9. Bảo dưỡng (UC-17, UC-22)

```mermaid
flowchart LR
  A[QT-08a cờ bảo dưỡng] --> B[QT-09 lập lệnh] --> C[QT-17 phân công]
  C --> D[TN-18b Mới lập] --> E[TN-18c Đang sửa] --> F[TN-18d Đóng]
  D --> G[TN-18e Garage] --> H[TN-18f Nhận lại] --> F
  F --> I[TN-14 Kiểm tra sẵn sàng]
  B -->|chạm L lệnh| J[QT-08b]
```

### 8.10. Thay đổi chính sách (UC-28, UC-31)

```mermaid
flowchart LR
  A[NB-00] --> B[GD-01a]
  B -->|ngoài miền| B2[GD-01b]
  B -->|Lưu| C[GD-01c]
  B --> D[GD-02]
  B --> E[GD-03a] --> F[GD-03b Soạn] -->|Phát hành| G[GD-03c] --> H[Khách gặp KH-02d / KH-03b]
  F -->|hiệu lực quá khứ| F2[GD-03d]
  B -->|Lịch sử thay đổi| I[GD-04] -->|Quay lại| B
  A -->|kiêm Giám đốc và ROM| A2[NB-00c] --> B
  B -->|thanh bên Báo cáo| J[GD-05a] <--> K[GD-05b]
```

### 8.11. Quản trị tài khoản (UC-27)

```mermaid
flowchart LR
  A[HT-01a] --> B[HT-01c Tạo] --> A
  A --> C[HT-02a Gán vai trò]
  C -->|tổ hợp không hợp lệ| C2[HT-02b]
  C --> C3[HT-02c]
  A --> D[HT-03a Khóa] --> D2[HT-03c]
  A --> E[HT-03b Hỗ trợ truy cập]
  F[HT-04a Chi nhánh] --> G[HT-04b]
  H[HT-07a VNPay] --> I[HT-07b Kiểm tra kết nối]
```

### 8.12. Đăng nhập và tài khoản khách (UC-01, UC-02, UC-03)

```mermaid
flowchart LR
  A[KH-01a] -->|lỗi| A2[KH-01b/c/d]
  A --> A3[KH-01e] --> B[KH-02a]
  B -->|sai| B2[KH-02b]
  B -->|khóa| B3[KH-02c]
  B -->|điều khoản mới| B4[KH-02d] --> C[KH-03b]
  B --> Q[KH-20a] --> Q2[KH-20b] -.email.-> Q3[KH-20c] --> Q4[KH-20e]
  S[KH-17] --> S1[KH-18a] & S2[KH-19a] & S3[KH-03a]
```

---
