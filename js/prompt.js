// The instruction a student gives to Claude to turn any paper into an exam file.
export const claudePrompt = `Chuyển đề thi và đáp án mình gửi kèm thành một file .txt (UTF-8) để mình nạp vào web thi thử. Mình CHƯA làm đề này, nên chỉ gửi file, không viết câu hỏi hay đáp án ra khung chat.

Dạng file:

# Tên đề
Môn: Tên môn (mã môn)
Thời gian: 60 phút
Bài: 1
Về đáp án: Đáp án lấy từ đâu, câu nào chưa chắc.

## Phần 1. Tên phần (đề không chia phần thì bỏ dòng này)

Câu 1. Nội dung câu hỏi
A. Phương án thứ nhất
B. Phương án thứ hai
C. Phương án thứ ba
D. Phương án thứ tư
Đáp án: B
Chủ đề: Tên chương hoặc chủ đề
Loại: Nhớ, Hiểu hoặc Vận dụng
Giải thích: Vì sao B đúng, các phương án kia sai ở đâu.
Đọc lại: Slide hoặc trang sách cần xem lại

Quy tắc:
- Chép đúng nguyên văn đề, không tự sửa câu chữ. Đủ số câu, đúng thứ tự, đúng số câu trong đề.
- Mỗi phương án một dòng, có từ 2 tới 8 phương án (A đến H). Câu có nhiều đáp án đúng thì ghi "Đáp án: A, C".
- Câu bắt tự điền đáp án (không có phương án để chọn): không viết các dòng A, B, C, D và dòng Đáp án, thay bằng một dòng "Điền: 56". Nhiều cách viết cùng đúng thì ngăn bằng dấu |, ví dụ "Điền: 56 | 0x38". Mỗi câu chỉ có một ô điền.
- Các dòng Chủ đề, Loại, Giải thích, Đọc lại không bắt buộc. Câu đáng giá khác 1 điểm thì thêm dòng "Điểm: 2".
- Có danh sách trang cần đọc theo chủ đề thì thêm vào đầu file dòng "Đọc lại chủ đề:", dưới đó mỗi chủ đề một dòng "- Tên chủ đề: trang cần đọc".
- Công thức đặt trong $...$, dùng ký hiệu Unicode (≤ ∑ √ ∀ → ∧), số mũ viết ^{...}, chỉ số dưới viết _{...}. Ví dụ $O(b^{d+1})$, $x_1$. Phân số viết a/b.
- **chữ đậm**, *chữ nghiêng*. Đoạn mã đặt giữa hai dòng \`\`\`.
- Bảng: mỗi hàng một dòng, các ô cách nhau bằng dấu |, dòng đầu là tiêu đề. Ví dụ: | Ngày | Gió | Chơi |
- Hình: cắt riêng thành file .png gửi kèm, trong đề để một dòng ![mô tả hình](ten-file.png).
- Đề không kèm đáp án thì tự giải, ghi rõ ở dòng "Về đáp án" là đáp án do Claude giải và câu nào chưa chắc. Không bịa trang sách hay nguồn.
- Làm xong thì so lại từng câu với bản gốc, rồi báo mình số câu, thời gian và những chỗ không đọc rõ.`;
