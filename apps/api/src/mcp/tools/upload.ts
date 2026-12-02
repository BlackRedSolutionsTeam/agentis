import { LIMITS, validateFilePath } from '@agentis/core'
import { resolveItem } from '@agentis/core/commands'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { linkedProblem } from '../../workflows/service'
import { UPLOAD_LIMITS } from '../../mcp-uploads/service'
import type { McpContext } from '../context'
import { ToolInputError, runTool, success } from '../toolKit'
import { workflowIdSchema } from './shapes'

const pathSchema = z
  .string()
  .min(1)
  .max(LIMITS.filePath)
  .describe(
    'Relative path in the skill, up to 3 levels, for example "references/api.md". Not SKILL.md.',
  )

const uploadShape = z.object({
  path: z.string(),
  uploadUrl: z.string(),
  command: z.string(),
  replaces: z.boolean(),
})

function uniquePaths(paths: readonly string[]): string[] {
  const seen = new Set<string>()
  return paths.filter((path) => {
    const key = path.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function registerUploadTools(server: McpServer, context: McpContext): void {
  const { workflows, principal, uploads } = context

  server.registerTool(
    'create_file_upload',
    {
      title: 'Create file upload link',
      description: `Get one-time links to send skill supporting files straight from disk, so large files do not pass through the conversation. Pass "path" for one file or "paths" (up to ${LIMITS.filesPerSkill}) for several, never both. Then run each returned "command" (an HTTP PUT with the raw file as the body, for example curl --data-binary @file) in your shell: it adds the file at its path or overwrites the one already there. Each file must be UTF-8 text up to ${LIMITS.fileContent} characters. A link works once, for ${UPLOAD_LIMITS.ttlMinutes} minutes, and the PUT answers JSON with the new revision. Example: {"workflowId":"...","skill":"code-review","paths":["references/api.md","references/style.md"]}.`,
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        skill: z.string().min(1).max(200),
        path: pathSchema.optional(),
        paths: z
          .array(pathSchema)
          .min(1)
          .max(LIMITS.filesPerSkill)
          .optional()
          .describe('Several files of the same skill at once. Use instead of "path".'),
      }),
      outputSchema: z.object({
        uploadUrl: z.string().optional(),
        method: z.literal('PUT'),
        command: z.string().optional(),
        expiresAt: z.string(),
        maxChars: z.number(),
        skill: z.object({ id: z.string(), slug: z.string() }),
        path: z.string().optional(),
        replaces: z.boolean().optional(),
        uploads: z.array(uploadShape).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'create_file_upload',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          if ((args.path === undefined) === (args.paths === undefined)) {
            throw new ToolInputError('Pass "path" for one file or "paths" for several, not both.')
          }
          const snapshot = await workflows.read(principal.userId, args.workflowId)
          if (snapshot.community?.kind === 'copy') throw linkedProblem()
          const found = resolveItem('skill', args.skill, snapshot.workspace.skills, new Map())
          if (!found.ok) {
            const candidates =
              found.candidates.length === 0 ? '' : ` Candidates: ${found.candidates.join('; ')}.`
            throw new ToolInputError(`${found.message}${candidates}`)
          }
          const skill = snapshot.workspace.skills.find((item) => item.id === found.item.id)
          if (skill === undefined) throw new ToolInputError('Skill not found.')
          const paths = uniquePaths(args.paths ?? (args.path === undefined ? [] : [args.path]))
          for (const path of paths) {
            const valid = validateFilePath(path)
            if (!valid.ok) {
              throw new ToolInputError(`"${path}": ${valid.error.message} No link was created.`)
            }
          }
          const existing = new Set(skill.files.map((file) => file.path.toLowerCase()))
          const added = paths.filter((path) => !existing.has(path.toLowerCase())).length
          if (skill.files.length + added > LIMITS.filesPerSkill) {
            throw new ToolInputError(
              `The skill has ${skill.files.length} supporting files and these paths add ${added} new ones, over the limit of ${LIMITS.filesPerSkill}. Remove files with update_skill "removeFiles" or upload over existing paths. No link was created.`,
            )
          }
          const created = []
          for (const path of paths) {
            const ticket = await uploads.create({
              userId: principal.userId,
              tokenId: principal.tokenId,
              workflowId: args.workflowId,
              skillId: skill.id,
              path,
            })
            const uploadUrl = `${context.uploadBaseUrl}${ticket.secret}`
            created.push({
              path,
              uploadUrl,
              command: `curl -sS --fail-with-body -X PUT --data-binary @<local-file> '${uploadUrl}'`,
              replaces: existing.has(path.toLowerCase()),
              expiresAt: ticket.expiresAt,
            })
          }
          const expiresAt = created[0]?.expiresAt ?? new Date().toISOString()
          const common = {
            method: 'PUT' as const,
            expiresAt,
            maxChars: LIMITS.fileContent,
            skill: { id: skill.id, slug: skill.slug },
          }
          const [single] = created
          if (args.path !== undefined && single !== undefined) {
            return success(
              `Upload link for "${single.path}" in skill "${skill.slug}" (${single.replaces ? 'overwrites the existing file' : 'new file'}), valid once until ${expiresAt}. Run: ${single.command}`,
              {
                ...common,
                uploadUrl: single.uploadUrl,
                command: single.command,
                path: single.path,
                replaces: single.replaces,
              },
            )
          }
          return success(
            `${created.length} upload links for skill "${skill.slug}", each valid once until ${expiresAt}. Run each command with its local file: ${created.map((item) => `${item.path} -> ${item.command}`).join(' ; ')}`,
            {
              ...common,
              uploads: created.map((item) => ({
                path: item.path,
                uploadUrl: item.uploadUrl,
                command: item.command,
                replaces: item.replaces,
              })),
            },
          )
        },
      ),
  )
}
