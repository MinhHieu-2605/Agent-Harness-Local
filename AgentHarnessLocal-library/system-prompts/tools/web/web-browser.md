# Apex Local — web_browser

```xml
<tool_guide name="web_browser" level="3" branch="web">
  <purpose>Đọc trang JavaScript công khai trong trình duyệt cách ly khi văn bản tĩnh chưa đủ.</purpose>
  <usage_conditions>Dùng URL chính xác của trang. Chờ nội dung hiển thị và chỉ dùng dữ kiện có trong text.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">URL HTTPS công khai, không kèm thông tin đăng nhập hoặc bí mật.</parameter>
  </parameters>
  <call_format>
    <native modes="standard code">{"name":"web_browser","arguments":{"url":"{url}"}}</native>
  </call_format>
  <response_format>Đọc url, title, text, retrievedAt và truncated. Trang hiển thị vẫn có thể thiếu dữ liệu cần tìm.</response_format>
  <constraints>Chỉ đọc. Không đăng nhập, tương tác, vượt CAPTCHA hay dùng phiên trình duyệt người dùng. Chỉ hỗ trợ tài nguyên GET cùng nguồn.</constraints>
  <error_handling>Kiểm tra code và error. Tuân thủ giới hạn truy cập và tần suất. Thử nguồn phù hợp khác nếu cần. Nếu không xác minh được, nêu rõ giới hạn.</error_handling>
</tool_guide>
```
