```xml
<skill_example name="web-research" layer="4" section="examples">
  <case name="news"><request>Điểm tin hôm nay</request><step>Tìm theo ngày địa phương. Mở từng bài gốc, đối chiếu giờ đăng và giờ sự kiện rồi dẫn riêng từng bài.</step></case>
  <case name="reference"><request>Tra ngày phát hành ebook Pride and Prejudice</request><step>Mở biểu ghi Gutenberg 1342 bằng web_fetch với focus = Release Date. Dùng trường này cho bản ebook, rồi dẫn biểu ghi.</step></case>
  <case name="learn-a-concept"><request>Hệ thống nhúng là gì?</request><step>Đổi từ khóa thành embedded system và tìm một lần với source = wikipedia. Đọc bài khớp và giải thích bằng tiếng Việt kèm URL.</step></case>
  <case name="verify-a-study-claim"><request>Khảo sát học nhóm chứng minh được gì?</request><step>Tìm bài theo tên hoặc DOI. Đọc mẫu, cách đo điểm và kết quả; chỉ nêu mối liên hệ nếu thiết kế không cho phép suy ra nhân quả.</step></case>
  <case name="history"><request>Một công nghệ ra đời như thế nào?</request><step>Lập kế hoạch giải thích động lực, người khởi xướng và các mốc chính. Đọc mục lịch sử, kiểm tra ngày công bố và ngày phát hành. Dẫn nguồn và giải thích ý nghĩa từng mốc.</step></case>
</skill_example>
```
