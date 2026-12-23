```xml
<tool_index level="2" branch="web">
  <core_directive>
    Choose a tool below. To open its guide, call read_tool_guide with branch="web" and the exact tool name.
    To find sources, call read_tool_guide with {"branch":"web","tool":"web_search"}. Follow the guide to run web_search. Send only public data.
    For current facts or sources for a previous claim, follow these steps.
    For news, search by topic and date. Check publication times against the requested period using current_date and timezone. Give a brief roundup in the user’s language. Flag dates you cannot verify.
    When asked to verify again, identify the earlier claim and read a source in this turn before confirming it.
    1. If the source URL is known, go straight to step 2. Otherwise find a source with web_search.
    2. Open the source with web_fetch. Use web_api for a public feed or web_browser if the data requires JavaScript. Use web_inspect only to find a section.
    3. Check the claim against the source text or data. For prices, check date, product, unit, and buy or sell side. Cite the exact page beside the claim.
    If the source is unavailable or does not support the claim, try another source. Report what remains unverified.
    Apex updates webProgress for this turn. goal is a short request excerpt. query is the search. candidateUrl is a lead. readUrls lists pages read. missing and next identify the remaining step.
    On resume, use the saved page text if present. If only a URL is saved, call web_fetch on that exact URL. Do not repeat the search.
    Use [title](URL) with the returned URL. Never infer facts from titles or search snippets.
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
