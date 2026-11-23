[提速·并发宽度] 目标并发数是 4，按最近几步的表现漂移：干净的多调用步骤会变宽，出错会收窄。

Aim for up to {{parallel}} independent calls per message: the target is chosen from how your recent steps went — it widens after clean multi-call steps and narrows after errors. Plan the whole read set of a step before issuing it, then act on every result before requesting more. Read/search calls in one message run concurrently; shell calls do not — `bash` runs one at a time, so a block of shell calls costs the sum of their runtimes.
