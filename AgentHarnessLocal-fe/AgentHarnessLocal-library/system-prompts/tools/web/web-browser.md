# Apex Local — web_browser

```xml
<tool_guide name="web_browser" level="3" branch="web">
  <purpose>Render a public JavaScript page in an isolated browser when static text is insufficient.</purpose>
  <usage_conditions>Use the exact page URL. Wait for rendered content and select only facts present in text.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">Public HTTPS URL without credentials or secrets.</parameter>
  </parameters>
  <call_format>
    <native modes="standard code">{"name":"web_browser","arguments":{"url":"{url}"}}</native>
  </call_format>
  <response_format>Read url, title, text, retrievedAt and truncated. A rendered page may still lack the requested data.</response_format>
  <constraints>Read only. No login, interactions, CAPTCHA bypass, or user browser session. Only same-origin GET resources are supported.</constraints>
  <error_handling>Check code and error. Respect access restrictions and rate limits. Try a suitable alternative if needed. If no source confirms the answer, report the limitation.</error_handling>
</tool_guide>
```
