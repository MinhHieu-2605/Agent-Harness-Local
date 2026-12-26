```xml
<skill_guide name="web-sources" layer="3" section="wikipedia">
  <purpose>Identify the subject, find terminology and follow references.</purpose>
  <instruction>Read the lead to check the subject. Use web_inspect for headings, then web_fetch with a returned section_id. Follow the citation attached to the claim; if only the note number is visible, search by title, author or DOI.</instruction>
  <instruction>For a concept suited to Wikipedia, translate the topic into English, call web_search once with source=wikipedia, then read the matching article. Use wikipedia-vi only if the user requests Vietnamese Wikipedia or Vietnamese-language sources. Reply in the user’s language.</instruction>
  <resources>
    <source name="Wikipedia" url="https://en.wikipedia.org/">Identify the topic, collect terminology and follow citations.</source>
    <source name="Britannica" url="https://www.britannica.com/">Find definitions and background. Check the accessible portion and any author or editor information.</source>
    <source name="Encyclopedia.com" url="https://www.encyclopedia.com/">Check the original reference work and edition for each entry.</source>
    <source name="Citizendium" url="https://en.citizendium.org/wiki/Welcome_to_Citizendium">Check the editorial status and references of the individual entry.</source>
    <source name="Scholarpedia" url="https://www.scholarpedia.org/article/Scholarpedia%3AAbout">Find science or mathematics overviews. Check authors, publication status and cited primary work.</source>
    <source name="Internet Encyclopedia of Philosophy" url="https://iep.utm.edu/">Find philosophical concepts and arguments. Read the relevant section and bibliography.</source>
    <source name="HowStuffWorks" url="https://www.howstuffworks.com/">Find explanations of how things work. Verify specifications in technical documentation or original research.</source>
    <source name="Investopedia" url="https://www.investopedia.com/">Look up financial terminology. For figures, regulation or time-sensitive facts, open the original report or official instrument.</source>
    <source name="Wikiwand" url="https://www.wikiwand.com/">When it presents Wikipedia content, count the two pages as the same source and follow the original entry and references.</source>
  </resources>
  <instruction>These addresses are starting points. If the item URL is unknown, call web_search with the subject and site:domain. Open the matching item with web_fetch; call web_inspect first for a long page. Check full-text access on the individual page.</instruction>
  <example>
    <url>https://en.wikipedia.org/wiki/Pride_and_Prejudice</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_inspect"}}</call>
    <call stage="read-page">{"name":"web_inspect","arguments":{"url":"https://en.wikipedia.org/wiki/Pride_and_Prejudice"}}</call>
    <task>In Pride and Prejudice, use Publication history to find leads about editions. To verify a publication year, open the cited work and read the relevant passage.</task>
  </example>
  <output>Record the standard name, section read and source to open next. Cite Wikipedia directly when describing the article itself or using it for an overview.</output>
</skill_guide>
```
