export type PmStatus = 'idle' | 'working' | 'done' | 'error'

declare module 'claude-code' {
  interface PluginState {
    'prompt-master-xs': {
      status: PmStatus
      /** The draft before the rewrite, for Undo. */
      original: string | null
      /** The line drawn beside the button: what happened, or what went wrong. */
      message: string | null
      /** Text the prompt box did not take, drawn so it can be copied. */
      unplaced: string | null
    }
  }
}
