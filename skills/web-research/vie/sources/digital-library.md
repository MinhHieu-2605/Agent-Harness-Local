```xml
<skill_guide name="web-sources" layer="3" section="digital-library">
  <purpose>Xác nhận thông tin của một biểu ghi hoặc đọc đúng bản toàn văn.</purpose>
  <instruction>Tìm theo tác giả, tên tác phẩm và ấn bản. Với biểu ghi dài, gọi web_fetch với focus là tên trường cần đọc. Khi cần nội dung, mở liên kết toàn văn hoặc bản số hóa rồi chọn chương, trang hoặc hiện vật.</instruction>
  <api_calls>
    <instruction>Mở hướng dẫn web_api một lần. Chọn lệnh bên dưới rồi thay giá trị mẫu bằng giá trị từ yêu cầu và mã hóa URL.</instruction>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_api"}}</call>
    <source name="open-library">Dùng title và author để tìm sách cụ thể, q để tìm rộng, hoặc isbn để tìm đúng ấn bản. Đọc data.docs và ghép https://openlibrary.org với key trả về để lấy liên kết. first_publish_year là năm xuất bản đầu của tác phẩm. Mở ấn bản có thể đọc trước khi tóm tắt nội dung.</source>
    <call stage="open-library"><![CDATA[{"name":"web_api","arguments":{"url":"https://openlibrary.org/search.json?title=pride%20and%20prejudice&author=jane%20austen&limit=2&fields=key,title,author_name,first_publish_year"}}]]></call>
  </api_calls>
  <resources>
    <source name="Project Gutenberg" url="https://www.gutenberg.org/">Mở biểu ghi ebook và chọn bản đọc trực tuyến nếu cần nội dung.</source>
    <source name="Library of Congress" url="https://guides.loc.gov/">Tìm theo chủ đề, sau đó mở biểu ghi hoặc bản số hóa của tài liệu cụ thể.</source>
    <source name="Europeana" url="https://www.europeana.eu/en">Tìm hiện vật, kiểm tra đơn vị lưu giữ và mở biểu ghi của nơi cung cấp khi cần chi tiết.</source>
  </resources>
  <instruction>Các địa chỉ này là điểm bắt đầu. Nếu chưa có URL bài cụ thể, gọi web_search với chủ đề và site:tên-miền. Chọn URL mục tương ứng rồi dùng web_fetch; dùng web_inspect trước nếu trang dài. Kiểm tra quyền đọc toàn văn trên từng trang.</instruction>
  <example>
    <url>https://www.gutenberg.org/ebooks/1342</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://www.gutenberg.org/ebooks/1342","focus":"Release Date"}}</call>
    <task>Trong ebook 1342, đọc About this eBook và Release Date để nhận diện bản số. Để đọc Chương 1, mở Read online now, dùng web_inspect trên URL toàn văn rồi web_fetch theo đề mục tìm được.</task>
  </example>
  <output>Ghi mã biểu ghi, ấn bản và vị trí đã đọc. Phân biệt ngày phát hành bản số với ngày xuất bản tác phẩm.</output>
</skill_guide>
```
