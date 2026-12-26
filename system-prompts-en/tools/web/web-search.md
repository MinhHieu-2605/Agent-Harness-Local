```xml
<tool_guide name="web_search" level="3" branch="web">
  <purpose>Find relevant public sources.</purpose>
  <usage_conditions>Use when you need to locate web sources.</usage_conditions>
  <parameters>
    <parameter name="query" type="string" required="true">Nonempty search text, up to 600 characters and 75 words.</parameter>
    <parameter name="source" type="string" required="false">web defaults to general search. wikipedia searches English Wikipedia; translate your query to English. Use wikipedia-vi only if the user asks for Vietnamese Wikipedia or Vietnamese sources.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_search">
        <argument name="query" type="string" required="true"/>
        <argument name="source" type="string" required="false"/>
      </command>
      Call web_search with {"query":"search terms"}. Replace "search terms" with the topic and relevant dates.
    </native></call_format>
  <example>{"name":"web_search","arguments":{"query":"embedded system","source":"wikipedia"}}</example>
  <response_format>
    Page, source, and data fields describe successful responses. On failure, use the fields actually returned.
    <fields>
      <field name="webProgress" type="object">Current task progress. Use next when relevant to the request.</field>
      <field name="status" type="string">succeeded on completion or error on failure.</field>
      <field name="error" type="string, when present">Failure details.</field>
      <field name="repeatSkipped" type="boolean, when present">A repeated call was skipped.</field>
      <field name="code" type="string">Result code. SEARCH_EMPTY indicates an empty list.</field>
      <field name="httpStatus" type="integer">HTTP status code.</field>
      <field name="query" type="string">Submitted query.</field>
      <field name="provider" type="string">Search provider.</field>
      <field name="results" type="array">Items containing title, url, and snippet.</field>
      <field name="nextAction" type="string">Next step for opening a result or recovering from an empty search.</field>
    </fields>
  </response_format>
  <constraints>Send only public information. Use titles and snippets to select sources, then open the source to verify claims.</constraints>
  <error_handling>Read code and error. If blocked or rate-limited, choose another suitable source and respect access restrictions.</error_handling>
  <next_action>Follow nextAction. For a relevant result, call read_tool_guide with {"branch":"web","tool":"web_fetch"} if needed, then call web_fetch with the exact results[].url to verify the source.</next_action>
</tool_guide>
```
