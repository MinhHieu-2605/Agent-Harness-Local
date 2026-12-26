```xml
<skill_example name="web-research" layer="4" section="examples">
  <case name="news"><request>Today’s news roundup</request><step>Search by local date. Open each original article, distinguish publication and event times, and cite each article.</step></case>
  <case name="reference"><request>Find the ebook release date for Pride and Prejudice</request><step>Open Gutenberg record 1342 with web_fetch and focus = Release Date. Use that field for the ebook date and cite the record.</step></case>
  <case name="learn-a-concept"><request>What is an embedded system?</request><step>Search once for embedded system with source = wikipedia. Read the matching article and explain in the user’s language with its URL.</step></case>
  <case name="verify-a-study-claim"><request>What does a group-study survey establish?</request><step>Find the paper by title or DOI. Check sampling, grade measures and results; report association if the design cannot establish causation.</step></case>
  <case name="history"><request>How did a technology originate?</request><step>Plan to explain motivation, creators and milestones. Read the history section, verify dates and distinguish announcement from release. Cite the timeline and explain why each change mattered.</step></case>
</skill_example>
```
