# Bước 1: CLS và LCP trang khách

Bản build, mock riêng, API chậm 600 ms, trung vị 3 lượt. Trước → sau.

## CLS

| Màn | 1440, không banner | 1440, có banner | 375, không banner | 375, có banner |
|---|---|---|---|---|
| `/` | 0.002 → 0.000 | — | 0.000 → 0.000 | — |
| `/tim-xe` | 0.019 → 0.004 | — | 0.240 → 0.016 | — |
| `/mau-xe/VF5` | 0.064 → 0.000 | — | 0.385 → 0.000 | — |
| `/dang-nhap` | 0.076 → 0.033 | — | 0.073 → 0.073 | — |
| `/dang-ky` | 0.004 → 0.003 | — | 0.010 → 0.010 | — |
| `/quen-mat-khau` | 0.000 → 0.000 | — | 0.012 → 0.012 | — |
| `/dat-lai-mat-khau/khong-hop-le` | 0.000 → 0.000 | — | 0.012 → 0.012 | — |
| `/khong-co-trang` | 0.012 → 0.000 | — | 0.141 → 0.000 | — |
| `/dat-xe` | 0.017 → 0.000 | 0.064 → 0.047 | 0.478 → 0.000 | 0.980 → 0.000 |
| `/don` | 0.216 → 0.000 | 0.266 → 0.047 | 0.620 → 0.000 | 0.717 → 0.000 |
| `/don/{settled}` | 0.117 → 0.000 | 0.264 → 0.047 | 0.621 → 0.109 | 0.880 → 0.109 |
| `/don/{confirmed}/hop-dong` | 0.085 → 0.000 | 0.297 → 0.047 | 0.620 → 0.000 | 1.076 → 0.000 |
| `/don/{inProgress}/bien-ban` | 0.056 → 0.000 | 0.104 → 0.047 | 0.498 → 0.000 | 0.720 → 0.000 |
| `/don/{inProgress}/gia-han` | 0.017 → 0.000 | 0.051 → 0.047 | 0.179 → 0.000 | 0.392 → 0.000 |
| `/don/{inProgress}/su-co/moi` | 0.021 → 0.000 | 0.066 → 0.047 | 0.335 → 0.000 | 0.700 → 0.000 |
| `/don/{settled}/danh-gia` | 0.080 → 0.000 | 0.125 → 0.047 | 0.532 → 0.000 | 0.715 → 0.000 |
| `/su-co/{incident}` | 0.017 → 0.000 | 0.050 → 0.047 | 0.146 → 0.000 | 0.353 → 0.000 |
| `/thong-bao` | 0.017 → 0.000 | 0.050 → 0.047 | 0.200 → 0.000 | 0.437 → 0.000 |
| `/tai-khoan` | 0.017 → 0.000 | 0.050 → 0.047 | 0.112 → 0.000 | 0.295 → 0.000 |
| `/tai-khoan/sua` | 0.017 → 0.000 | 0.050 → 0.047 | 0.235 → 0.000 | 0.503 → 0.000 |
| `/tai-khoan/mat-khau` | 0.017 → 0.000 | 0.050 → 0.047 | 0.132 → 0.000 | 0.315 → 0.000 |
| `/tai-khoan/dong-y` | 0.054 → 0.000 | 0.237 → 0.000 | 0.555 → 0.000 | 1.100 → 0.000 |

## LCP (ms)

