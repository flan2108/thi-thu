# Thi thử

Trang thi thử trắc nghiệm, chạy ở https://flan2108.github.io/thi-thu/. Có đồng hồ đếm ngược, hết giờ tự nộp, nộp xong hiện ngay điểm, đáp án và lời giải. Giao diện và cách thi làm theo trang thi daotao.ai mà sinh viên đang dùng, nhưng đây là trang tự làm, không thuộc trường.

> Chưa thi đề nào thì đừng mở file của đề đó trong thư mục `exams/`, vì trong file có cả đáp án.

## Cách thi

1. Tìm đề theo môn ở trang chủ, hoặc gõ mã môn, tên đề vào ô tìm kiếm. Chọn đề, bấm **Bắt đầu bài thi**. Đồng hồ chạy từ lúc đó và không dừng, kể cả khi tải lại hay đóng trang.
2. Chọn đáp án rồi bấm **Gửi** ở câu đó. Chưa gửi thì không được tính, gửi rồi thì không đổi được.
3. Câu đoán thì bấm **? Đoán**, câu nhớ sẵn đáp án thì bấm **\* Nhớ sẵn**. Hai dấu này không ảnh hưởng tới điểm.
4. Bấm **Kết thúc bài thi** để nộp. Vào nhầm thì bấm **Hủy lần thi này** ở màn hình đó, trang không chấm và không hiện đáp án. Trang kết quả có sẵn đoạn để chép sang dự án Ôn thi, dạng `chấm bài 1: 1A 2C? 3B* … Bắt đầu 10:00, xong 10:55`. Câu tự điền thì phần đã gõ nằm trong ngoặc kép, ví dụ `5"0x38"`.

Muốn xem thử trang trước khi thi thật thì làm **Đề mẫu để thử trang** (bốn câu dễ).

Muốn đổi số phút, số câu trên mỗi trang, hay cho sửa đáp án sau khi gửi thì mở **Chỉnh cách thi cho lần này** ở màn hình bắt đầu.

Bài làm và kết quả nằm trong trình duyệt của máy đang dùng, không gửi đi đâu. Đổi máy hoặc xóa dữ liệu trình duyệt thì không còn.

## Thêm đề khác

**Cách 1, chỉ mình bạn thấy.** Mở mục **Thêm đề** trên trang, chép câu lệnh có sẵn, gửi cho Claude kèm đề và đáp án. Claude trả về một file `.txt`, bạn chọn file đó (cùng các file hình, nếu có) rồi lưu. Trang chỉ báo số câu và chỗ thiếu, không hiện nội dung, nên không bị lộ đề.

**Cách 2, ai có link cũng thấy.** Đặt file vào `exams/`, ví dụ `exams/it3160-2.txt`, hình để cùng thư mục, rồi thêm tên file vào `exams/index.json`:

```json
["it3160-1", "it3160-2", "mau"]
```

Trang chủ tự gom đề theo môn, dựa vào mã môn trong ngoặc ở dòng `Môn:`. Tên đề chỉ cần ghi "Đề thi thử lần 1", không nhắc lại tên môn.

Ngày thi thật của từng môn nằm ở `exams/lich-thi.json`. Môn sắp thi đứng trên, môn thi rồi tự gập lại và xuống cuối. Môn không có ngày thì đứng sau các môn có ngày.

```json
{ "IT3160": "2027-01-04 12:30" }
```

Cả hai cách dùng chung một dạng file.

## Dạng file đề

```
# Tên đề
Môn: Tên môn (mã môn)
Thời gian: 60 phút
Bài: 1

## Phần 1. Tên phần

Câu 1. Nội dung câu hỏi
A. Phương án thứ nhất
B. Phương án thứ hai
Đáp án: B
Chủ đề: Tên chương
Loại: Nhớ
Giải thích: Vì sao B đúng.
Đọc lại: Slide 3 tr. 12
```

Bắt buộc có: câu hỏi bắt đầu bằng `Câu 1.`, mỗi phương án một dòng (từ 2 tới 8 phương án, A đến H). Câu không có dòng `Đáp án:` vẫn thi được nhưng không chấm.

Câu tự điền được chấm không phân biệt chữ hoa với chữ thường và bỏ qua dấu cách thừa. `12,5` và `12.50` coi như nhau, `0x38` và `0x00000038` cũng vậy. Đáp án nhiều phần ngăn bằng `/` thì so từng phần. Ngoài ra phải gõ đúng như đáp án.

| Muốn | Viết |
| --- | --- |
| Câu có nhiều đáp án đúng | `Đáp án: A, C` |
| Câu tự điền đáp án | một dòng `Điền: 56` thay cho các phương án và `Đáp án:`; nhiều cách viết cùng đúng thì `Điền: 56 \| 0x38` |
| Câu khác 1 điểm | `Điểm: 2` |
| Đáp án cả đề để một chỗ | một dòng `Đáp án: 1B 2C 3A` ở cuối file |
| Công thức | `$O(b^{d+1})$`, `$x_1 ≤ 5$`, ký hiệu dùng Unicode |
| Chữ đậm, nghiêng, mã | `**đậm**`, `*nghiêng*`, `` `mã` ``, khối mã giữa hai dòng ```` ``` ```` |
| Bảng | mỗi hàng một dòng: `\| Ngày \| Gió \|` |
| Hình | một dòng riêng: `![mô tả](ten-hinh.png)` |

Các dòng đặt ở đầu file, trước câu 1, đều không bắt buộc:

| Dòng | Ý nghĩa |
| --- | --- |
| `Thời gian: 60 phút` | Không ghi thì lấy 60 phút |
| `Bài: 1` | Số bài trong đoạn chép sang Ôn thi |
| `Ghi chú: …` | Hiện ở màn hình bắt đầu |
| `Về đáp án: …` | Hiện ở trang kết quả |
| `Đọc lại chủ đề:` | Dưới đó mỗi dòng `- Tên chủ đề: trang cần đọc`, hiện trong bảng điểm theo chủ đề |
| `Câu mỗi trang: 5` | Không ghi thì cả đề nằm trên một trang |
| `Nút gửi: không` | Chọn là tính luôn, không cần bấm Gửi |
| `Gửi lại: có` | Gửi rồi vẫn đổi được |

File mẫu: [exams/mau.txt](exams/mau.txt).

## Sửa mã

Trang tĩnh, không cần cài gì. Chạy thử trên máy: `python3 -m http.server` rồi mở http://localhost:8000.

| File | Việc |
| --- | --- |
| `js/format.js` | Đọc file đề, đổi nội dung câu hỏi thành HTML |
| `js/score.js` | Chấm điểm, viết đoạn chép sang Ôn thi |
| `js/app.js` | Các màn hình và đồng hồ. Cách thi mặc định nằm ở `DEFAULTS` |
| `js/store.js` | Lưu bài làm trong trình duyệt |
| `js/prompt.js` | Câu lệnh nhờ Claude soạn file đề |

Trước khi đẩy lên `main`:

```
node tools/stamp.mjs                  # đổi số bản để trình duyệt không dùng lẫn file cũ
node --test tests/unit.test.mjs       # đọc đề và chấm điểm
node tests/flow.cjs                   # thi từ đầu tới cuối trên trình duyệt (cần Playwright)
```

Đẩy xong, đợi một hai phút rồi chạy `node tests/flow.cjs https://flan2108.github.io/thi-thu/`.

Phông chữ: Be Vietnam Pro và STIX Two, giấy phép OFL, xem trong `fonts/`.
