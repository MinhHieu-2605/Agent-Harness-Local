```xml
<skill_guide name="web-sources" layer="3" section="official-data">
  <purpose>Read the original indicator, table or instrument for the requested scope.</purpose>
  <instruction>Check the publisher, indicator definition, units, geography and reporting period. Locate the exact row and column. If the interface shows only a chart, prefer its table, download or official public API.</instruction>
  <example>
    <url>https://data.worldbank.org/indicator/SP.POP.TOTL?locations=VN</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://data.worldbank.org/indicator/SP.POP.TOTL?locations=VN"}}</call>
    <task>For Viet Nam’s SP.POP.TOTL indicator, match the requested year and units before using a value. If the excerpt only names the indicator, open the table or data export for the number.</task>
  </example>
  <output>Cite the URL with the indicator name or code, geography, year and units. For an official instrument, include the provision and effective date.</output>
</skill_guide>
```
