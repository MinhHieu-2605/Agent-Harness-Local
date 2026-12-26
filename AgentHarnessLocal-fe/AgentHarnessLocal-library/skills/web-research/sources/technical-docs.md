```xml
<skill_guide name="web-sources" layer="3" section="technical-docs">
  <purpose>Read API or configuration behavior for the correct version.</purpose>
  <instruction>Identify the product, version and environment. Open the API section and check its signature, parameters, outputs and version notes. If extraction misses the passage, use the API name as focus.</instruction>
  <example>
    <url>https://docs.python.org/3.13/library/pathlib.html#pathlib.Path.walk</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://docs.python.org/3.13/library/pathlib.html#pathlib.Path.walk","focus":"Path.walk"}}</call>
    <task>For Path.walk, open Python 3.13 pathlib documentation and locate the Path.walk section. Check version notes if asked about compatibility with older Python releases.</task>
  </example>
  <output>State the documented version and cite the exact section. Apply examples only under the documented conditions.</output>
</skill_guide>
```
