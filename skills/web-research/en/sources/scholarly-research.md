```xml
<skill_guide name="web-sources" layer="3" section="scholarly-research">
  <purpose>Assess what a study supports.</purpose>
  <instruction>Check whether you are reading a preprint or a published version. Use web_inspect to locate methods, results or limitations, then web_fetch the relevant section. Check study design, sample and measured outcome.</instruction>
  <example>
    <url>https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206830</url>
    <call stage="open-guide">{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_inspect"}}</call>
    <call stage="read-page">{"name":"web_inspect","arguments":{"url":"https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206830"}}</call>
    <task>On the PLOS ONE example, locate the methods and results sections. Check the study population before interpreting a number or conclusion.</task>
  </example>
  <output>Record the design, measured outcome and limitations. Disclose abstract-only access. Describe association where the design cannot establish causation.</output>
</skill_guide>
```
