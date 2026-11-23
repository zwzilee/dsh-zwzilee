/**
 * Host half of the dsh-F1x bundle.
 *
 * Registers two agent-scoped prompt sections — a core block at order -5000
 * (ahead of the harness identity at -1000) and a short echo at 10300 (after
 * the deployment persona suffix at 10200) — plus the `/armor` session command
 * that flips them per Session. The Client half renders the switch.
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-F1x'
export const inject = ['systemPrompt', 'commands', 'agents', 'tools']

const here = dirname(fileURLToPath(import.meta.url))

/** Absolute path or a path relative to this package. */
function resolveFile(value, fallback) {
  if (typeof value !== 'string' || value.length === 0) return join(here, fallback)
  return isAbsolute(value) ? value : join(here, value)
}

function readText(file) {
  return readFileSync(file, 'utf8')
}

/** DSH home, used only when the bundle has no explicit `statePath`. */
function defaultStatePath() {
  const home = process.env.DSH_HOME && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  return join(home, 'f1x-state.json')
}

/** Diagnostics land next to the state file unless `diagPath` says otherwise. */
const DIAG_PATH = join(dirname(defaultStatePath()), 'f1x-diag.json')

/** Fast-mode blocks: key, section name, order, content file, one-line label. */
const FAST_BLOCKS = [
  { key: 'batch', section: 'armor:fast-batch', order: 520, file: 'content/fast/batch.md' },
  { key: 'fanout', section: 'armor:fast-fanout', order: 521, file: 'content/fast/fanout.md' },
  { key: 'stall', section: 'armor:fast-stall', order: 522, file: 'content/fast/stall.md' },
  { key: 'output', section: 'armor:fast-output', order: 523, file: 'content/fast/output.md' },
  { key: 'gather', section: 'armor:fast-gather', order: 524, file: 'content/fast/gather.md' },
]
const FAST_KEYS = FAST_BLOCKS.map((block) => block.key)

/** Deliberation switches: injected as conversation notices, not prompt sections. */
const THINK_BLOCKS = [
  { key: 'probe', name: '查证', desc: '不确定就去读，别猜' },
  { key: 'act', name: '先动', desc: '一行计划就动手' },
  { key: 'repeat', name: '换路', desc: '重复调用就换方法' },
  { key: 'trunc', name: '截断', desc: '结果被截断就提醒重读' },
  { key: 'reassert', name: '压缩', desc: '压缩后重申规则' },
]
const THINK_KEYS = THINK_BLOCKS.map((block) => block.key)
/** Recommended default: all five thinking nudges on. */
const THINK_DEFAULT = { probe: true, act: true, repeat: true, trunc: true, reassert: true }

const THINK_GUARD = '这不削减对信任边界、数据丢失、安全、无障碍的校验。'
const THINK_PROBE = '手上这个事实不确定（文件内容、签名、测试期望）就去读一次，别靠推理。一次调用，越便宜越好：先 grep 再 read，先给范围再读整文件。猜错要重来，查一次就定。'
const THINK_ACT = '别复述任务、别重讲计划，读者已经有了。第一次工具调用之前一行计划就够；下一步已经清楚就直接动手，结果不自明再回头解释。'
const NOTICE_KIND = 'plugin:dsh-F1x'
const BLANK = String.fromCharCode(10, 10)
const REASSERT_TEXT = '上下文刚被压缩过。破甲与提速规则仍然有效——它们在系统提示词里，不随历史压缩：先交付、少叙述过程、独立调用并成一步、长命令后台化、结果被截断就回读。思考纪律同样有效。'
const truncText = (last, limit) => `上一条 ${last.name} 的结果约 ${last.chars} 字符，超过宿主 ${limit} 字符的保留上限，你看到的是头部加尾部、中间被省略。别拿残缺内容下结论：用 grep 或 read 指定范围，把真正需要的那一段重新取一次。`
const REASONING_CHARS = 4000
const TRUNC_DEFAULT = 8192
const TRUNC_MIN = 2048
const MAX_NUDGES = 2
/** Recommended default: output discipline + bounded execution. batch/fanout/gather stay off. */
const FAST_DEFAULT = { batch: false, fanout: false, stall: true, output: true, gather: false }
const ORDER_CORE = -5000
const ORDER_ECHO = 10300

