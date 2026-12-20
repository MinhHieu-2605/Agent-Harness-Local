# Apex Local — Khảo sát cấu trúc trang (`web_inspect`)

```xml
<tool_guide name="web_inspect" level="3" branch="web">
  <purpose>
    Đọc tiêu đề, cấu trúc đề mục và xác định các phần nội dung cần truy xuất.
  </purpose>

  <usage_conditions>
    Dùng khi đã có URL và cần chọn một phần cụ thể trước khi đọc nội dung.
  </usage_conditions>

  <parameters>
    <parameter name="url" type="string" required="true">
      URL HTTPS công khai dùng cổng mặc định, lấy từ người dùng hoặc kết quả tìm kiếm.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "web_inspect",
        "arguments": {
          "url": "{url}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "stage": "inspect",
        "code": "OK",
        "httpStatus": 200,
        "title": "{title}",
        "url": "{url}",
        "articles": [
          {"title": "{article_title}", "url": "{article_url}"}
        ],
        "headings": [
          {
            "id": "{id}",
            "level": 1,
            "title": "{heading}"
          }
        ]
      }
    </native>
    headings gồm id, level và title. Lấy nguyên id của đề mục phù hợp. Nếu danh sách
    trống, vẫn có thể đọc trang bằng web_fetch.
    Trên trang tổng hợp tin, articles liệt kê tối đa sáu liên kết bài viết cùng nguồn.
    Dùng web_fetch đọc bài liên quan trước khi trích dẫn. Kiểm tra ngày diễn ra sự kiện.
  </response_format>

  <constraints>
    Cả hai chế độ gọi trực tiếp bên ngoài sandbox. Trong Code Mode, Apex có thể chạy
    đồng thời tối đa 3 lời gọi độc lập cùng tên, liền nhau trong một đợt. Chỉ dùng mã đề
    mục của đúng URL. Không dùng tiêu đề làm bằng chứng cho nội dung chưa đọc.
  </constraints>

  <error_handling>
    Đọc httpStatus, code và error khi status là error. Nếu repeatSkipped là true, đổi
    nguồn hoặc điều chỉnh yêu cầu.
    <error condition="INVALID_INPUT">
      400 — Kiểm tra lại dữ liệu đầu vào.
    </error>
    <error condition="RESPONSE_TOO_LARGE">
      413 — Chọn tài liệu nhỏ hơn.
    </error>
    <error condition="WEB_TIMEOUT">
      504 — Hết thời gian chờ. Chưa thể kết luận nguồn không có dữ liệu. Thử nguồn khác.
    </error>
    <error condition="UPSTREAM_ERROR">
      502 — Đọc lỗi dịch vụ và chọn nguồn khả dụng khác.
    </error>
    <error condition="URL_BLOCKED">
      403 — Dừng truy cập địa chỉ không thuộc phạm vi web công khai.
    </error>
    <error condition="PAGE_BLOCKED">
      403 — Trang từ chối truy cập. Chọn nguồn công khai khác.
    </error>
    <error condition="PAGE_NOT_FOUND">
      404 — Kiểm tra URL hoặc tìm nguồn thay thế.
    </error>
    <error condition="PAGE_UNREADABLE">
      422 — Không trích xuất được văn bản. Tìm phiên bản đọc được.
    </error>
    <error condition="UNSUPPORTED_CONTENT">
      422 — Chọn nguồn HTML, văn bản thuần hoặc Markdown.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="web_fetch" file="./web-fetch.md">
      Dùng url đã trả về và chuyển id thành section_id để đọc phần cần thiết.
    </tool>
    <tool name="web_search" file="./web-search.md">
      Tìm trang khác khi nguồn không phù hợp.
    </tool>
    <completion>
      Kết thúc khảo sát khi đã xác định phần cần đọc hoặc khi người dùng chỉ yêu cầu mục
      lục.
    </completion>
  </next_action>
</tool_guide>
```
