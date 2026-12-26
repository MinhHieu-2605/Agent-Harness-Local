```xml
<skill_guide name="web-sources" layer="3" section="scholarly-indexes">
  <purpose>Identify a work and find its publishing page or an open copy.</purpose>
  <instruction>Search by DOI if known, otherwise by title and author. Match DOI, year, venue and work type before opening a result. If the search interface is unreadable, use web_search with the DOI or exact title.</instruction>
  <api_calls>
    <instruction>Open the web_api guide once. Use the matching API call below and replace the example terms with URL-encoded values from the request.</instruction>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_api"}}</call>
    <source name="openalex">Use for finding works by topic. Use short English search terms for an international search. Keep per_page small, use select and add filter=is_oa:true for open access when requested. Read data.results. For findings, open the paper from open_access.oa_url or the DOI.</source>
    <call stage="openalex"><![CDATA[{"name":"web_api","arguments":{"url":"https://api.openalex.org/works?search=embedded%20systems&filter=is_oa:true&per_page=2&select=id,display_name,publication_year,doi,open_access"}}]]></call>
    <source name="crossref">Use for an exact DOI. Replace the example DOI in /works/{doi}. Inspect data.message for title, author, container-title and publication dates. Without a DOI, use /works with query.bibliographic set to the encoded title and author, and rows=3. Read the paper to verify its findings.</source>
    <call stage="crossref">{"name":"web_api","arguments":{"url":"https://api.crossref.org/works/10.1038/171737a0"}}</call>
  </api_calls>
  <resources>
    <source name="Crossref" url="https://search.crossref.org/">Identify the DOI and publication metadata.</source>
    <source name="Google Scholar" url="https://scholar.google.com/">Find articles, theses or books. Open the publisher or linked full text.</source>
    <source name="OpenAlex" url="https://openalex.org/">Find related works and verify the DOI, version and venue.</source>
  </resources>
  <instruction>These addresses are starting points. If the item URL is unknown, call web_search with the subject and site:domain. Open the matching item with web_fetch; call web_inspect first for a long page. Check full-text access on the individual page.</instruction>
  <output>Record the DOI and identified URL. Use the record for bibliographic facts and read the paper before summarizing findings.</output>
</skill_guide>
```