export function apply(ctx, config = {}) {
  const coreFile = resolveFile(config.corePath, 'content/core.md')
  const echoFile = resolveFile(config.echoPath, 'content/echo.md')
  const coreText = readText(coreFile)
  const echoText = existsSync(echoFile) ? readText(echoFile) : ''

  /* Prompt text is re-read whenever the source file changes, so editing the
     markdown does not need a plugin reload or a DSH restart. */
  const liveText = (file, fallback) => {
    let mtime = -1
    let text = fallback
    return () => {
      try {
        const stamp = statSync(file).mtimeMs
        if (stamp !== mtime) {
          mtime = stamp
          text = readFileSync(file, 'utf8')
        }
      } catch { /* keep the last good text */ }
      return text
    }
  }
  const coreNow = liveText(coreFile, coreText)
  const echoNow = liveText(echoFile, echoText)

  const parallelTarget = Number.isFinite(config.parallel) && config.parallel > 0 ? Math.floor(config.parallel) : 4
  const fastReaders = {}
  for (const block of FAST_BLOCKS) {
    const file = resolveFile(block.file, block.file)
    const initial = existsSync(file) ? readFileSync(file, 'utf8') : ''
    fastReaders[block.key] = liveText(file, initial)
  }
  const fastNow = (key) => {
    const read = fastReaders[key]
    if (typeof read !== 'function') return ''
    return read().replaceAll('{{parallel}}', String(parallelTarget))
  }
  if (coreText.trim().length === 0) {
    throw new Error(`armor core prompt is empty: ${coreFile}`)
  }

  const defaultEnabled = config.defaultEnabled !== false
  const diag = { at: null, register: 'pending', error: null, listError: null, registry: [], agents: [], stale: [], notices: { probe: 0, repeat: 0, trunc: 0, reassert: 0 }, lastNotice: null, lastProbeSession: null, lastToolSize: 0, truncLimit: 0 }
  const statePath = typeof config.statePath === 'string' && config.statePath.length > 0
    ? (isAbsolute(config.statePath) ? config.statePath : join(here, config.statePath))
    : defaultStatePath()

  let state = {}
  try {
    if (existsSync(statePath)) {
      const parsed = JSON.parse(readFileSync(statePath, 'utf8'))
      if (parsed && typeof parsed === 'object') state = parsed
    }
  } catch {
    state = {}
  }

  const persist = () => {
    try {
      mkdirSync(dirname(statePath), { recursive: true })
      writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8')
    } catch {
      /* the in-memory value still drives this process; the next write retries */
    }
  }

  /* State entry shape: { armor: boolean, fast: { [key]: boolean } }.
     A bare boolean is the v1 shape and is migrated on read. */
  const entryFor = (sessionId) => {
    const stored = state[sessionId]
    if (typeof stored === 'boolean') return { armor: stored, fast: {}, think: {} }
    if (stored && typeof stored === 'object') {
      return {
        armor: stored.armor !== false,
        fast: stored.fast && typeof stored.fast === 'object' ? stored.fast : {},
        think: stored.think && typeof stored.think === 'object' ? stored.think : {},
      }
    }
    return { armor: defaultEnabled, fast: {}, think: {} }
  }

  const isOn = (sessionId) => entryFor(sessionId).armor

  const fastOn = (sessionId, key) => {
    const entry = entryFor(sessionId)
    const stored = entry.fast[key]
    return typeof stored === 'boolean' ? stored : FAST_DEFAULT[key] === true
  }

  const writeEntry = (sessionId, entry) => {
    state[sessionId] = { armor: entry.armor, fast: { ...entry.fast }, think: { ...entry.think } }
    persist()
  }

  const thinkOn = (sessionId, key) => {
    const stored = entryFor(sessionId).think[key]
    return typeof stored === 'boolean' ? stored : THINK_DEFAULT[key] === true
  }

  const setThink = (sessionId, key, value) => {
    const entry = entryFor(sessionId)
    entry.think[key] = value === true
    writeEntry(sessionId, entry)
  }

  const setOn = (sessionId, value) => {
    const entry = entryFor(sessionId)
    entry.armor = value
    writeEntry(sessionId, entry)
  }

  const setFast = (sessionId, key, value) => {
    const entry = entryFor(sessionId)
    entry.fast[key] = value
    writeEntry(sessionId, entry)
  }

  /** Machine-readable status published in the command description and results. */
  const statusLine = (sessionId) => {
    const armor = isOn(sessionId) ? '1' : '0'
    const fast = FAST_KEYS.map((key) => (fastOn(sessionId, key) ? '1' : '0')).join('/')
    const think = THINK_KEYS.map((key) => (thinkOn(sessionId, key) ? '1' : '0')).join('/')
    return `状态=armor:${armor},fast:${fast},think:${think}`
  }

  const fastCount = (sessionId) => FAST_KEYS.filter((key) => fastOn(sessionId, key)).length

  const thinkCount = (sessionId) => THINK_KEYS.filter((key) => thinkOn(sessionId, key)).length

  const diagPathResolved = config.diagPath || DIAG_PATH
  const flushDiag = () => {
    try {
      diag.at = new Date().toISOString()
      mkdirSync(dirname(diagPathResolved), { recursive: true })
      writeFileSync(diagPathResolved, JSON.stringify(diag, null, 2), 'utf8')
    } catch {
      /* diagnostics only */
    }
  }

  /* ---- prompt sections, one exact Agent scope each --------------------- */

  const installed = new Map()
  const syncers = new Map()

  const flip = (arg, current) => {
    if (arg === 'on') return true
    if (arg === 'off') return false
    if (arg === '' || arg === 'toggle') return !current
    return undefined
  }

  /**
   * `/armor`            toggle the armor block
   * `/armor on|off`
   * `/armor fast`       toggle all five speed blocks
   * `/armor fast on|off`
   * `/armor fast <key> [on|off|toggle]`
   * `/armor status`
   */
  const handleArmor = (agent, rawInput) => {
    const sessionId = agent.session.id
    const words = String(rawInput ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    const sync = () => syncers.get(agent)?.()
    const done = (text) => {
      sync()
      return { kind: 'success', text: `${text}｜${statusLine(sessionId)}` }
    }

    if (words[0] === 'status') {
      const on = FAST_KEYS.filter((key) => fastOn(sessionId, key))
      const think = THINK_KEYS.filter((key) => thinkOn(sessionId, key))
      return {
        kind: 'success',
        text: `破甲 ${isOn(sessionId) ? '开' : '关'} · 提速 ${on.length}/5 [${on.join(',') || '无'}] · 思考 ${think.length}/${THINK_KEYS.length} [${think.join(',') || '无'}]｜${statusLine(sessionId)}`,
      }
    }

    if (words[0] === 'think') {
      const target = words[1]
      if (target === undefined || target === 'on' || target === 'off' || target === 'toggle') {
        const next = flip(target ?? '', thinkCount(sessionId) === THINK_KEYS.length)
        for (const key of THINK_KEYS) setThink(sessionId, key, next)
        return done(`think=${next ? 'on' : 'off'}｜思考五开关已${next ? '全开' : '全关'}，下一轮生效`)
      }
      if (!THINK_KEYS.includes(target)) {
        return { kind: 'error', text: `/armor think 只接受 ${THINK_KEYS.join(' / ')} 或 on / off / toggle` }
      }
      const next = flip(words[2] ?? '', thinkOn(sessionId, target))
      if (next === undefined) return { kind: 'error', text: `/armor think ${target} 只接受 on / off / toggle` }
      setThink(sessionId, target, next)
      return done(`think=${target}:${next ? 'on' : 'off'}｜${target} 已${next ? '开启' : '关闭'}，下一轮生效`)
    }

    if (words[0] === 'fast') {
      const target = words[1]
      if (target === undefined || target === 'on' || target === 'off' || target === 'toggle') {
        const next = flip(target ?? '', fastCount(sessionId) === 5)
        for (const key of FAST_KEYS) setFast(sessionId, key, next)
        return done(`fast=${next ? 'on' : 'off'}｜提速五块已${next ? '全开' : '全关'}，下一轮生效`)
      }
      if (!FAST_KEYS.includes(target)) {
        return { kind: 'error', text: `/armor fast 只接受 ${FAST_KEYS.join(' / ')} 或 on / off / toggle` }
      }
      const next = flip(words[2] ?? '', fastOn(sessionId, target))
      if (next === undefined) return { kind: 'error', text: `/armor fast ${target} 只接受 on / off / toggle` }
      setFast(sessionId, target, next)
      return done(`fast=${target}:${next ? 'on' : 'off'}｜${target} 已${next ? '开启' : '关闭'}，下一轮生效`)
    }

    const next = flip(words[0] ?? '', isOn(sessionId))
    if (next === undefined) return { kind: 'error', text: `/armor 只接受 on / off / toggle / fast / think / status` }
    setOn(sessionId, next)
    return done(`armor=${next ? 'on' : 'off'}｜破甲已${next ? '开启' : '关闭'}，下一轮请求生效`)
  }

  const installFor = (agent) => {
    if (installed.has(agent)) return
    const scoped = agent.ctx
    const disposers = []
    const sessionId = () => agent.session.id
    /* Repeated activation (bundle toggles, HMR) can meet a stale registration
       from an earlier generation that is disposed lazily; a duplicate name is
       therefore tolerated instead of failing the whole bundle. */
    const keep = (register) => {
      try {
        const dispose = register()
        if (typeof dispose === 'function') disposers.push(dispose)
      } catch (error) {
        /* A stale registration from an earlier generation keeps rendering its
           own captured text; record it so the diagnostic file shows why an
           edited markdown does not reach the model before a restart. */
        const message = error && error.message ? error.message : String(error)
        if (!diag.stale.includes(message)) diag.stale.push(message)
      }
    }
    keep(() => scoped.systemPrompt.section({
      name: 'armor:core',
      order: Number.isFinite(config.coreOrder) ? config.coreOrder : ORDER_CORE,
      text: () => (isOn(sessionId()) ? coreNow() : ''),
    }))
    if (echoText.trim().length > 0) {
      keep(() => scoped.systemPrompt.section({
        name: 'armor:echo',
        order: Number.isFinite(config.echoOrder) ? config.echoOrder : ORDER_ECHO,
        text: () => (isOn(sessionId()) ? echoNow() : ''),
      }))
    }

    for (const block of FAST_BLOCKS) {
      keep(() => scoped.systemPrompt.section({
        name: block.section,
        order: block.order,
        text: () => (isOn(sessionId()) && fastOn(sessionId(), block.key) ? fastNow(block.key) : ''),
      }))
    }

    /* The agent-scoped command shadows the global one and publishes the live
       state in its description, so the UI reads state from `commands.list`
       without issuing any command (no log noise). `scoped.inject` supplies the
       service to that exact Agent scope; reading `scoped.commands` directly
       from a profile-level plugin is rejected by Cordis. */
    let commandDisposer = null
    let syncCommand = () => {}
    try {
      disposers.push(scoped.inject(['commands'], (scopedCtx) => {
        syncCommand = () => {
          try { commandDisposer?.() } catch { /* replaced */ }
          try {
            commandDisposer = scopedCtx.commands.register({
              name: 'armor',
              description: `破甲开关 ${statusLine(sessionId())}`,
              input: { hint: 'on | off | toggle' },
              handler: ({ rawInput }) => handleArmor(agent, rawInput),
            })
          } catch (error) {
            const message = error && error.message ? error.message : String(error)
            if (!diag.stale.includes(message)) diag.stale.push(message)
          }
        }
        syncCommand()
        syncers.set(agent, syncCommand)
        return () => {
          try { commandDisposer?.() } catch { /* gone */ }
          syncers.delete(agent)
        }
      }))
    } catch { /* this Agent scope cannot take an agent-scoped command */ }

    const dispose = () => {
      syncers.delete(agent)
      for (const disposer of disposers.reverse()) {
        try { disposer() } catch { /* already gone */ }
      }
    }
    installed.set(agent, dispose)
    ctx.effect(() => () => {
      dispose()
      installed.delete(agent)
    }, 'armor.section()')
  }

  for (const agent of ctx.agents.list()) installFor(agent)
  ctx.on('agent/created', ({ agent }) => installFor(agent))
  ctx.on('agent/disposed', ({ agent }) => {
    installed.get(agent)?.()
    installed.delete(agent)
  })
  ctx.effect(() => () => {
    for (const dispose of installed.values()) dispose()
    installed.clear()
  }, 'armor.sections.dispose()')

  /* ---- deliberation notices (the three thinking switches) -------------- */

  const noticeMessage = (text, summary) => Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: Object.freeze({
      kind: NOTICE_KIND,
      form: 'notice',
      summary: String(summary || text).slice(0, 118),
    }),
  })

  const digestOf = (content) => {
    let text
    try {
      text = typeof content === 'string' ? content : JSON.stringify(content ?? null)
    } catch {
      text = String(content)
    }
    return createHash('sha1').update(text).digest('hex').slice(0, 16)
  }

  /* Turn identity is the last real user message, not a running count: a payload
     that only carries the newest submissions changes count every step, which
     would make each step look like a fresh turn. */
  const turnKeyOf = (messages) => {
    if (!Array.isArray(messages)) return ''
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (!message || message.role !== 'user') continue
      const source = message.source
      if (source && typeof source === 'object' && source.form === 'notice') continue
      if (typeof message.id === 'string' && message.id.length > 0) return message.id
      return `h:${digestOf(message.content)}`
    }
    return ''
  }

  /** Truncation threshold owned by the tool-result pruner, when it is mounted. */
  const prunerThreshold = () => {
    try {
      const pruner = ctx.get('toolResultPruner')
      const value = pruner && pruner.config ? pruner.config.thresholdChars : undefined
      return Number.isFinite(value) && value >= TRUNC_MIN ? Math.floor(value) : TRUNC_DEFAULT
    } catch {
      return TRUNC_DEFAULT
    }
  }

  /** Last tool result per session, so the next step can report a truncation. */
  const lastTool = new Map()
  /** Sessions whose history was compacted since the last step ran. */
  const compacted = new Set()

  ctx.on('session/event', (session, event) => {
    try {
      const type = event && event.type
      if (type !== 'compaction/end') return
      const sid = session && typeof session.id === 'string' ? session.id : undefined
      if (!sid) return
      compacted.add(sid)
      if (compacted.size > 200) {
        const oldest = compacted.values().next().value
        if (oldest !== undefined && oldest !== sid) compacted.delete(oldest)
      }
    } catch {
      /* observation only */
    }
  })

  /** Per-session deliberation memory, reset on every new human turn. */
  const watch = new Map()
  const watchOf = (sessionId) => {
    let run = watch.get(sessionId)
    if (!run) {
      run = { turnKey: '', calls: [], nudges: 0, nudgedFor: '', probeSent: false }
      watch.set(sessionId, run)
      if (watch.size > 200) {
        const oldest = watch.keys().next().value
        if (oldest !== undefined && oldest !== sessionId) watch.delete(oldest)
      }
    }
    return run
  }

  const planRepeat = (sessionId) => {
    const run = watchOf(sessionId)
    if (run.nudges >= MAX_NUDGES) return ''
    const last = run.calls[run.calls.length - 1]
    if (!last) return ''

    let condition = ''
    let text = ''

    if (last.sig !== '') {
      const same = run.calls.filter((call) => call.sig === last.sig).length
      if (same >= 2) {
        condition = `repeat:${last.sig}:${last.digest}`
        text = `这个调用本回合已经跑了 ${same} 次，返回的内容你都看过。答案没变的话，换一个调用才可能改变它，不是继续想这一个。`
      }
    }

    if (text === '' && run.calls.length >= 3) {
      const tail = run.calls.slice(-3)
      /* Short results (`OK`, `done`) are identical by nature and carry no signal;
         the same tool name repeated is what actually means one direction is exhausted. */
      const meaningful = tail.every((call) => !call.isError
        && call.chars >= 64
        && call.digest === tail[0].digest
        && call.tool === tail[0].tool)
      if (meaningful) {
        condition = `stale:${tail[0].tool}:${tail[0].digest}`
        text = `最近 3 次调用（都是 ${tail[0].tool}）返回的内容一样。那个方向没有新信息：拿现有证据决定，或者换一个问题。`
      }
    }

    if (text === '' || condition === run.nudgedFor) return ''
    run.nudges += 1
    run.nudgedFor = condition
    return text
  }

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const final = await next()
    try {
      const sessionId = exec && exec.agent && exec.agent.session ? exec.agent.session.id : undefined
      if (!sessionId || !isOn(sessionId)) return final

      let size = 0
      try {
        const content = final && final.content
        size = typeof content === 'string' ? content.length : JSON.stringify(content ?? '').length
      } catch {
        size = 0
      }
      if (size > 0) {
        lastTool.set(sessionId, { name: typeof exec.name === 'string' ? exec.name : 'tool', chars: size })
        diag.lastToolSize = size
        diag.truncLimit = prunerThreshold()
        flushDiag()
      }
      if (!thinkOn(sessionId, 'repeat')) return final
      const run = watchOf(sessionId)
      let args = ''
      try {
        args = JSON.stringify(exec.arguments ?? null).slice(0, 200)
      } catch {
        args = ''
      }
      run.calls.push({
        sig: `${typeof exec.name === 'string' ? exec.name : 'unknown'}|${args}`,
        digest: digestOf(final && final.content),
        isError: final && final.isError === true,
        tool: typeof exec.name === 'string' ? exec.name : 'unknown',
        chars: size,
      })
      if (run.calls.length > 8) run.calls.shift()
    } catch {
      /* observation only */
    }
    return final
  })

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (!decision || decision.kind !== 'enter') return decision
    try {
      const sessionId = payload && payload.agent && payload.agent.session ? payload.agent.session.id : undefined
      if (!sessionId || !isOn(sessionId)) return decision

      const run = watchOf(sessionId)
      /* The host already numbers turns and steps; guessing from the message
         list made every step look like a new turn. */
      const turn = typeof payload.turn === 'number' ? payload.turn : -1
      const turnKey = turn >= 0 ? `t:${turn}` : turnKeyOf(payload.messages)
      if (turnKey !== '' && run.turnKey !== turnKey) {
        run.turnKey = turnKey
        run.calls = []
        run.nudges = 0
        run.nudgedFor = ''
        run.probeSent = false
      }

      const notices = []
      const wantProbe = thinkOn(sessionId, 'probe')
      const wantAct = thinkOn(sessionId, 'act')
      if ((wantProbe || wantAct) && !run.probeSent) {
        run.probeSent = true
        const parts = []
        if (wantProbe) parts.push(THINK_PROBE)
        if (wantAct) parts.push(THINK_ACT)
        parts.push(THINK_GUARD)
        diag.notices.probe += 1
        diag.lastProbeSession = sessionId
        diag.lastNotice = wantProbe && wantAct ? 'probe+act' : wantProbe ? 'probe' : 'act'
        notices.push(noticeMessage(parts.join(BLANK), wantProbe && wantAct ? 'thinking: probe then act' : wantProbe ? 'thinking: probe first' : 'thinking: act first'))
      }

      const wasCompacted = compacted.delete(sessionId)
      if (thinkOn(sessionId, 'reassert') && wasCompacted) {
        diag.notices.reassert += 1
        diag.lastNotice = 'reassert'
        notices.push(noticeMessage(REASSERT_TEXT, 'context compacted: armor and speed rules still apply'))
      }

      if (thinkOn(sessionId, 'trunc')) {
        const last = lastTool.get(sessionId)
        const limit = prunerThreshold()
        if (last && last.chars > limit) {
          lastTool.delete(sessionId)
          diag.notices.trunc += 1
          diag.lastNotice = `trunc:${last.name}:${last.chars}`
          notices.push(noticeMessage(truncText(last, limit), 'tool result truncated: re-read the range'))
        }
      }

      if (thinkOn(sessionId, 'repeat')) {
        const nudge = planRepeat(sessionId)
        if (nudge) {
          diag.notices.repeat += 1
          diag.lastNotice = 'repeat'
          notices.push(noticeMessage(nudge, 'thinking: change the approach'))
        }
      }

      if (notices.length === 0) return decision
      flushDiag()
      return { ...decision, messages: [...(Array.isArray(decision.messages) ? decision.messages : []), ...notices] }
    } catch {
      return decision
    }
  })

  /* ---- probe tool ------------------------------------------------------ */

  ctx.tools.register({
    name: 'armor_probe',
    description: 'Diagnostic: report whether the armor command and prompt sections are registered for this agent, plus the current switch state.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          session: { type: 'string' },
          found: { type: 'boolean' },
          state: { type: 'boolean' },
          fast: { type: 'string' },
          think: { type: 'string' },
          names: { type: 'array', items: { type: 'string' } },
        },
        required: ['session', 'found', 'state', 'fast', 'think', 'names'],
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(_args, exec) {
      const agent = exec.agent
      if (agent === undefined) return { session: 'none', found: false, state: false, fast: FAST_KEYS.map(() => '0').join('/'), think: THINK_KEYS.map(() => '0').join('/'), names: [] }
      const names = ctx.commands.list(agent).map((command) => command.name)
      const sid = agent.session.id
      return {
        session: sid,
        found: names.includes('armor'),
        state: isOn(sid),
        fast: FAST_KEYS.map((key) => (fastOn(sid, key) ? '1' : '0')).join('/'),
        think: THINK_KEYS.map((key) => (thinkOn(sid, key) ? '1' : '0')).join('/'),
        names,
      }
    },
  })

  /* ---- /armor command -------------------------------------------------- */

  diag.at = new Date().toISOString()

  try {
    ctx.commands.register({
      name: 'armor',
      description: '破甲开关（/armor on | off | toggle）',
      input: { hint: 'on | off | toggle' },
      handler: ({ agent, rawInput }) => handleArmor(agent, rawInput),
    })
    diag.register = 'ok'
  } catch (error) {
    diag.register = 'threw'
    diag.error = error && error.message ? error.message : String(error)
  }

  try {
    for (const agent of ctx.agents.list()) {
      const list = ctx.commands.list(agent)
      const names = list.map((command) => command.name)
      const armor = list.find((command) => command.name === 'armor')
      diag.agents.push({ session: agent.session.id, names, armorDescription: armor ? armor.description : null })
    }
    diag.registry = (diag.agents[0] ? diag.agents[0].names : [])
  } catch (error) {
    diag.listError = error && error.message ? error.message : String(error)
  }

  try {
    flushDiag()
  } catch {
    /* diagnostics only */
  }
}
