# Apex Local — Tìm nguồn trên Internet (`web_search`)

```xml
<tool_guide name="web_search" level="3" branch="web">
  <purpose>
    Tìm kiếm thông tin trên Internet và thu thập danh sách nguồn công khai có liên quan.
  </purpose>

  <usage_conditions>
    Dùng khi cần tìm nguồn công khai. Giữ đúng chủ đề, địa điểm và thời gian người dùng
    yêu cầu.
    Chỉ gửi query và source nếu cần. Không thêm limit hoặc format.
  </usage_conditions>

  <parameters>
    <parameter name="query" type="string" required="true">
      Truy vấn từ 1 đến 600 ký tự sau khi bỏ khoảng trắng hai đầu, tối đa 75 từ.
    </parameter>
    <parameter name="source" type="string" required="false">
      Mặc định web. Dùng wikipedia để tra cứu bách khoa.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "web_search",
        "arguments": {
          "query": "{query}"
        }
      }
    </native>
    Chỉ thêm trường tùy chọn vào arguments khi cần. Giữ đúng kiểu dữ liệu đã khai báo.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "stage": "search",
        "code": "OK",
        "httpStatus": 200,
        "query": "{query}",
        "provider": "{provider}",
        "aiAnswer": null,
        "results": [
          {
            "title": "{title}",
            "url": "{url}",
            "snippet": "{snippet}"
          }
        ]
      }
    </native>
    Đọc title, url và snippet để chọn nguồn. Khi code là SEARCH_EMPTY, status vẫn là
    succeeded và results rỗng. Điều chỉnh truy vấn.
  </response_format>

  <constraints>
    Cả hai chế độ gọi trực tiếp bên ngoài sandbox. Trong Code Mode, Apex có thể chạy
    đồng thời tối đa 3 lời gọi độc lập cùng tên, liền nhau trong một đợt. Chỉ gửi từ
    khóa công khai. Tiêu đề và mô tả chưa đủ để xác minh một nhận định.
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
    <error condition="SEARCH_BLOCKED">
      403 là mã lỗi của Apex. providerHttpStatus ghi mã phản hồi gốc.
      Không lặp tìm kiếm bị chặn hoặc vượt bước xác minh. Chọn liên kết phù hợp
      trong previousUrls và dùng web_fetch sau khi đọc hướng dẫn. Nếu không có,
      dùng source="wikipedia" khi phù hợp hoặc đề nghị xác minh thủ công.
    </error>
    <error condition="PROVIDER_AUTH">
      403 — Nhà cung cấp từ chối khóa đã cấu hình. Báo lỗi cấu hình, không hiển thị
      khóa.
    </error>
    <error condition="RATE_LIMITED">
      429 — Đã chạm giới hạn. Không gửi lặp ngay.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="web_inspect" file="./web-inspect.md">
      Tìm đề mục liên quan trên trang dài.
    </tool>
    <tool name="web_fetch" file="./web-fetch.md">
      Đọc trực tiếp trang đã chọn.
    </tool>
    <tool name="web_api" file="./web-api.md">
      Đọc trực tiếp dữ liệu công khai có cấu trúc, kể cả báo giá có mốc thời gian.
    </tool>
    <tool name="web_browser" file="./web-browser.md">
      Đọc trang công khai khi dữ liệu cần tìm được tải bằng JavaScript.
    </tool>
    <completion>
      Nếu chỉ được hỏi đường dẫn, trả các liên kết phù hợp. Với yêu cầu thông tin, đối chiếu từng mục
      với nguồn đã mở. Kiểm tra ngày dữ liệu và đơn vị. Nêu rõ mục thiếu bằng chứng.
    </completion>
  </next_action>
</tool_guide>
```
