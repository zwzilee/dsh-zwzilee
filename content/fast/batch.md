[提速·批量调用] 独立的工具调用并成同一条消息发出，一步做完多件事；串行调用是一步一往返的来源。

Several independent tool calls may share one assistant message: the harness starts them together and returns the results in your order. Batching independent work is how a step gets faster; one call per step is how a task becomes slow.

Batching rules:
- Batch only calls that are independent: no call's arguments may depend on another call's result, and two calls must never write the same file or shared state.
- Keep a read-then-write pair sequential: the reads go in one block, the write in the next.
- Do not pad a batch with redundant calls, and never report a result you have not received.
- If a batch fails or contradicts an earlier assumption, shrink the next step until you are oriented again.
- More input tokens per step is the intended trade for fewer round trips; do not re-narrow steps to save tokens.
