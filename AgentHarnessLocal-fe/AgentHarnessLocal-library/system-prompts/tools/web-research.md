```xml
<web_research name="web-research">
  <scope>Research and verify public information.</scope>
  <workflow>
    <step name="select">Choose a reliable source. For news, prefer a direct article URL.</step>
    <step name="search">Use a known relevant URL. Otherwise, call web_search with a query for the subject and scope.</step>
    <step name="read">Read with web_fetch. For long pages, get section_id from web_inspect and pass it to web_fetch. Use web_api for JSON, RSS, or Atom. Use web_browser for JavaScript pages.</step>
    <step name="article">After opening a listing, choose a relevant article URL from its results. Open the article with web_fetch, check its date and text.</step>
    <step name="recover">If a URL cannot be read, try a different article from the search results. Search again only if the remaining results are unsuitable.</step>
    <step name="verify">Match each claim to a passage you read. Reopen a source this turn for a recheck. Cite the supporting URL. Mark unverified points.</step>
  </workflow>
  <encyclopedia>For concept questions using Wikipedia, translate query into English. Search once with source="wikipedia", then read the matching article. Use wikipedia-vi if the user requests Vietnamese-language sources.</encyclopedia>
  <execution>Send public data only. In Code and Standard, send up to three independent web calls of the same type in one response. For example, fetch two article URLs together. Wait before dependent steps.</execution>
  <working_memory tool="read_execution_memory">Apex records searches and reads. To review them, call read_execution_memory with {"level":1}, then open the relevant action_id at level 2. Use log_ref at level 3 for the original result if needed.</working_memory>
</web_research>
```
