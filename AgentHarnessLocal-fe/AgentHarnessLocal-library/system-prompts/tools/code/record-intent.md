# Apex Local — Record task intent (`record_intent`)

```xml
<tool_guide name="record_intent" level="3" branch="code">
  <purpose>
    Record the goal, target, constraints, deliverable, and next action.
  </purpose>

  <usage_conditions>
    When a complex task needs a recorded goal, call once before the first action.
    Skip for simple requests.
  </usage_conditions>

  <parameters>
    <parameter name="intent" type="string" required="true">
      A concise goal in the user's language.
    </parameter>
    <parameter name="target" type="string" required="true">
      The target or scope of the work.
    </parameter>
    <parameter name="constraints" type="array" required="true">
      An array of up to six strings of at most 320 bytes each. Use [] if no
      constraints apply.
    </parameter>
    <parameter name="deliverable" type="string" required="true">
      The result the user expects.
    </parameter>
    <parameter name="next_action" type="string" required="true">
      Choose answer (respond), web (research), workspace (inspect the project), action
      (perform an operation), or clarify (ask a question).
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "record_intent",
        "arguments": {
          "intent": "{intent}",
          "target": "{target}",
          "constraints": [
            "{constraint}"
          ],
          "deliverable": "{deliverable}",
          "next_action": "{next_action}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "recorded",
        "task": {
          "intent": "{intent}",
          "target": "{target}",
          "constraints": [
            "{constraint}"
          ],
          "deliverable": "{deliverable}",
          "next_action": "{next_action}"
        },
        "guidance": "{guidance}"
      }
    </native>
    The task field contains the recorded values. If status is already_recorded,
    continue without repeating this call.
  </response_format>

  <constraints>
    Each of intent, target, and deliverable is limited to 600 bytes. Descriptions and
    individual constraints must be nonempty and free of control characters. Recording
    intent grants no execution permissions.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="invalid_arguments">
      Check all five fields, length limits, array type, and next_action value.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="web_search" file="../web/web-search.md">
      Find sources when public information is needed.
    </tool>
    <tool name="web_fetch" file="../web/web-fetch.md">
      Read a known public URL.
    </tool>
    <tool name="list_files" file="./list-files.md">
      Inspect the project structure if needed.
    </tool>
    <completion>
      Proceed with the chosen action. Recording the goal alone does not complete the
      task.
    </completion>
  </next_action>
</tool_guide>
```
