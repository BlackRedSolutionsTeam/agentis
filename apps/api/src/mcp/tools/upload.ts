import { LIMITS } from '@agentis/core'
import { resolveItem } from '@agentis/core/commands'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { linkedProblem } from '../../workflows/service'
import { UPLOAD_LIMITS } from '../../mcp-uploads/service'
import type { McpContext } from '../context'
import { ToolInputError, runTool, success } from '../toolKit'
import { workflowIdSchema } from './shapes'

export function registerUploadTools(server: McpServer, context: McpContext): void {
  const { workflows, principal, uploads } = context

  server.registerTool(
    'create_file_upload',
    {
      title: 'Create file upload link',
      description: `Get a one-time link to send a skill supporting file straight from disk, so a large file does not pass through the conversation. Then run the returned "command" (an HTTP PUT with the raw file as the body, for example curl --data-binary @file) in your shell: it adds the file at "path" or overwrites the one already there. The file must be UTF-8 text up to ${LIMITS.fileContent} characters. The link works once, for ${UPLOAD_LIMITS.ttlMinutes} minutes, and the PUT answers JSON with the new revision. Example: {"workflowId":"...","skill":"code-review","path":"references/api.md"}.`,
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        skill: z.string().min(1).max(200),
        path: z
          .string()
          .min(1)
          .max(LIMITS.filePath)
          .describe(
            'Relative path in the skill, up to 3 levels, for example "references/api.md". Not SKILL.md.',
          ),
      }),
      outputSchema: z.object({
        uploadUrl: z.string(),
        method: z.literal('PUT'),
        command: z.string(),
        expiresAt: z.string(),
        maxChars: z.number(),
        skill: z.object({ id: z.string(), slug: z.string() }),
        path: z.string(),
        replaces: z.boolean(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'create_file_upload',
        { access: 'write', workflowId: args.workflowId },
        async () => {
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
          const wanted = args.path.toLowerCase()
          const replaces = skill.files.some((file) => file.path.toLowerCase() === wanted)
          if (!replaces && skill.files.length >= LIMITS.filesPerSkill) {
            throw new ToolInputError(
              `The skill already has ${LIMITS.filesPerSkill} supporting files. Remove one with update_skill "removeFiles" or upload over an existing path.`,
            )
          }
          const created = await uploads.create({
            userId: principal.userId,
            tokenId: principal.tokenId,
            workflowId: args.workflowId,
            skillId: skill.id,
            path: args.path,
          })
          const uploadUrl = `${context.uploadBaseUrl}${created.secret}`
          const command = `curl -sS --fail-with-body -X PUT --data-binary @<local-file> '${uploadUrl}'`
          return success(
            `Upload link for "${args.path}" in skill "${skill.slug}" (${replaces ? 'overwrites the existing file' : 'new file'}), valid once until ${created.expiresAt}. Run: ${command}`,
            {
              uploadUrl,
              method: 'PUT',
              command,
              expiresAt: created.expiresAt,
              maxChars: LIMITS.fileContent,
              skill: { id: skill.id, slug: skill.slug },
              path: args.path,
              replaces,
            },
          )
        },
      ),
  )
}
