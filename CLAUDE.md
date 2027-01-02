# Thi thử: ghi chú cho Claude

Trang tĩnh thi thử trắc nghiệm, chạy từ nhánh `main`, thư mục gốc, ở https://flan2108.github.io/thi-thu/. Cách dùng, dạng file đề và việc của từng file xem ở `README.md`. Chữ trên trang là tiếng Việt, mã và chú thích trong mã là tiếng Anh.

## Chủ trang đã chốt
- Mỗi môn, mỗi đề phải tự đổi được: thêm đề là thêm file, không sửa mã.
- Trang chủ gom đề theo môn, môn sắp thi đứng trên, môn thi rồi gập lại ở cuối; có ô tìm và nút lọc Chưa thi / Đã thi. Thêm đề của môn mới thì ghi thêm ngày giờ thi vào `exams/lich-thi.json`. Chủ trang đồng ý để ngày giờ thi công khai, không ghi phòng thi hay mã lớp.
- Giao diện và cách thi giống soict.daotao.ai. Không dùng tên và logo của trường.
- Cách thi mặc định (`DEFAULTS` trong `js/app.js`): cả đề trên một trang, mỗi câu có nút "Gửi" riêng, chỉ câu đã gửi mới tính, gửi rồi không đổi được. Luôn có bảng số câu để nhảy nhanh.
- Đếm ngược theo giờ thật và tự nộp khi hết giờ. Tải lại trang không mất bài và không dừng đồng hồ.
- Có dấu `?` (đoán) và `*` (nhớ sẵn đáp án). Nộp xong hiện ngay điểm, đáp án, lời giải.
- Đoạn chép sang dự án Ôn thi có dạng `chấm bài 1: 1A 2C? 3B* … Bắt đầu 10:00, xong 10:55`, lấy giờ bắt đầu và giờ xong thật. Câu bỏ trống ghi `4-`, câu tự điền ghi phần đã gõ trong ngoặc kép: `5"0x38"`. Đổi dạng này thì bên Ôn thi không đọc được, nên hỏi trước.

## Đừng làm lộ đề
- Chủ trang thi những đề này. Không đưa câu hỏi, đáp án, lời giải hay ảnh chụp có nội dung đề vào tin nhắn, commit, tên file hay kết quả chạy thử. Muốn minh họa thì dùng `exams/mau.txt`.
- Trang "Thêm đề" chỉ báo số câu và chỗ thiếu. Trước khi nộp bài, trang không hiện chủ đề, đáp án hay lời giải.
- "Đề mẫu để thử trang" và nút "Hủy lần thi này" ở màn hình xác nhận nộp là để thử trang hay lỡ bấm vào thi mà không bị lộ đáp án. Sửa trang thì giữ hai thứ này.
- Kho này công khai: không đưa vào đây tài liệu, tài khoản hay thông tin riêng của ai.

## Trên daotao.ai
Chỉ xem giao diện. Không bắt đầu, làm tiếp hay nộp bài nào ở đó, không chép câu hỏi. Trang thi thật khóa bằng Safe Exam Browser nên không xem được. Màu, chữ và nút lấy từ các trang khóa học, còn câu chữ ở màn hình bắt đầu, đồng hồ, xác nhận nộp, và mốc đổi màu đồng hồ (còn 20% và 5%) là tự đặt.

## Đề trong `exams/`
- Chép đúng nguyên văn bản gốc. Thêm hay sửa đề thì so lại từng câu với bản gốc, kể cả số mũ, chỉ số dưới, hình và đáp án.
- `it3030-2`, `it3090-1`, `it3090-2` gõ lại từ đề cuối kỳ 20251, 20252. Chủ trang đã chọn để công khai (2/1/2027).
- `it3160-1`: câu 1 đến 36 là đề 20231, không có đáp án chính thức. Đáp án do Claude giải và đối chiếu slide.
- Sửa đáp án thì các lần thi cũ tự chấm lại theo đáp án mới. Sửa nội dung câu hỏi thì trang báo là đề đã đổi. Đừng đổi số câu của đề đã có người thi, vì lần thi cũ sẽ không xem lại được từng câu.

## Khi sửa trang
1. `node --test tests/unit.test.mjs` và `node tests/flow.cjs` phải đúng hết. Chỉ chạy một phần: `ONLY="two tabs" node tests/flow.cjs`.
2. `node tools/stamp.mjs` để đổi số bản, nếu không trình duyệt có thể dùng lẫn file cũ với file mới.
3. Commit, đẩy lên `main`, đợi trang đổi bản, rồi chạy `node tests/flow.cjs https://flan2108.github.io/thi-thu/`.

Mọi thứ lấy từ file đề đều phải qua `esc`, `inline` hoặc `blocks` trước khi hiện ra. Khóa lưu trong trình duyệt bắt đầu bằng `thi-thu:`. Trang xếp thời khóa biểu cùng địa chỉ gốc nên dùng chung bộ nhớ này, đừng đụng vào khóa `xep-tkb:`.
