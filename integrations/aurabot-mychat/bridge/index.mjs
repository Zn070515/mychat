// MyChat Companion Bridge: projects Aurabot delivery facts to the gateway.
// It only sends ACKs and never forwards message, memory, or persona content.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const GATEWAY = 'http://10.66.66.1:18080'
const REPLY_WINDOW_MS = 10 * 60 * 1000

export default {
  id: 'mychat-bridge',
  name: 'MyChat Bridge',
  version: '0.1.0',
  api: 1,
  description: 'Project runtime acceptance and reply state to MyChat',
  setup(api) {
    const accepted = new Map()
    let token = ''

    try {
      token = readFileSync(join(api.dataDir(), 'gateway.token'), 'utf8').trim()
    } catch (error) {
      api.log.warn('mychat-bridge: gateway token missing, ACKs disabled')
    }

    async function ack(seq, state) {
      if (!token) return false
      try {
        const response = await fetch(`${GATEWAY}/v1/delivery/ack`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ seq, state }),
          signal: AbortSignal.timeout(4000)
        })
        if (!response.ok) {
          api.log.warn(`mychat-bridge: ack ${state} seq=${seq} -> ${response.status}`)
          return false
        }
        return true
      } catch (error) {
        api.log.warn(`mychat-bridge: ack ${state} seq=${seq} failed: ${error.message}`)
        return false
      }
    }

    api.on('chat/log', (event) => {
      // Inbound records carry uid; outbound records only carry who.
      if (!event?.chatId || !event?.mid || !event?.uid) return
      const seq = Number(String(event.mid).replace(/[^0-9]/g, ''))
      if (!Number.isInteger(seq) || seq <= 0) return

      accepted.set(String(event.chatId), { seq, at: Date.now(), replied: false })
      void ack(seq, 'accepted')
    })

    function markReplied(chatId) {
      const key = String(chatId || '')
      const state = accepted.get(key)
      if (!state || state.replied) return
      if (Date.now() - state.at > REPLY_WINDOW_MS) {
        accepted.delete(key)
        return
      }
      void ack(state.seq, 'replied').then((ok) => {
        if (ok) state.replied = true
      })
    }

    api.on('reply/items', (items, meta) => markReplied(meta?.chatId))
    api.on('activity', (activity) => {
      if (activity?.kind === 'out') markReplied(activity?.chatId)
    })

    api.route('/bridge/status', async () => ({
      ok: true,
      pending: [...accepted.entries()].map(([chatId, state]) => ({
        chatId,
        seq: state.seq,
        replied: state.replied,
        ageMs: Date.now() - state.at
      }))
    }))

    api.log.info('mychat-bridge ready')

    return {
      status: () => [...accepted.entries()]
    }
  }
}
