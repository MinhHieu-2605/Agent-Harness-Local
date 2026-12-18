# Apex Local — Inspect page structure (`web_inspect`)

```xml
<tool_guide name="web_inspect" level="3" branch="web">
  <purpose>
    Read a page's title and headings to identify sections worth reading.
  </purpose>

  <usage_conditions>
    Use when you have a URL and need to select a specific section before reading.
  </usage_conditions>

  <parameters>
    <parameter name="url" type="string" required="true">
      Public HTTPS URL on the default port, provided by the user or found in search
      results.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "web_inspect",
        "arguments": {
          "url": "{url}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "stage": "inspect",
        "code": "OK",
        "httpStatus": 200,
        "title": "{title}",
        "url": "{url}",
        "articles": [
          {"title": "{article_title}", "url": "{article_url}"}
        ],
        "headings": [
          {
            "id": "{id}",
            "level": 1,
            "title": "{heading}"
          }
        ]
      }
    </native>
    Each entry in headings contains id, level, and title. Copy the relevant id
    exactly. If headings is empty, you can still read the page with web_fetch.
    On news indexes, articles lists up to six candidate links from the same site.
    Read relevant articles with web_fetch before citing them. Check the event date.
  </response_format>

  <constraints>
    Call directly outside the sandbox in both modes. In Code Mode, Apex can run up to
    three consecutive, independent calls to the same tool in parallel within one
    batch. Use section IDs only with their original URL. A heading alone cannot verify
    unread content.
  </constraints>

  <error_handling>
    When status is error, read httpStatus, code, and error. If repeatSkipped is true,
    switch sources or adjust the request.
    <error condition="INVALID_INPUT">
      400 — Check the input.
    </error>
    <error condition="RESPONSE_TOO_LARGE">
      413 — Choose a smaller document.
    </error>
    <error condition="WEB_TIMEOUT">
      504 — The request timed out. The source may still contain relevant data. Try
      another source.
    </error>
    <error condition="UPSTREAM_ERROR">
      502 — Review the service error and select another available source.
    </error>
    <error condition="URL_BLOCKED">
      403 — Stop accessing addresses outside the public web.
    </error>
    <error condition="PAGE_BLOCKED">
      403 — The page denied access. Choose another public source.
    </error>
    <error condition="PAGE_NOT_FOUND">
      404 — Check the URL or find a replacement source.
    </error>
    <error condition="PAGE_UNREADABLE">
      422 — Text extraction failed. Find a readable version.
    </error>
    <error condition="UNSUPPORTED_CONTENT">
      422 — Choose HTML, plain text, or Markdown.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="web_fetch" file="./web-fetch.md">
      Use the returned url and pass id as section_id to read the selected section.
    </tool>
    <tool name="web_search" file="./web-search.md">
      Find another page if the source is unsuitable.
    </tool>
    <completion>
      Stop inspecting once the relevant section is identified or the requested outline
      is complete.
    </completion>
  </next_action>
</tool_guide>
```
