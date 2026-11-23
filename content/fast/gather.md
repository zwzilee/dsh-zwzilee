[提速·聚合抓取] 请求已经点名的目标一次性全取；目标多或问聚合值时，一条命令出结果。

If the evidence already implies which file, search or status check the next step will need, fetch it in this same block: a wasted read costs a few hundred input tokens, an extra round trip costs a whole step.

Gather in one block: before your first call, list every independent target this request already names. Put all of them in the first block — do not split a known read set across steps, and do not read one item only to decide what to read next unless the request is genuinely sequential. Extra input tokens per step are the intended trade; an extra round trip is the cost you are removing. A dependent chain stays in `bash`; no two jobs may write the same file.
- When the target set is large (roughly more than ten items) or the answer is an aggregate (a count, a total, a set intersection), reach for one bounded command or search — `rg -c`, `grep -r`, `wc -l`, or a short script that only prints — instead of reading every file. A wide read set is itself a slow step, and the aggregate usually fits in one command.
