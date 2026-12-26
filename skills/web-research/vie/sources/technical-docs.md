```xml
<skill_guide name="web-sources" layer="3" section="technical-docs">
  <purpose>Đọc hành vi API hoặc cấu hình của đúng phiên bản.</purpose>
  <instruction>Xác định sản phẩm, phiên bản và môi trường. Mở đề mục của API, đọc chữ ký, tham số, kết quả và lưu ý thay đổi phiên bản. Nếu đoạn đọc thiếu nội dung, tìm theo tên API bằng focus.</instruction>
  <example>
    <url>https://docs.python.org/3.13/library/pathlib.html#pathlib.Path.walk</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://docs.python.org/3.13/library/pathlib.html#pathlib.Path.walk","focus":"Path.walk"}}</call>
    <task>Để tra Path.walk, mở tài liệu pathlib của Python 3.13 và tìm đúng mục Path.walk. Kiểm tra ghi chú phiên bản nếu câu hỏi hỏi API có dùng được trên bản Python cũ hơn không.</task>
  </example>
  <output>Ghi phiên bản đã tra và dẫn URL của mục cụ thể. Chỉ áp dụng ví dụ trong điều kiện tài liệu mô tả.</output>
</skill_guide>
```