| Màn | 1440, không banner | 1440, có banner | 375, không banner | 375, có banner |
|---|---|---|---|---|
| `/` | 128 → 136 | — | 116 → 120 | — |
| `/tim-xe` | 760 → 772 | — | 752 → 748 | — |
| `/mau-xe/VF5` | 756 → 768 | — | 744 → 756 | — |
| `/dang-nhap` | 740 → 736 | — | 76 → 80 | — |
| `/dang-ky` | 100 → 112 | — | 92 → 108 | — |
| `/quen-mat-khau` | 96 → 108 | — | 92 → 96 | — |
| `/dat-lai-mat-khau/khong-hop-le` | 96 → 104 | — | 88 → 92 | — |
| `/khong-co-trang` | 92 → 92 | — | 92 → 92 | — |
| `/dat-xe` | 1932 → 1944 | 1948 → 1956 | 1948 → 1944 | 1940 → 1980 |
| `/don` | 1968 → 1992 | 2028 → 2052 | 1976 → 1964 | 2016 → 2000 |
| `/don/{settled}` | 1976 → 1976 | 2012 → 2012 | 1984 → 1992 | 1988 → 1984 |
| `/don/{confirmed}/hop-dong` | 72 → 1964 | 84 → 1968 | 1960 → 1952 | 1968 → 1960 |
| `/don/{inProgress}/bien-ban` | 76 → 2568 | 76 → 1960 | 80 → 2564 | 1960 → 1936 |
| `/don/{inProgress}/gia-han` | 80 → 1956 | 76 → 1952 | 80 → 1932 | 1944 → 1952 |
| `/don/{inProgress}/su-co/moi` | 76 → 72 | 76 → 1980 | 84 → 76 | 1964 → 1972 |
| `/don/{settled}/danh-gia` | 80 → 1968 | 72 → 1960 | 84 → 1956 | 1956 → 1976 |
| `/su-co/{incident}` | 80 → 1956 | 84 → 1960 | 80 → 1936 | 1948 → 1960 |
| `/thong-bao` | 80 → 1948 | 80 → 1960 | 96 → 1944 | 1940 → 1952 |
| `/tai-khoan` | 80 → 76 | 76 → 1944 | 80 → 76 | 1932 → 1956 |
| `/tai-khoan/sua` | 76 → 1948 | 76 → 1952 | 80 → 1944 | 1940 → 1960 |
| `/tai-khoan/mat-khau` | 72 → 80 | 76 → 1952 | 76 → 88 | 1940 → 1944 |
| `/tai-khoan/dong-y` | 1944 → 1960 | 1944 → 1960 | 1956 → 1964 | 1944 → 1960 |

## Cách đọc số LCP

Trên nhiều màn đã đăng nhập, LCP "trước" khoảng 80 ms vì phần tử lớn nhất khi đó là đoạn chữ ở footer. Footer nay nằm dưới màn đầu nên LCP chuyển sang nội dung trang (khoảng 1,9 s với API chậm). So thời điểm tiêu đề trang hiện ra (1440 px, API chậm 600 ms, trung vị 3 lượt):

| Màn | Banner dính đáy, không chờ | Banner trong luồng, giữ khung xương |
|---|---|---|
| `/tai-khoan` | 1305 | 1936 |
| `/tai-khoan/mat-khau` | 1295 | 1940 |
| Sửa thông tin, báo sự cố, gia hạn, đánh giá, đồng ý dữ liệu | 1927–1954 | 1935–1959 |

Hai màn đầu chậm thêm khoảng 630–645 ms, vượt ngưỡng 200 ms.

## Chưa đo

Khách đã đăng nhập xem các trang công khai (trang chủ, tìm xe, chi tiết xe) khi có banner.

## Khung xương: đã giữ, nạp sự đồng ý song song (02/01/2027)

`SessionProvider` nạp trước `['me','consents']` cùng lúc với `/me`. Thời điểm tiêu đề trang hiện ra (ms, 1440 px, API chậm 600 ms, trung vị 5 lượt):

| Màn | Banner | Không chờ | Chờ nối đuôi | Chờ, nạp song song | CLS (không chờ → song song) |
|---|---|---|---|---|---|
| `/tai-khoan` | không | 1298 | 1936 | 1313 | 0,000 → 0,000 |
| `/tai-khoan/mat-khau` | không | 1328 | 1936 | 1315 | 0,000 → 0,000 |
| `/tai-khoan` | có | 1321 | 1935 | 1321 | 0,000 → 0,048 |
| `/tai-khoan/mat-khau` | có | 1336 | 1939 | 1325 | 0,000 → 0,048 |

Đoạn "Hai màn đầu chậm thêm khoảng 630–645 ms" ở trên không còn đúng. "Không chờ" là bản banner dính đáy.
