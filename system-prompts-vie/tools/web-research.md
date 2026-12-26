```xml
<web_research name="web-research">
  <scope>Tra cứu và kiểm chứng thông tin công khai.</scope>
  <workflow>
    <step name="select">Chọn nguồn đáng tin cậy cho nhận định cần kiểm chứng.</step>
    <step name="search">Dùng URL phù hợp đã có. Nếu chưa có, gọi web_search với query theo chủ đề và phạm vi.</step>
    <step name="read">Đọc trang bằng web_fetch. Với trang dài, dùng web_inspect để lấy section_id rồi truyền vào web_fetch. Dùng web_api cho JSON, RSS hoặc Atom. Dùng web_browser khi trang cần JavaScript.</step>
    <step name="article">Nếu trang là chuyên mục, chọn một URL bài trong danh sách trả về. Mở bài đó bằng web_fetch rồi kiểm tra ngày đăng và nội dung. Cập nhật thẻ theo bài vừa đọc.</step>
    <step name="verify">Đối chiếu nhận định với đoạn đã đọc. Khi xác minh lại, mở nguồn trong lượt này. Dẫn URL hỗ trợ trực tiếp. Ghi rõ phần chưa xác minh.</step>
  </workflow>
  <encyclopedia>Với câu hỏi khái niệm, nếu chọn Wikipedia, dịch query sang tiếng Anh. Tìm một lần với source="wikipedia" rồi đọc bài phù hợp. Dùng wikipedia-vi nếu người dùng yêu cầu nguồn tiếng Việt.</encyclopedia>
  <execution>Chỉ gửi dữ liệu công khai. Khi được phép, gom tối đa ba lệnh độc lập cùng loại. Chờ kết quả trước bước phụ thuộc.</execution>
  <working_memory tool="update_memory">Khi Apex yêu cầu, ghi mục tiêu và phạm vi vào summary, các bước vào plan, tiêu chí hoàn thành vào expected_output. Sau mỗi kết quả, cập nhật missing, next_action và refs. S = nguồn ứng viên, E = đoạn đã đọc, I = mục lục.</working_memory>
</web_research>
```
