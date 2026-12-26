```xml
<skill_guide name="web-sources" layer="3" section="scholarly-research">
  <purpose>Đánh giá đoạn nào hỗ trợ nhận định về một nghiên cứu.</purpose>
  <instruction>Xác định đây là bản tiền ấn phẩm hay bản đã xuất bản. Dùng web_inspect để chọn đề mục về phương pháp, kết quả hoặc giới hạn, rồi web_fetch phần liên quan. Kiểm tra thiết kế nghiên cứu, mẫu và chỉ số được đo.</instruction>
  <example>
    <url>https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206830</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_inspect"}}</call>
    <call stage="read-page">{"name":"web_inspect","arguments":{"url":"https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206830"}}</call>
    <task>Trên bài mẫu PLOS ONE, tìm các đề mục trình bày phương pháp và kết quả. Đối chiếu đối tượng nghiên cứu trước khi diễn giải một con số hoặc kết luận.</task>
  </example>
  <output>Ghi thiết kế nghiên cứu, kết quả thực sự được đo và giới hạn. Nếu chỉ đọc tóm tắt, nói rõ. Giữ cách diễn đạt ở mức liên hệ nếu thiết kế không đủ để kết luận nhân quả.</output>
</skill_guide>
```
