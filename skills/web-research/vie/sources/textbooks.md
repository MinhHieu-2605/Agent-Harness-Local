```xml
<skill_guide name="web-sources" layer="3" section="textbooks">
  <purpose>Đọc định nghĩa, giả thiết và ví dụ phù hợp cấp độ người học.</purpose>
  <instruction>Chọn đúng sách, chương và cấp độ. Đọc mục tiêu học tập để định hướng rồi mở đoạn định nghĩa và một ví dụ. Nếu công thức trích xuất thiếu ký hiệu, đối chiếu bản hiển thị công khai hoặc bản sách khác.</instruction>
  <example>
    <url>https://openstax.org/books/calculus-volume-1/pages/3-1-defining-the-derivative</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://openstax.org/books/calculus-volume-1/pages/3-1-defining-the-derivative"}}</call>
    <task>Ở Calculus Volume 1 mục 3.1, đọc Learning Objectives để xác định phạm vi, rồi tìm đoạn định nghĩa đạo hàm bằng giới hạn và một ví dụ ngay trong mục.</task>
  </example>
  <output>Nêu điều kiện áp dụng và giải thích bằng ví dụ ngắn. Dẫn trang của mục đã đọc.</output>
</skill_guide>
```
