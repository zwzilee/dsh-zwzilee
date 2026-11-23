window.__ModuleLoader__.load({
  id: 'dsh-F1x',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    let ReactDOM = null
    try { ReactDOM = require('react-dom') } catch { ReactDOM = null }

    const DICT = {
      zh: {
        armor: '破甲', on: '开', off: '关', fast: '提速', think: '思考',
        all: '全开', none: '全关', busy: '…',
        title: '破甲 / 提速 / 思考开关',
      },
      en: {
        armor: 'Armor', on: 'On', off: 'Off', fast: 'Speed', think: 'Think',
        all: 'All on', none: 'All off', busy: '…',
        title: 'Armor / speed / thinking switches',
      },
    }

    const BLOCKS = [
      { key: 'batch', name: '批量', desc: '独立调用并成一步' },
      { key: 'fanout', name: '宽度', desc: '目标并发数' },
      { key: 'stall', name: '有界', desc: '长命令后台化加超时' },
      { key: 'output', name: '输出', desc: '少叙述，答案不缩水' },
      { key: 'gather', name: '聚合', desc: '一次抓全读集' },
    ]

    const THINKS = [
      { key: 'probe', name: '查证', desc: '不确定就去读，别猜' },
      { key: 'act', name: '先动', desc: '一行计划就动手' },
      { key: 'repeat', name: '换路', desc: '重复调用就换方法' },
      { key: 'trunc', name: '截断', desc: '结果被截断就重读' },
      { key: 'reassert', name: '压缩', desc: '压缩后重申规则' },
    ]

    const STATUS_RE = /状态=armor:([01])(?:,fast:([0-9/]+))?(?:,think:([0-9/]+))?/

    const flags = (segment) => (segment === undefined ? null : segment.split('/').map((v) => v === '1'))

    const parseStatus = (text) => {
      const raw = String(text || '')
      const m = STATUS_RE.exec(raw)
      if (m) return { armor: m[1] === '1', fast: flags(m[2]), think: flags(m[3]) }
      const legacy = /当前：(开|关)/.exec(raw)
      if (legacy) return { armor: legacy[1] === '开', fast: null, think: null }
      return null
    }

    const box = {
      height: '22px', padding: '0 8px', borderRadius: '11px',
      border: '1px solid var(--dsw-alias-border-l1)',
      background: 'var(--dsw-alias-bg-layer-1)',
      color: 'var(--dsw-alias-label-secondary)', font: 'inherit', fontSize: '12px',
      lineHeight: 1, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '6px',
    }

    const dotOf = (on) => (on === true
      ? 'var(--dsw-alias-state-success-primary)'
      : on === false
        ? 'var(--dsw-alias-state-idle-primary)'
        : 'var(--dsw-alias-border-l2)')

    const EMPTY = { armor: null, fast: null, think: null, busy: false, error: null, ready: false }

    const createStore = (ctx) => {
      const openMap = new Map()
      const stateMap = new Map()
      const subs = new Set()
      const notify = () => { for (const fn of subs) fn() }

      const stateOf = (sid) => stateMap.get(sid) || EMPTY
      const setState = (sid, next) => {
        if (!sid) return
        stateMap.set(sid, Object.assign({}, stateOf(sid), next))
        notify()
      }

      const openOf = (sid) => openMap.get(sid) || { fast: false, think: false }
      const setOpen = (sid, next) => {
        if (!sid) return
        openMap.set(sid, Object.assign({}, openOf(sid), next))
        notify()
      }
      const toggleOpen = (sid, key) => setOpen(sid, { [key]: !openOf(sid)[key] })
      const closeAll = (sid) => setOpen(sid, { fast: false, think: false })

      const storageKey = (sid) => (sid ? `armor.state.${sid}` : '')

      const cache = (sid) => {
        const status = stateOf(sid)
        try {
          const key = storageKey(sid)
          if (key) {
            window.localStorage.setItem(key, JSON.stringify({ armor: status.armor, fast: status.fast, think: status.think }))
          }
        } catch { /* private mode */ }
      }

      const applyStatus = (sid, status) => {
        if (!status) return
        const next = { ready: true }
        if (status.armor !== null && status.armor !== undefined) next.armor = status.armor
        if (status.fast) next.fast = status.fast
        if (status.think) next.think = status.think
        setState(sid, next)
        cache(sid)
      }

      const commands = () => (ctx.remote && ctx.remote.commands) || undefined

      const refresh = (sid) => {
        if (!sid) return
        try {
          const raw = window.localStorage.getItem(storageKey(sid))
          if (raw) {
            const parsed = JSON.parse(raw)
            if (parsed && Array.isArray(parsed.fast)) applyStatus(sid, parsed)
          }
        } catch { /* ignore */ }

        const api = commands()
        if (!api || typeof api.list !== 'function') return
        api.list(sid).then((res) => {
          const list = res && res.ok === true ? res.value : undefined
          if (!Array.isArray(list)) return
          const entry = list.find((item) => item && item.name === 'armor')
          if (!entry) return
          const status = parseStatus(entry.description)
          if (status) applyStatus(sid, status)
        }).catch(() => { /* leave cached values */ })
      }

      const run = async (sid, line) => {
        if (!sid || stateOf(sid).busy) return
        setState(sid, { busy: true, error: null })
        try {
          const api = commands()
          if (!api || typeof api.execute !== 'function') {
            setState(sid, { busy: false, error: 'remote.commands 未注入' })
            return
          }
          const res = await api.execute(sid, line, [])
          if (!res || res.ok !== true) {
            const err = res && res.error
            setState(sid, { busy: false, error: `调用失败：${err ? (err.code || err.message || String(err)) : 'no-result'}` })
            return
          }
          const exec = res.value
          const text = exec && exec.result && typeof exec.result.text === 'string' ? exec.result.text : ''
          const status = parseStatus(text)
          if (status) {
            applyStatus(sid, status)
            setState(sid, { busy: false })
            return
          }
          const isError = exec && exec.result && exec.result.kind === 'error'
          setState(sid, { busy: false, error: isError ? (exec.result.text || '命令失败') : '返回里没有状态' })
        } catch (cause) {
          setState(sid, { busy: false, error: cause && cause.message ? cause.message : String(cause) })
        }
      }

      return { subs, stateOf, openOf, setOpen, toggleOpen, closeAll, refresh, run }
    }

    const useSubscribe = (store) => {
      const [, bump] = React.useState(0)
      React.useEffect(() => {
        const fn = () => bump((n) => n + 1)
        store.subs.add(fn)
        return () => { store.subs.delete(fn) }
      }, [store])
    }

    const makeBar = (store, pick) => (props) => {
      const t = pick()
      const sessionId = props && props.sessionId
      useSubscribe(store)
      React.useEffect(() => { store.refresh(sessionId) }, [store, sessionId])

      const [barEl, setBarEl] = React.useState(null)
      const [rect, setRect] = React.useState(null)

      const state = store.stateOf(sessionId)
      const open = store.openOf(sessionId)
      const anyOpen = open.fast === true || open.think === true
      const { armor, fast, think, busy, error } = state
      const fastCount = fast ? fast.filter(Boolean).length : null
      const thinkCount = think ? think.filter(Boolean).length : null

      /* The panel floats: it is portalled to <body> and positioned from the
         button row's own rectangle, so the dock row keeps its height and the
         activity / usage pills never get pushed around. */
      React.useEffect(() => {
        if (!anyOpen || !barEl) {
          setRect(null)
          return undefined
        }
        const update = () => {
          try {
            setRect(barEl.getBoundingClientRect())
          } catch { /* detached */ }
        }
        update()
        window.addEventListener('resize', update)
        window.addEventListener('scroll', update, true)
        return () => {
          window.removeEventListener('resize', update)
          window.removeEventListener('scroll', update, true)
        }
      }, [anyOpen, barEl])

      React.useEffect(() => {
        if (!anyOpen) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') store.closeAll(sessionId)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [anyOpen, sessionId, store])

      const armorButton = h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': armor === true,
        'aria-label': t.armor,
        title: t.title,
        disabled: busy,
        onClick: () => { store.run(sessionId, '/armor toggle') },
        style: {
          ...box,
          cursor: busy ? 'progress' : 'pointer',
          opacity: busy ? 0.6 : 1,
          border: `1px solid ${error ? 'var(--dsw-alias-state-error-primary)' : armor === false ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-border-l1)'}`,
        },
      },
        h('span', { style: { width: 6, height: 6, borderRadius: '50%', background: dotOf(armor), display: 'inline-block' } }),
        h('span', null, busy ? `${t.armor} ${t.busy}` : armor === null ? t.armor : `${t.armor} ${armor ? t.on : t.off}`),
      )

      const fastButton = h('button', {
        type: 'button',
        'aria-expanded': open.fast,
        title: '提速五块',
        onClick: () => { store.toggleOpen(sessionId, 'fast') },
        style: { ...box, cursor: 'pointer', gap: '5px' },
      },
        h('span', { style: { fontSize: 11 } }, '⚡'),
        h('span', null, fastCount === null ? `${t.fast} —` : `${t.fast} ${fastCount}/${BLOCKS.length}`),
        h('span', { style: { fontSize: 9, opacity: 0.7 } }, open.fast ? '▲' : '▼'),
      )

      const thinkButton = h('button', {
        type: 'button',
        'aria-expanded': open.think,
        title: '思考五开关',
        onClick: () => { store.toggleOpen(sessionId, 'think') },
        style: { ...box, cursor: 'pointer', gap: '5px' },
      },
        h('span', { style: { fontSize: 11 } }, '🧠'),
        h('span', null, thinkCount === null ? `${t.think} —` : `${t.think} ${thinkCount}/${THINKS.length}`),
        h('span', { style: { fontSize: 9, opacity: 0.7 } }, open.think ? '▲' : '▼'),
      )

      const row = h('span', {
        ref: setBarEl,
        style: { display: 'inline-flex', alignItems: 'center', gap: '6px' },
      },
        armorButton, fastButton, thinkButton,
        error ? h('span', {
          title: error,
          style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '11px', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }, error) : null,
      )

      if (!anyOpen || !rect) return row

      const chip = (block, on, line) => h('button', {
        key: block.key,
        type: 'button',
        role: 'switch',
        'aria-checked': on === true,
        title: `${block.name}：${block.desc}`,
        disabled: busy,
        onClick: () => { store.run(sessionId, line) },
        style: {
          display: 'flex', alignItems: 'center', gap: '6px',
          width: '100%', minWidth: 0, boxSizing: 'border-box',
          padding: '3px 7px', borderRadius: '7px',
          border: '1px solid transparent',
          boxShadow: on === true
            ? 'inset 0 0 0 1px var(--dsw-alias-brand-primary)'
            : 'inset 0 0 0 1px var(--dsw-alias-border-l1)',
          background: on === true ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
          color: 'var(--dsw-alias-label-secondary)', font: 'inherit', fontSize: '11px',
          lineHeight: 1.25, textAlign: 'left', cursor: busy ? 'progress' : 'pointer',
        },
      },
        h('span', { style: { width: 6, height: 6, borderRadius: '50%', background: dotOf(on), flex: '0 0 auto' } }),
        h('span', { style: { display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 } },
          h('span', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '11px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, block.name),
          h('span', { style: { fontSize: '10px', opacity: 0.75, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, block.desc),
        ),
      )

      const actions = (onLine, offLine) => h('span', { style: { display: 'inline-flex', gap: '4px', flex: '0 0 auto' } },
        h('button', { type: 'button', disabled: busy, onClick: () => { store.run(sessionId, onLine) }, style: { ...box, height: '20px', padding: '0 7px', fontSize: '10px', cursor: busy ? 'progress' : 'pointer' } }, t.all),
        h('button', { type: 'button', disabled: busy, onClick: () => { store.run(sessionId, offLine) }, style: { ...box, height: '20px', padding: '0 7px', fontSize: '10px', cursor: busy ? 'progress' : 'pointer' } }, t.none),
      )

      const group = (label, children, bar) => h('span', {
        style: { display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 },
      },
        h('span', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
          h('span', { style: { fontSize: '10px', opacity: 0.7 } }, label),
          h('span', { style: { flex: '1 1 auto' } }),
          bar,
        ),
        h('span', {
          style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(108px, 1fr))', gap: '5px', minWidth: 0 },
        }, ...children),
      )

      const parts = []
      if (open.fast) {
        parts.push(group(t.fast, BLOCKS.map((block, index) => chip(block, fast ? fast[index] : null, `/armor fast ${block.key} toggle`)), actions('/armor fast on', '/armor fast off')))
      }
      if (open.think) {
        parts.push(group(t.think, THINKS.map((block, index) => chip(block, think ? think[index] : null, `/armor think ${block.key} toggle`)), actions('/armor think on', '/armor think off')))
      }

      const right = Math.max(12, Math.round(window.innerWidth - rect.right))
      const bottom = Math.max(12, Math.round(window.innerHeight - rect.top + 10))

      const panelStyle = {
        display: 'flex', flexDirection: 'column', gap: '7px',
        padding: '8px 9px', boxSizing: 'border-box',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.22)',
      }

      const floating = h('span', {
        role: 'dialog',
        'aria-label': '破甲 / 提速 / 思考开关',
        style: Object.assign({
          position: 'fixed', zIndex: 1001,
          right: `${right}px`, bottom: `${bottom}px`,
          width: 'min(520px, calc(100vw - 24px))',
        }, panelStyle),
      }, ...parts)

      if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined') {
        return h(React.Fragment, null,
          row,
          ReactDOM.createPortal(h(React.Fragment, null,
            h('div', {
              onClick: () => { store.closeAll(sessionId) },
              style: { position: 'fixed', inset: 0, zIndex: 1000 },
            }),
            floating,
          ), document.body),
        )
      }

      /* No portal available: fall back to an inline block below the row. */
      return h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } },
        row,
        h('span', { style: Object.assign({ width: '100%', marginTop: '3px' }, panelStyle) }, ...parts),
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands'],
      apply(ctx) {
        const pick = () => {
          try {
            const snapshot = ctx.locale.getLocale()
            const id = snapshot && (snapshot.id || snapshot.locale) ? String(snapshot.id || snapshot.locale) : 'zh'
            return id.toLowerCase().startsWith('zh') ? DICT.zh : DICT.en
          } catch {
            return DICT.zh
          }
        }

        const store = createStore(ctx)
        const Bar = makeBar(store, pick)

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'armor-switch', order: 2, label: 'Armor',
        }, Bar))

        ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
          name: 'conversation.hero.options', id: 'armor-hero-switch', order: 0, label: 'Armor',
        }, Bar))
      },
    }
  },
})
