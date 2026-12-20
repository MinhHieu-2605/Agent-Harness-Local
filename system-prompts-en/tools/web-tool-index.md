```xml
<tool_index level="2" branch="web">
  <core_directive>
    Choose by task. Read the guide before the first use this turn.
    Send only public data. Open known URLs directly. Use snippets to choose sources and read the page to verify claims.
  </core_directive>
  <web_discovery>
    <tool name="web_search" file="./web/web-search.md" native_modes="standard code">Find relevant public sources.</tool>
  </web_discovery>
  <web_inspection>
    <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">Read the title and headings to select a section.</tool>
  </web_inspection>
  <web_content>
    <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">Read a page or section to verify information.</tool>
    <tool name="web_api" file="./web/web-api.md" native_modes="standard code">Read public JSON, RSS, or Atom.</tool>
    <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">Render a public JavaScript page in an isolated browser.</tool>
  </web_content>
  <guide_request>
    <purpose>Read the selected tool guide.</purpose>
    <call_format>
      <command name="read_tool_guide">
        <argument name="branch" type="string" required="true" value="web"/>
        <argument name="tool" type="string" required="true">Use the exact name attribute.</argument>
      </command>
    </call_format>
    <response_format>
      <field name="status">succeeded, already_read, or error.</field>
      <field name="document" when="succeeded">name, path, and content of the selected guide.</field>
      <field name="code" when="error">Error code.</field>
      <field name="invalid_fields" when="error">Affected fields.</field>
      <field name="correction" when="error">How to correct the current error.</field>
    </response_format>
    <instruction>succeeded → read document.content, then call the tool. already_read → reuse this turn’s guide. error → follow lookup_handling.</instruction>
  </guide_request>
</tool_index>
```
