// Read-only probe module for the MyChat Companion Bridge spike.
// It exposes field shapes and lengths only; no message, memory, or persona text.
const MAX_EVENTS = 50

export default {
  id: 'mychat-probe',
  name: 'MyChat Bridge Probe',
  version: '0.1.0',
  api: 1,
  description: 'Read-only shape probe for MyChat',
  setup(api) {
    const events = []
    const push = (entry) => {
      events.push(entry)
      if (events.length > MAX_EVENTS) events.shift()
    }

    api.on('activity', (a) => {
      push({
        type: 'activity',
        at: Date.now(),
        kind: a?.kind ?? null,
        chatKind: String(a?.chatId || '').split(':')[0],
        hasUserId: Boolean(a?.userId),
        textLength: typeof a?.text === 'string' ? a.text.length : null,
        hasReply: typeof a?.reply === 'string' && a.reply.length > 0,
        direct: Boolean(a?.direct),
        owner: Boolean(a?.owner),
        keys: Object.keys(a || {}).sort()
      })
    })

    api.on('chat/log', (e) => {
      push({
        type: 'chat/log',
        at: Date.now(),
        t: e?.t ?? null,
        chatKind: String(e?.chatId || '').split(':')[0],
        hasWho: Boolean(e?.who),
        hasUid: Boolean(e?.uid),
        via: e?.via ?? null,
        interactionCount: Array.isArray(e?.interaction) ? e.interaction.length : null,
        hasOriginId: Boolean(e?.originId),
        originIdLength: e?.originId ? String(e.originId).length : 0,
        originIdPrefix: e?.originId ? String(e.originId).slice(0, 4) : null,
        textLength: typeof e?.text === 'string' ? e.text.length : null,
        keys: Object.keys(e || {}).sort()
      })
    })

    api.on('reply/items', (items, meta) => {
      push({
        type: 'reply/items',
        at: Date.now(),
        count: Array.isArray(items) ? items.length : 0,
        kinds: Array.isArray(items) ? items.map((item) => item?.kind) : [],
        metaKeys: Object.keys(meta || {}).sort(),
        chatKind: String(meta?.chatId || '').split(':')[0]
      })
    })

    api.route('/probe/persona', async () => {
      const text = api.core.personas?.current?.() || ''
      const look = api.core.personas?.look?.() || {}
      return {
        ok: true,
        textLength: String(text).length,
        appearanceLength: String(look?.appearance || '').length,
        hasImage: Boolean(look?.image),
        referenceCount: Array.isArray(look?.references) ? look.references.length : 0
      }
    })

    api.route('/probe/events', async () => ({
      ok: true,
      count: events.length,
      list: events.slice(-MAX_EVENTS)
    }))

    api.route('/probe/clear', async () => {
      events.length = 0
      return { ok: true }
    })

    api.log.info('mychat-probe ready')

    return {
      snapshot: () => events.slice(),
      clear: () => {
        events.length = 0
      }
    }
  }
}
