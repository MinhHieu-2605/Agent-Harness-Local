# Apex Local — Web tool index

```xml
<tool_index level="2" branch="web">
  <core_directive>
    Choose by purpose. Copy the exact name attribute from a tool entry.
    Before first use in this turn, request the guide and wait for success.
    Reuse guides read in this turn. Failed lookups do not count.
    Search results help select sources. Read relevant content to verify claims.
    Read a known URL directly. Inspect a page only when you need its headings.
  </core_directive>

  <web_discovery>
    ## Discover sources

    <tool name="web_search" file="./web/web-search.md" native_modes="standard code">
      Search the Internet for relevant public sources.
    </tool>
  </web_discovery>

  <web_inspection>
    ## Inspect page structure

    <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">
      Read a page's title and headings to identify sections worth reading.
    </tool>
  </web_inspection>

  <web_content>
    ## Read page content

    <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">
      Read a web page or a specific section to analyze, compare, and verify
      information.
    </tool>
    <tool name="web_api" file="./web/web-api.md" native_modes="standard code">
      Read public JSON, RSS or Atom. Prefer a direct quote API for current prices.
    </tool>
    <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">
      Render a public JavaScript page in an isolated browser when static text is insufficient.
    </tool>
  </web_content>

  <guide_request>
    <command>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"{tool}"}}</command>
    <instruction>Replace {tool} with the tool name. Omit file paths, tag names, and level.</instruction>
  </guide_request>
</tool_index>
```
