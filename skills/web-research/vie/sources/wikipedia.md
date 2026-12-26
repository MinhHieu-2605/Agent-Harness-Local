```xml
<skill_guide name="web-sources" layer="3" section="wikipedia">
  <purpose>Định danh chủ đề, tìm thuật ngữ và lần theo tài liệu tham khảo.</purpose>
  <instruction>Đọc phần mở đầu để xác nhận đúng đối tượng. Dùng web_inspect lấy đề mục, rồi dùng web_fetch với section_id được trả về. Mở chú thích gắn với đúng nhận định; nếu chỉ thấy số chú thích, tìm bằng tên tài liệu, tác giả hoặc DOI.</instruction>
  <instruction>Với câu hỏi khái niệm phù hợp Wikipedia, tự chuyển từ khóa sang tiếng Anh, gọi web_search một lần với source=wikipedia rồi đọc bài phù hợp. Chỉ dùng wikipedia-vi nếu người dùng yêu cầu Wikipedia hoặc nguồn bằng tiếng Việt. Trả lời theo ngôn ngữ người dùng.</instruction>
  <resources>
    <source name="Wikipedia" url="https://en.wikipedia.org/">Định danh chủ đề, lấy thuật ngữ, mở nguồn trong chú thích.</source>
    <source name="Britannica" url="https://www.britannica.com/">Tra định nghĩa và bối cảnh tổng quát. Kiểm tra phần bài có thể đọc được và thông tin tác giả hoặc biên tập nếu có.</source>
    <source name="Encyclopedia.com" url="https://www.encyclopedia.com/">Đọc tên bộ bách khoa gốc và ấn bản của từng mục trước khi dùng.</source>
    <source name="Citizendium" url="https://en.citizendium.org/wiki/Welcome_to_Citizendium">Kiểm tra trạng thái biên tập và tài liệu tham khảo của từng bài.</source>
    <source name="Scholarpedia" url="https://www.scholarpedia.org/article/Scholarpedia%3AAbout">Tìm bài tổng quan khoa học hoặc toán. Kiểm tra tác giả, trạng thái xuất bản và tài liệu gốc được dẫn.</source>
    <source name="Internet Encyclopedia of Philosophy" url="https://iep.utm.edu/">Tra khái niệm và lập luận triết học. Đọc mục liên quan và danh mục tài liệu cuối bài.</source>
    <source name="HowStuffWorks" url="https://www.howstuffworks.com/">Tìm bài giải thích cơ chế. Đối chiếu thông số với tài liệu kỹ thuật hoặc nghiên cứu gốc.</source>
    <source name="Investopedia" url="https://www.investopedia.com/">Tra thuật ngữ tài chính. Với số liệu, quy định hoặc thông tin theo thời điểm, mở báo cáo hoặc văn bản gốc.</source>
    <source name="Wikiwand" url="https://www.wikiwand.com/">Nếu trang hiển thị lại nội dung Wikipedia, xem hai bản là cùng một nguồn và lần về bài cùng chú thích gốc.</source>
  </resources>
  <instruction>Các địa chỉ này là điểm bắt đầu. Nếu chưa có URL bài cụ thể, gọi web_search với chủ đề và site:tên-miền. Chọn URL mục tương ứng rồi dùng web_fetch; dùng web_inspect trước nếu trang dài. Kiểm tra quyền đọc toàn văn trên từng trang.</instruction>
  <example>
    <url>https://en.wikipedia.org/wiki/Pride_and_Prejudice</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_inspect"}}</call>
    <call stage="read-page">{"name":"web_inspect","arguments":{"url":"https://en.wikipedia.org/wiki/Pride_and_Prejudice"}}</call>
    <task>Trong bài Pride and Prejudice, chọn Publication history để tìm đầu mối về các ấn bản. Nếu cần chứng minh một năm xuất bản, mở tài liệu được bài dẫn và đọc đoạn liên quan.</task>
  </example>
  <output>Ghi tên gọi chuẩn, mục đã đọc và nguồn cần mở tiếp. Chỉ dẫn Wikipedia trực tiếp khi đang mô tả nội dung bài Wikipedia hoặc cần nguồn tổng quan.</output>
</skill_guide>
```
