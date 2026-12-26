```xml
<skill_guide name="web-sources" layer="3" section="news">
  <purpose>Read each article and distinguish publication time, event time and projected dates.</purpose>
  <instruction>From an aggregator, open the individual article. Check publication date, updates, attribution and event time. For a significant announcement, read the original statement or official record.</instruction>
  <example>
    <url>https://globalnews.ca/news/10903709/nasas-artemis-mission-to-orbit-moon-pushed-back-to-2026/</url>
    <url>https://www.nasa.gov/news-release/nasa-shares-orion-heat-shield-findings-updates-artemis-moon-missions/</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://globalnews.ca/news/10903709/nasas-artemis-mission-to-orbit-moon-pushed-back-to-2026/"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://www.nasa.gov/news-release/nasa-shares-orion-heat-shield-findings-updates-artemis-moon-missions/"}}</call>
    <task>The Artemis article and NASA announcement illustrate the difference between the announcement date and the projected flight date at that time. For a current schedule, find the latest update.</task>
  </example>
  <output>Link each article next to the supported fact. Label projected dates, unresolved details or facts that have changed.</output>
</skill_guide>
```
