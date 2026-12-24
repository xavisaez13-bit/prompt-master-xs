import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface } from 'claude-code'

import type { PmStatus } from '../types'

const status = atom({ plugin: 'prompt-master-xs', key: 'status' } as const, 'idle' as PmStatus)
const original = atom({ plugin: 'prompt-master-xs', key: 'original' } as const, null as string | null)

const message = atom({ plugin: 'prompt-master-xs', key: 'message' } as const, null as string | null)
const unplaced = atom({ plugin: 'prompt-master-xs', key: 'unplaced' } as const, null as string | null)

const NO_DRAFT =
  "Can't see any text in the prompt box. If you did type something, this screen isn't connected to the button yet: send /pm followed by your rough prompt instead."
const USAGE = 'Type your rough prompt after the command, for example: /pm email Yana, the file is late, polite but firm'

const SYSTEM = `You are Prompt Master. Rewrite the user's rough draft into a clear, high quality prompt for Claude.

Rules:
- Keep the user's intent, facts, names, numbers, file paths and language (English or Spanish) exactly.
- Make it specific: state the goal, relevant context, constraints, and the desired output format.
- If the draft implies a deliverable (email, table, code, macro, itinerary), name the format explicitly.
- Add a short "Ask me if" line only when something essential is genuinely ambiguous.
- Keep placeholders such as [Image #1] or [Pasted text #1 +20 lines], and @file mentions, exactly as written.
- Do not invent facts. Do not answer the prompt. Do not add preamble or commentary.
- Never use em dashes or en dashes.
- Keep it as short as it can be while complete. A one line ask stays a few lines, not an essay.

Return ONLY the rewritten prompt text.`

type Rewrite = { text: string } | { error: string }

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function rewrite($: EngineInterface, draft: string): Promise<Rewrite> {
  try {
    const r = await $.model.complete({
      model: 'sonnet',
      system: SYSTEM,
      prompt: `<draft>\n${draft}\n</draft>`,
      maxTokens: 8000,
      effort: 'low',
    })
    if (!r.isAnswered) {
      const detail = r.reason === 'api-error' ? `${r.error}${r.status === null ? '' : `, ${r.status}`}` : r.reason
      return { error: `The rewrite failed (${detail}). Your draft is unchanged.` }
    }
    const text = r.text.trim().replace(/^<draft>\s*/, '').replace(/\s*<\/draft>$/, '').trim()
    return text ? { text } : { error: 'The rewrite came back empty. Your draft is unchanged.' }
  } catch (error) {
    return { error: `The rewrite failed (${reasonOf(error)}). Your draft is unchanged.` }
  }
}

async function show($: EngineInterface, next: PmStatus, line: string | null, text: string | null) {
  await update($, message, () => line)
  await update($, unplaced, () => text)
  await update($, status, () => next)
}

// The button. Every way out of here leaves a line in the band.
async function run($: EngineInterface) {
  if ((await read($, status)) === 'working') return
  try {
    const { text: before } = await $.prompt.read()
    if (!before.trim()) {
      await show($, 'error', NO_DRAFT, null)
      return
    }
    await show($, 'working', null, null)
    const r = await rewrite($, before.trim())
    // The prompt was sent while the rewrite ran: there is nothing left to replace.
    if ((await read($, status)) !== 'working') return
    if ('error' in r) {
      await show($, 'error', r.error, null)
      return
    }
    const { text: now } = await $.prompt.read()
    if (now !== before) {
      await show($, 'done', 'Your draft changed while I was rewriting, so I left it alone. The rewrite:', r.text)
      return
    }
    const filled = await $.prompt.fill({ text: r.text, mode: 'replace' })
    if (!filled.isFilled) {
      await show($, 'error', `Couldn't put the rewrite in the prompt box (${filled.refusal ?? 'refused'}). Copy it from here:`, r.text)
      return
    }
    await update($, original, () => before)
    await show($, 'done', 'Rewritten. Review, then send.', null)
  } catch (error) {
    await show($, 'error', `Something went wrong (${reasonOf(error)}). Try again, or send /pm followed by your rough prompt.`, null)
  }
}

async function undo($: EngineInterface) {
  const prev = await read($, original)
  if (prev === null) return
  const filled = await $.prompt.fill({ text: prev, mode: 'replace' })
  if (!filled.isFilled) {
    await show($, 'error', `Couldn't restore your draft (${filled.refusal ?? 'refused'}). Copy it from here:`, prev)
    return
  }
  await update($, original, () => null)
  await show($, 'idle', null, null)
}

async function copy($: EngineInterface, surface: RenderSurface) {
  const text = await read($, unplaced)
  if (text === null) return
  const r = await $.ui.copy({ text, surface })
  await update($, message, () => (r.isCopied ? 'Copied. Paste it into the prompt box.' : `Couldn't copy (${r.reason}). Select the text and copy it:`))
}

// /pm <rough prompt>. The answer always carries the rewrite, so it is never
// lost where the prompt box can't be filled.
async function runCommand($: EngineInterface, args: string): Promise<string> {
  const draft = args.trim()
  if (!draft) return USAGE
  const r = await rewrite($, draft)
  if ('error' in r) return r.error.replace('Your draft is unchanged.', 'Your rough prompt was:') + `\n\n${draft}`
  try {
    const { text: now } = await $.prompt.read()
    if (!now.trim()) {
      const filled = await $.prompt.fill({ text: r.text, mode: 'replace' })
      if (filled.isFilled) return `Rewritten and placed in the prompt box. Review, then send:\n\n${r.text}`
    }
  } catch {
    // the text below is still the answer
  }
  return `Rewritten. Copy it into the prompt box to send it:\n\n${r.text}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pm',
      description: 'Prompt Master: rewrite a rough prompt into a better one',
      argumentHint: '<rough prompt>',
    })
    // A rewrite cut off by a restart or reload must not leave the button dead.
    await update($, status, s => (s === 'working' ? 'idle' : s))
    return next(e)
  })

  on('command.run', { command: 'pm' }, async ($, e) => ({
    text: await runCommand($, e.args),
    isTextDisplayOnly: true,
  }))

  // Once sent, clear the band.
  on('prompt.submit', async ($, e, next) => {
    try {
      await update($, original, () => null)
      await show($, 'idle', null, null)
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
    const line = await read($, message)
    const text = await read($, unplaced)

    return (
      <Box flexDirection="column">
        <Box gap={1}>
          <Button
            key="pm"
            variant="primary"
            label={s === 'working' ? 'Rewriting...' : '✨ Prompt Master'}
            onPress={() => run($)}
          />
          {prev !== null && <Button key="undo" label="Undo" onPress={() => undo($)} />}
          {text !== null && <Button key="copy" label="Copy" onPress={press => copy($, press.surface)} />}
          {line !== null && s !== 'working' && (
            <Button key="dismiss" label="Dismiss" onPress={() => show($, 'idle', null, null)} />
          )}
        </Box>
        {line !== null && (s === 'error' ? <Text color="error">{line}</Text> : <Text dimColor>{line}</Text>)}
        {text !== null && <Text>{text}</Text>}
      </Box>
    )
  })
}
