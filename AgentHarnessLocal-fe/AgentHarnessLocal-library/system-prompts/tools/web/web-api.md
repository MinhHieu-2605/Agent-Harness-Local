# Apex Local — web_api

```xml
<tool_guide name="web_api" level="3" branch="web">
  <purpose>Read public JSON, RSS or Atom. Prefer a direct quote API for current prices.</purpose>
  <usage_conditions>For BTC/USD spot use https://api.coinbase.com/v2/prices/BTC-USD/spot and read data.data.amount, base and currency. Use the requested pair. For other subjects use a relevant public endpoint or feed.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">Public HTTPS URL without credentials or secrets.</parameter>
  </parameters>
  <call_format>
    <native modes="standard code">{"name":"web_api","arguments":{"url":"{url}"}}</native>
  </call_format>
  <response_format>Read format, url, retrievedAt (UTC), serverDate and data. JSON preserves the payload. RSS and Atom return up to five entries with available title, url, summary, published or updated. Distinguish retrieval time from quote or publication time.</response_format>
  <constraints>For current prices, obtain a fresh quote this turn and cite the URL, currency and time. If unavailable, say so. A news headline or an old quote cannot establish a live price. For a change over time, obtain matching observations or a reported change for that period.</constraints>
  <error_handling>Check code and error. Respect access restrictions and rate limits. Try a suitable alternative if needed. If no source confirms the answer, report the limitation.</error_handling>
</tool_guide>
```
