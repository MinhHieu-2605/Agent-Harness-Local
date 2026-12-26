```xml
<skill_guide name="web-sources" layer="3" section="news">
  <purpose>Đọc từng bài và phân biệt thời điểm đăng, thời điểm xảy ra và lịch dự kiến.</purpose>
  <instruction>Từ trang tổng hợp, mở URL bài cụ thể. Kiểm tra ngày đăng, lần cập nhật, nguồn phát biểu và thời điểm sự kiện. Với thông báo quan trọng, mở thông cáo hoặc tài liệu chính thức để đối chiếu.</instruction>
  <example>
    <url>https://globalnews.ca/news/10903709/nasas-artemis-mission-to-orbit-moon-pushed-back-to-2026/</url>
    <url>https://www.nasa.gov/news-release/nasa-shares-orion-heat-shield-findings-updates-artemis-moon-missions/</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://globalnews.ca/news/10903709/nasas-artemis-mission-to-orbit-moon-pushed-back-to-2026/"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://www.nasa.gov/news-release/nasa-shares-orion-heat-shield-findings-updates-artemis-moon-missions/"}}</call>
    <task>Bài mẫu về Artemis và thông cáo NASA dùng để luyện phân biệt ngày công bố lịch với mốc bay dự kiến khi đó. Nếu được hỏi lịch hiện tại, tìm bản cập nhật mới nhất thay vì dùng lại bài mẫu.</task>
  </example>
  <output>Dẫn từng bài cạnh dữ kiện tương ứng. Ghi rõ lịch dự kiến, phần chưa chắc chắn hoặc điểm thông tin đã thay đổi.</output>
</skill_guide>
```
