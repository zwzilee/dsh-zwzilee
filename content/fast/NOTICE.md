# 来源与许可

这五个文本块来自 **dsh-fast-mode v1.7.31**
（https://github.com/regrevia/dsh-fast-mode，MIT License，Copyright (c) regrevia），
取 `src/guidance.js` 中的 BATCH_RULES / FANOUT / STALL_RULES / OUTPUT_LIGHT / PREFETCH+GATHER 五段原文，
仅做两处改动：

1. 每块顶部加一行中文用途说明，便于开关面板对应。
2. `FANOUT` 里的 `{n}` 改为 `{{parallel}}`，由 `cordis.patch.yml` 的 `parallel` 配置替换（默认 4）。

原始文本未做删改。执行层机制（stall guard 取消调用、readCache、compactResults、
shell_parallel 工具）均未移植，本插件保持纯提示词。
