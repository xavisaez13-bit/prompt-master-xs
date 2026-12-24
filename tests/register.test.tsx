import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  plugin: 'prompt-master-xs',
  component: 'AbovePrompt',
  requestId: 'band',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

type World = { box: string; canFill: boolean; reply: () => string; asked: string[] }

// Stands for the engine: a prompt box, a model and a clipboard.
function world(on: On, over: Partial<World> = {}): World {
  const w: World = { box: '', canFill: true, reply: () => 'BETTER', asked: [], ...over }
  on('command.register', () => ({ value: { command: 'pm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.read', () => ({ value: { text: w.box, cursor: w.box.length } }))
  on('prompt.fill', (_, e) => {
    if (!w.canFill) return { isFilled: false, refusal: 'no_composer' }
    w.box = e.text
    return { isFilled: true }
  })
  on('model.complete', (_, e) => {
    w.asked.push(e.prompt)
    return { value: { isAnswered: true, text: w.reply(), usage: USAGE } }
  })
  on('ui.copy', () => ({ value: { isCopied: true } }))
  return w
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`${surface}: the button rewrites the draft, Undo restores it`, async ($, on) => {
    const w = world(on, { box: 'rough' })
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'pm' })
    expect(w.box).toBe('BETTER')
    expect(await ui.find({ type: 'Text', text: /Rewritten/ })).toBeDefined()
    await ui.press({ key: 'undo' })
    expect(w.box).toBe('rough')
    await ui.unmount()
  })

  test(`${surface}: an unreadable box says so and points to /pm`, async ($, on) => {
    const w = world(on)
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'pm' })
    expect(await ui.find({ type: 'Text', text: /Can't see any text.*\/pm/ })).toBeDefined()
    expect(w.asked).toHaveLength(0)
    await ui.unmount()
  })

  test(`${surface}: a refused fill shows the rewrite to copy`, async ($, on) => {
    world(on, { box: 'rough', canFill: false })
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'pm' })
    expect(await ui.find({ type: 'Text', text: /Couldn't put the rewrite/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^BETTER$/ })).toBeDefined()
    await ui.press({ key: 'copy' })
    expect(await ui.find({ type: 'Text', text: /Copied/ })).toBeDefined()
    await ui.unmount()
  })
}

test('a failure does not leave the button dead', async ($, on) => {
  let isBroken = true
  const w = world(on, {
    box: 'rough',
    reply: () => {
      if (isBroken) throw new Error('boom')
      return 'BETTER'
    },
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'pm' })
  expect(await ui.find({ type: 'Text', text: /failed/ })).toBeDefined()
  expect(w.box).toBe('rough')
  isBroken = false
  await ui.press({ key: 'pm' })
  expect(w.box).toBe('BETTER')
  await ui.unmount()
})

test('a draft edited during the rewrite is not overwritten', async ($, on) => {
  const w: World = world(on, {
    box: 'rough',
    reply: () => {
      w.box = 'rough and more'
      return 'BETTER'
    },
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'pm' })
  expect(w.box).toBe('rough and more')
  expect(await ui.find({ type: 'Text', text: /^BETTER$/ })).toBeDefined()
  await ui.unmount()
})

const RUN = { command: 'pm', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('/pm <text> as the first message answers with the rewrite', async ($, on) => {
  const w = world(on, { canFill: false })
  await $.session.start(START)
  const r = await $.command.run({ ...RUN, args: 'email yana late' })
  expect(w.asked[0]).toContain('email yana late')
  expect(r?.text).toContain('BETTER')
})

test('/pm <text> also fills an empty box', async ($, on) => {
  const w = world(on)
  await $.command.run({ ...RUN, args: 'email yana late' })
  expect(w.box).toBe('BETTER')
})

test('/pm alone explains itself', async ($, on) => {
  const w = world(on)
  const r = await $.command.run({ ...RUN, args: '' })
  expect(r?.text).toContain('/pm email')
  expect(w.asked).toHaveLength(0)
})
