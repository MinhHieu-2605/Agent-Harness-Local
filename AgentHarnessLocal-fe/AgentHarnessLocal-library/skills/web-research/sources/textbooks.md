```xml
<skill_guide name="web-sources" layer="3" section="textbooks">
  <purpose>Read a definition, its assumptions and an example at the right level.</purpose>
  <instruction>Match the book, chapter and learner’s level. Use learning objectives for orientation, then open the definition and an example. If extraction loses mathematical notation, check the public rendered page or another edition.</instruction>
  <example>
    <url>https://openstax.org/books/calculus-volume-1/pages/3-1-defining-the-derivative</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</call>
    <call stage="read-page">{"name":"web_fetch","arguments":{"url":"https://openstax.org/books/calculus-volume-1/pages/3-1-defining-the-derivative"}}</call>
    <task>In Calculus Volume 1 section 3.1, use Learning Objectives to establish scope, then find the limit-based definition and an example in that section.</task>
  </example>
  <output>State the conditions and explain with a short example. Cite the section page you read.</output>
</skill_guide>
```
