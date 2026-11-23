[提速·有界调用] 会阻塞的东西一律后台化或加超时，不要让它占掉一整步。

Bounded calls:
- Never start a server, watcher, tail, or REPL in the foreground: use `run_in_background: true` (or `nohup … &`) and read it in a later step.
- Prefer a narrow probe (one path, one pattern, head/tail, `--max-count`) to a full sweep, and give anything that could block an explicit timeout.
- Write long, quoted, or multi-line commands to a file and run that file instead of pasting a heredoc: malformed arguments cost the whole round trip.
- After a cancelled or malformed call, change the command before retrying; the same call fails the same way.
