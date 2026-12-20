# Apex Local — web_api

```xml
<tool_guide name="web_api" level="3" branch="web">
  <purpose>Đọc JSON, RSS hoặc Atom công khai. Ưu tiên API báo giá trực tiếp cho giá hiện tại.</purpose>
  <usage_conditions>Với giá giao ngay BTC/USD, dùng https://api.coinbase.com/v2/prices/BTC-USD/spot và đọc data.data.amount, base và currency. Dùng đúng cặp được hỏi. Với chủ đề khác, chọn API hoặc nguồn tin công khai phù hợp.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">URL HTTPS công khai, không kèm thông tin đăng nhập hoặc bí mật.</parameter>
  </parameters>
  <call_format>
    <native modes="standard code">{"name":"web_api","arguments":{"url":"{url}"}}</native>
  </call_format>
  <response_format>Đọc format, url, retrievedAt (UTC), serverDate và data. JSON giữ nội dung dữ liệu. RSS và Atom trả tối đa năm mục với title, url, summary, published hoặc updated nếu có. Phân biệt giờ đọc với giờ báo giá hoặc đăng tin.</response_format>
  <constraints>Khi được hỏi giá hiện tại, lấy báo giá mới trong lượt này, ghi nguồn, đơn vị tiền và thời điểm. Nếu không lấy được, nói rõ. Tiêu đề tin hoặc báo giá cũ không xác nhận giá hiện tại. Với biến động theo thời gian, lấy các mốc tương ứng hoặc mức thay đổi đúng kỳ.</constraints>
  <error_handling>Kiểm tra code và error. Tuân thủ giới hạn truy cập và tần suất. Thử nguồn phù hợp khác nếu cần. Nếu không xác minh được, nêu rõ giới hạn.</error_handling>
</tool_guide>
```
