const CLAUDE_MODEL_ALIAS = /^(?:(?:sonnet|opus|haiku|fable)(?:\[1m\])?|claude-.+)$/i

export function isClaudeModelAlias(model: string): boolean {
  return CLAUDE_MODEL_ALIAS.test(model)
}
