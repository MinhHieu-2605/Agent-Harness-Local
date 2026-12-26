```xml
<web_research name="web-research">
  <scope>Research and verify public information.</scope>
  <workflow>
    <step name="select">Choose a reliable source for the claim.</step>
    <step name="search">Use a known relevant URL. Otherwise, call web_search with a query for the subject and scope.</step>
    <step name="read">Read with web_fetch. For long pages, get section_id from web_inspect and pass it to web_fetch. Use web_api for JSON, RSS, or Atom. Use web_browser for JavaScript pages.</step>
    <step name="article">After opening a listing, choose a relevant article URL from its results. Open the article with web_fetch, check its date and text, then update the card.</step>
    <step name="verify">Match each claim to a passage you read. Reopen a source this turn for a recheck. Cite the supporting URL. Mark unverified points.</step>
  </workflow>
  <encyclopedia>For concept questions using Wikipedia, translate query into English. Search once with source="wikipedia", then read the matching article. Use wikipedia-vi if the user requests Vietnamese-language sources.</encyclopedia>
  <execution>Send public data only. When allowed, group up to three independent calls of one type. Wait before dependent steps.</execution>
  <working_memory tool="update_memory">When Apex asks, record goal and scope in summary, steps in plan, and completion criteria in expected_output. After each result, update missing, next_action, and refs. S = candidate source, E = read excerpt, I = index.</working_memory>
</web_research>
```
