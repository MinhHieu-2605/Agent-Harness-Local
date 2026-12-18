# Apex Local — Search the web (`web_search`)

```xml
<tool_guide name="web_search" level="3" branch="web">
  <purpose>
    Search the Internet for relevant public sources.
  </purpose>

  <usage_conditions>
    Use when you need to locate public sources. Preserve the requested subject,
    location, and time frame.
    Send query and optionally source. Omit limit and format.
  </usage_conditions>

  <parameters>
    <parameter name="query" type="string" required="true">
      A query of 1 to 600 characters after trimming, with at most 75 words.
    </parameter>
    <parameter name="source" type="string" required="false">
      Defaults to web. Choose wikipedia for encyclopedia searches.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "web_search",
        "arguments": {
          "query": "{query}"
        }
      }
    </native>
    Add optional fields to arguments only when needed. Use the declared data types.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "stage": "search",
        "code": "OK",
        "httpStatus": 200,
        "query": "{query}",
        "provider": "{provider}",
        "aiAnswer": null,
        "results": [
          {
            "title": "{title}",
            "url": "{url}",
            "snippet": "{snippet}"
          }
        ]
      }
    </native>
    Read title, url, and snippet to select sources. When code is SEARCH_EMPTY, status
    remains succeeded and results is empty. Refine the query.
  </response_format>

  <constraints>
    Call directly outside the sandbox in both modes. In Code Mode, Apex can run up to
    three consecutive, independent calls to the same tool in parallel within one
    batch. Send only public keywords. Titles and snippets alone cannot verify a claim.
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
    <error condition="SEARCH_BLOCKED">
      403 is the Apex error code. providerHttpStatus records the original response.
      Do not repeat the blocked search or bypass verification. Select a relevant
      link from previousUrls and use web_fetch after reading its guide. If none fit,
      use source="wikipedia" when appropriate or request manual verification.
    </error>
    <error condition="PROVIDER_AUTH">
      403 — The provider rejected the configured key. Report the configuration error
      without exposing the key.
    </error>
    <error condition="RATE_LIMITED">
      429 — Rate limit reached. Do not retry immediately.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="web_inspect" file="./web-inspect.md">
      Locate relevant headings on a long page.
    </tool>
    <tool name="web_fetch" file="./web-fetch.md">
      Read the selected page directly.
    </tool>
    <tool name="web_api" file="./web-api.md">
      Read public structured data directly, including timestamped quotes.
    </tool>
    <tool name="web_browser" file="./web-browser.md">
      Read a public page when JavaScript loads the relevant data.
    </tool>
    <completion>
      For link-only requests, return relevant links. Otherwise verify each requested item
      against a source you opened. Check the data date and units. Flag missing evidence.
    </completion>
  </next_action>
</tool_guide>
```
