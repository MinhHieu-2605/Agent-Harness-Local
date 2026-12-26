```xml
<tool_index level="2" branch="web">
  <guide file="web-research.md" response="researchGuide"/>
  <tool name="web_search" file="./web/web-search.md" native_modes="standard code">Find relevant public sources.</tool>
  <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">Read the title and headings to select a section.</tool>
  <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">Read a page or section to verify information.</tool>
  <tool name="web_api" file="./web/web-api.md" native_modes="standard code">Read public JSON, RSS, or Atom.</tool>
  <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">Render a public JavaScript page in an isolated browser.</tool>
  <guide_request>Before using a tool, call read_tool_guide with branch="web" and tool set to its name below.</guide_request>
</tool_index>
```
