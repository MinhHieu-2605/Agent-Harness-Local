```xml
<skill_guide name="web-sources" layer="3" section="official-data">
  <purpose>Đọc chỉ tiêu, bảng số liệu hoặc văn bản gốc theo đúng phạm vi.</purpose>
  <instruction>Kiểm tra cơ quan phát hành, định nghĩa chỉ tiêu, đơn vị, khu vực và kỳ dữ liệu. Tìm đúng dòng và cột cần đọc. Nếu giao diện chỉ có biểu đồ, ưu tiên bảng, bản tải xuống hoặc API công khai được trang cung cấp.</instruction>
  <example>
    <url>https://data.worldbank.org/indicator/SP.POP.TOTL?locations=VN</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://data.worldbank.org/indicator/SP.POP.TOTL?locations=VN"}}</call>
    <task>Với chỉ tiêu SP.POP.TOTL của Việt Nam, đối chiếu đúng năm và đơn vị trước khi dùng giá trị. Nếu trích đoạn chỉ có tên chỉ tiêu, mở bảng hoặc bản xuất dữ liệu để lấy số.</task>
  </example>
  <output>Dẫn URL kèm tên hoặc mã chỉ tiêu, khu vực, năm và đơn vị. Với văn bản quy định, ghi đúng điều khoản và ngày hiệu lực.</output>
</skill_guide>
```
