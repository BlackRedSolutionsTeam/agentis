import { resolveItem, type RefKind } from '@agentis/core/commands'
import { skillPackage, type SkillPackageTarget } from '@agentis/core/team-skill'
import type { Workspace } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { DOWNLOAD_LIMITS } from '../../mcp-downloads/service'
import type { McpContext } from '../context'
import { ToolInputError, runTool, success } from '../toolKit'
import { workflowIdSchema } from './shapes'

const TARGET_DIR = '.claude/agentis-skills'

function resolveId(kind: RefKind, ref: string, workspace: Workspace): string {
  const items = kind === 'agent' ? workspace.agents : workspace.skills
  const found = resolveItem(kind, ref, items, new Map())
  if (!found.ok) {
    const candidates =
      found.candidates.length === 0 ? '' : ` Candidates: ${found.candidates.join('; ')}.`
    throw new ToolInputError(`${found.message}${candidates}`)
  }
  return found.item.id
}

export function registerDownloadTools(server: McpServer, context: McpContext): void {
  const { workflows, principal, downloads } = context

  server.registerTool(
    'create_skill_download',
    {
      title: 'Create skill download link',
      description: `Get a one-time link to a .tar with a skill's files, so a sub-agent can put its scripts on disk without rewriting them. Pass exactly one of "skill" (one skill) or "agent" (every skill linked to that agent). The archive holds <skill-slug>/SKILL.md (frontmatter name and description plus the instructions) and <skill-slug>/<supporting files>; scripts (.sh, .py, .js, .ts, .rb, .pl or anything under scripts/) come out executable. Run the returned "command" in your shell, replacing ${TARGET_DIR} with the directory you want (for example a skills folder of the project or a temp folder). The link works once, for ${DOWNLOAD_LIMITS.ttlMinutes} minutes, and needs no login. Example: {"workflowId":"...","agent":"reviewer"}.`,
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        skill: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe('Skill id, slug or exact name. Use instead of "agent".'),
        agent: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe('Agent id, slug or exact name: downloads all its linked skills.'),
      }),
      outputSchema: z.object({
        downloadUrl: z.string(),
        expiresAt: z.string(),
        command: z.string(),
        skills: z.array(z.string()),
        files: z.array(z.object({ path: z.string(), bytes: z.number() })),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'create_skill_download',
        { access: 'read', workflowId: args.workflowId },
        async () => {
          if ((args.skill === undefined) === (args.agent === undefined)) {
            throw new ToolInputError('Pass exactly one of "skill" or "agent".')
          }
          const snapshot = await workflows.read(principal.userId, args.workflowId)
          const target: SkillPackageTarget =
            args.skill !== undefined
              ? { skillId: resolveId('skill', args.skill, snapshot.workspace) }
              : { agentId: resolveId('agent', args.agent ?? '', snapshot.workspace) }
          const pkg = skillPackage(snapshot.workspace, target)
          if (pkg === null) throw new ToolInputError('Skill or agent not found.')
          if (pkg.files.length === 0) {
            throw new ToolInputError(
              `Agent "${pkg.name}" has no linked skills, so there is nothing to download. No link was created.`,
            )
          }
          const ticket = await downloads.create({
            userId: principal.userId,
            tokenId: principal.tokenId,
            workflowId: args.workflowId,
            target,
          })
          const downloadUrl = `${context.downloadBaseUrl}${ticket.secret}`
          const command = `mkdir -p ${TARGET_DIR} && curl -sSf '${downloadUrl}' | tar -x -C ${TARGET_DIR}`
          const files = pkg.files.map((file) => ({ path: file.path, bytes: file.bytes }))
          return success(
            `Download link for ${pkg.skills.length} skills (${pkg.skills.join(', ')}), ${files.length} files, valid once until ${ticket.expiresAt}. Run, changing ${TARGET_DIR} to the directory you want: ${command}`,
            {
              downloadUrl,
              expiresAt: ticket.expiresAt,
              command,
              skills: pkg.skills,
              files,
            },
          )
        },
      ),
  )
}
