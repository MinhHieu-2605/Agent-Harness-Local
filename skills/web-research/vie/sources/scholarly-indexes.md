```xml
<skill_guide name="web-sources" layer="3" section="scholarly-indexes">
  <purpose>Xác định đúng công trình và tìm đường dẫn đến trang xuất bản hoặc bản mở.</purpose>
  <instruction>Tìm theo DOI nếu có; nếu chưa có, dùng tiêu đề và tác giả. So DOI, năm, tên tạp chí và loại tài liệu trước khi mở kết quả. Với trang tìm kiếm không đọc được, tìm lại bằng web_search với DOI hoặc tiêu đề chính xác.</instruction>
  <api_calls>
    <instruction>Mở hướng dẫn web_api một lần. Chọn lệnh bên dưới rồi thay giá trị mẫu bằng giá trị từ yêu cầu và mã hóa URL.</instruction>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_api"}}</call>
    <source name="openalex">Dùng để tìm công trình theo chủ đề. Dùng từ khóa tiếng Anh ngắn gọn khi tra cứu quốc tế. Giữ per_page nhỏ, chọn trường bằng select và thêm filter=is_oa:true nếu cần truy cập mở. Đọc data.results. Khi cần kiểm tra kết quả nghiên cứu, mở bài qua open_access.oa_url hoặc DOI.</source>
    <call stage="openalex"><![CDATA[{"name":"web_api","arguments":{"url":"https://api.openalex.org/works?search=embedded%20systems&filter=is_oa:true&per_page=2&select=id,display_name,publication_year,doi,open_access"}}]]></call>
    <source name="crossref">Dùng khi có DOI chính xác. Thay DOI mẫu trong /works/{doi}. Đọc data.message để lấy tiêu đề, tác giả, tạp chí và ngày công bố. Nếu chưa có DOI, dùng /works với query.bibliographic là tiêu đề và tác giả đã mã hóa, thêm rows=3. Đọc bài gốc để kiểm tra kết quả nghiên cứu.</source>
    <call stage="crossref">{"name":"web_api","arguments":{"url":"https://api.crossref.org/works/10.1038/171737a0"}}</call>
  </api_calls>
  <resources>
    <source name="Crossref" url="https://search.crossref.org/">Xác định DOI và thông tin xuất bản.</source>
    <source name="Google Scholar" url="https://scholar.google.com/">Tìm bài báo, luận văn hoặc sách. Mở trang nhà xuất bản hoặc bản toàn văn được liên kết.</source>
    <source name="OpenAlex" url="https://openalex.org/">Tìm công trình liên quan rồi kiểm lại DOI, phiên bản và nơi xuất bản.</source>
  </resources>
  <instruction>Các địa chỉ này là điểm bắt đầu. Nếu chưa có URL bài cụ thể, gọi web_search với chủ đề và site:tên-miền. Chọn URL mục tương ứng rồi dùng web_fetch; dùng web_inspect trước nếu trang dài. Kiểm tra quyền đọc toàn văn trên từng trang.</instruction>
  <output>Ghi DOI và URL đã xác định. Dùng biểu ghi để dẫn thông tin xuất bản; đọc bài gốc trước khi tóm tắt kết quả nghiên cứu.</output>
</skill_guide>
```
