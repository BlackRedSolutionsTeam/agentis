export function claudeEdit(
  file: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { session_id: 'sess-claude', tool_name: 'Edit', tool_input: { file_path: file }, ...extra }
}

export function claudeTool(name: string, input: Record<string, unknown>): Record<string, unknown> {
  return { session_id: 'sess-claude', tool_name: name, tool_input: input }
}

export function codexPatch(...paths: string[]): Record<string, unknown> {
  const body = paths.map((p) => `*** Update File: ${p}\n@@\n-a\n+b`).join('\n')
  return {
    session_id: 'sess-codex',
    tool_name: 'apply_patch',
    tool_input: { command: `*** Begin Patch\n${body}\n*** End Patch` },
  }
}

export function codexRawPatch(lines: string[]): Record<string, unknown> {
  return {
    session_id: 'sess-codex',
    tool_name: 'apply_patch',
    tool_input: { command: `*** Begin Patch\n${lines.join('\n')}\n*** End Patch` },
  }
}

export function geminiWrite(file: string): Record<string, unknown> {
  return { session_id: 'sess-gemini', tool_name: 'write_file', tool_input: { file_path: file } }
}

export function geminiReplace(file: string): Record<string, unknown> {
  return { session_id: 'sess-gemini', tool_name: 'replace', tool_input: { file_path: file } }
}

export function cursorEdit(file: string | null): Record<string, unknown> {
  return {
    conversation_id: 'conv-cursor',
    tool_name: 'Write',
    ...(file === null ? {} : { tool_input: { path: file } }),
  }
}

export function cursorShell(): Record<string, unknown> {
  return { conversation_id: 'conv-cursor', tool_name: 'Shell', tool_input: { command: 'ls' } }
}
