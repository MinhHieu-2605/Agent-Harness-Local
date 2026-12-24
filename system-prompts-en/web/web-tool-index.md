```xml
<tool_index level="2" branch="web">
  <core_directive>
    Send only public data. Before first using each tool, call read_tool_guide with branch="web" and the tool name.
    Resume from saved data. For a new check, reopen the source this turn.
  </core_directive>
  <skill name="web-research" layer="2">
    <scope>Find and verify public information, compare sources and cite original articles.</scope>
    <references sections="search-strategy source-selection content-extraction verification citation error-recovery news"/>
  </skill>
  <working_memory tool="update_memory">
    <instruction>After each result, when prompted, write one short card. Keep IDs needed next. S marks a candidate, E a read excerpt, I an index. Cite only verified evidence.</instruction>
    <example>{"summary":"Found a relevant article","next_action":"Read S2","refs":["S2"]}</example>
  </working_memory>
  <workflow>
    <scope>Identify the topic, place and time range in the session time zone.</scope>
    <step section="search-strategy">Open a known URL directly. Otherwise use web_search to find sources.</step>
    <step section="source-selection">Select a relevant original article. Headlines and snippets are leads only.</step>
    <step section="content-extraction">Read the article with web_fetch. Use web_api for public data or web_browser for JavaScript pages.</step>
    <step section="verification">Check each claim against the article. Verify publication date, event time, location and units.</step>
    <step section="citation">Reply in the user's language. Cite the exact URL read beside each supported claim.</step>
    <on_error section="error-recovery">If evidence is missing, try another source. State any remaining gaps.</on_error>
    <example section="news">Time-bounded news roundup.</example>
  </workflow>
  <skill_request>
    <purpose>For guidance, call read_skill with the skill name and the section for this step.</purpose>
    <call_format><command name="read_skill"><argument name="skill" type="string" required="true" value="web-research"/><argument name="section" type="string" required="true">Use a section name from the workflow.</argument></command></call_format>
    <example>{"name":"read_skill","arguments":{"skill":"web-research","section":"verification"}}</example>
    <instruction>Read document.content and continue the current step.</instruction>
  </skill_request>
  <web_discovery>
    <tool name="web_search" file="./tools/web-search.md" native_modes="standard code">Find relevant public sources.</tool>
  </web_discovery>
  <web_inspection>
    <tool name="web_inspect" file="./tools/web-inspect.md" native_modes="standard code">Read the title and headings to select a section.</tool>
  </web_inspection>
  <web_content>
    <tool name="web_fetch" file="./tools/web-fetch.md" native_modes="standard code">Read a page or section to verify information.</tool>
    <tool name="web_api" file="./tools/web-api.md" native_modes="standard code">Read public JSON, RSS, or Atom.</tool>
    <tool name="web_browser" file="./tools/web-browser.md" native_modes="standard code">Render a public JavaScript page in an isolated browser.</tool>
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

### Tools

[web_search](tools/web-search.md) · [web_inspect](tools/web-inspect.md) · [web_fetch](tools/web-fetch.md) · [web_api](tools/web-api.md) · [web_browser](tools/web-browser.md)

### Skills

- [Web skill catalog](skills/web-skills.md)
- [Search strategy](skills/search-strategy.md)
- [Source selection](skills/source-selection.md)
- [Content extraction](skills/content-extraction.md)
- [Verification](skills/verification.md)
- [Citation](skills/citation.md)
- [Error recovery](skills/error-recovery.md)
- [News example](skills/examples/news.md)
