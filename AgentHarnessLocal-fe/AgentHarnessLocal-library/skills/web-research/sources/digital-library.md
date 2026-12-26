```xml
<skill_guide name="web-sources" layer="3" section="digital-library">
  <purpose>Verify a catalog record or read a specific digitized edition.</purpose>
  <instruction>Search by author, title and edition. For a long record, call web_fetch with the required field as focus. For content, open the full text or scan and select the chapter, page or item.</instruction>
  <api_calls>
    <instruction>Open the web_api guide once. Use the matching API call below and replace the example terms with URL-encoded values from the request.</instruction>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_api"}}</call>
    <source name="open-library">Use title and author for a known book, q for broad search, or isbn for an exact edition search. Inspect data.docs and link to https://openlibrary.org plus the returned key. first_publish_year is for the work. Read an accessible edition before summarizing the text.</source>
    <call stage="open-library"><![CDATA[{"name":"web_api","arguments":{"url":"https://openlibrary.org/search.json?title=pride%20and%20prejudice&author=jane%20austen&limit=2&fields=key,title,author_name,first_publish_year"}}]]></call>
  </api_calls>
  <resources>
    <source name="Project Gutenberg" url="https://www.gutenberg.org/">Open the ebook record and choose the online edition when you need its text.</source>
    <source name="Library of Congress" url="https://guides.loc.gov/">Browse by subject, then open the specific catalog record or digitized item.</source>
    <source name="Europeana" url="https://www.europeana.eu/en">Find an object, check its holding institution and open the provider record for details.</source>
  </resources>
  <instruction>These addresses are starting points. If the item URL is unknown, call web_search with the subject and site:domain. Open the matching item with web_fetch; call web_inspect first for a long page. Check full-text access on the individual page.</instruction>
  <example>
    <url>https://www.gutenberg.org/ebooks/1342</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://www.gutenberg.org/ebooks/1342","focus":"Release Date"}}</call>
    <task>For ebook 1342, read About this eBook and Release Date to identify the digital edition. For chapter 1, open Read online now, run web_inspect on the full-text URL and use web_fetch on the returned heading.</task>
  </example>
  <output>Record the item ID, edition and location read. Distinguish the digital release date from the work’s publication date.</output>
</skill_guide>
```
