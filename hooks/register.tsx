import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'

import type { PmStatus } from '../types'

const status = atom({ plugin: 'prompt-master-xs', key: 'status' } as const, 'idle' as PmStatus)
const original = atom({ plugin: 'prompt-master-xs', key: 'original' } as const, null as string | null)

const SYSTEM = `You are Prompt Master. Rewrite the user's rough draft into a clear, high quality prompt for Claude.

Rules:
- Keep the user's intent, facts, names, numbers, file paths and language (English or Spanish) exactly.
- Make it specific: state the goal, relevant context, constraints, and the desired output format.
- If the draft implies a deliverable (email, table, code, macro, itinerary), name the format explicitly.
- Add a short "Ask me if" line only when something essential is genuinely ambiguous.
- Do not invent facts. Do not answer the prompt. Do not add preamble or commentary.
- Never use em dashes or en dashes.
- Keep it as short as it can be while complete. A one line ask stays a few lines, not an essay.

Return ONLY the rewritten prompt text.`

async function run($: EngineInterface) {
    if ((await read($, status)) === 'working') return
    const { text } = await $.prompt.read()
    const draft = text.trim()
    if (!draft) {
      $.ui.toast('Prompt Master: type a rough prompt first')
      return
    }
    await update($, status, () => 'working')
    $.ui.status('Prompt Master: rewriting...')
    const r = await $.model.complete({
      model: 'sonnet',
      system: SYSTEM,
      prompt: `<draft>\n${draft}\n</draft>`,
      maxTokens: 2000,
      effort: 'low',
    })
    $.ui.status(undefined)
    if (!r.isAnswered) {
      await update($, status, () => 'error')
      $.ui.toast(`Prompt Master failed (${r.reason})`)
      return
    }
    const better = r.text.trim().replace(/^<\/?draft>/g, '').trim()
    await update($, original, () => text)
    await $.prompt.fill({ text: better, mode: 'replace' })
    await update($, status, () => 'done')
  }

async function undo($: EngineInterface) {
    const prev = await read($, original)
    if (prev === null) return
    await $.prompt.fill({ text: prev, mode: 'replace' })
    await update($, original, () => null)
    await update($, status, () => 'idle')
  }


export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pm',
      description: 'Prompt Master: rewrite the draft in the prompt box into a better prompt',
    })
    return next(e)
  })

  on('command.run', { command: 'pm' }, async $ => {
    void run($)
    return { text: 'Prompt Master is rewriting your draft.' }
  })

  // Once sent, clear the undo state so the band resets.
  on('prompt.submit', async ($, e, next) => {
    try {
      await update($, original, () => null)
      await update($, status, () => 'idle')
    } catch {
      // never block a send over UI state
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.props.isWorking) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const s = await read($, status)
    const prev = await read($, original)

    return (
      <Box>
        <Button
          key="pm"
          variant="primary"
          label={s === 'working' ? 'Rewriting...' : '✨ Prompt Master'}
          onPress={() => run($)}
        />
        {prev !== null && (
          <Button key="undo" label="Undo" onPress={() => undo($)} />
        )}
        {s === 'done' && <Text dimColor> rewritten, review then send</Text>}
        {s === 'error' && <Text color="red"> failed, try again</Text>}
      </Box>
    )
  })
}
