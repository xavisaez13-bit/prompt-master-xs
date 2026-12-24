# Prompt Master

A Claude Code mod that rewrites your rough draft in the prompt box into a sharper, more specific prompt before you send it.

## Use

1. Type a rough prompt in the box (don't send it).
2. Click **✨ Prompt Master** in the strip above the prompt box.
3. Your draft is replaced with the rewritten prompt. Review it, then send. **Undo** restores your original.

Or send `/pm` followed by your rough prompt, for example `/pm email Yana, the file is late, polite but firm`. The rewrite comes back as the answer and, where possible, in the prompt box. Use this where the button can't see the prompt box, such as a new session screen before the first message.

If the rewrite can't be put in the prompt box, it is shown above it with a **Copy** button.

The rewrite keeps your intent, names, numbers and language, adds goal, context, constraints and output format, and never answers the prompt itself. Each click is one Sonnet call billed to your usage.

## Install

At the prompt of a terminal session:

```
/plugin install prompt-master-xs --marketplace xavisaez13-bit/prompt-master-xs
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```bash
claude plugin install prompt-master-xs --marketplace xavisaez13-bit/prompt-master-xs
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `xavisaez13-bit/prompt-master-xs`, then Add plugin.

If the repository is private, installing needs a git credential for github.com on that machine (an SSH key, or `gh auth login` then `gh auth setup-git`).

## Update

From a shell, then restart Claude Code:

```bash
claude plugin marketplace update prompt-master-xs
claude plugin update prompt-master-xs@prompt-master-xs
```

## Customize

Edit the `SYSTEM` prompt at the top of `hooks/register.tsx` to change how prompts are rewritten.
