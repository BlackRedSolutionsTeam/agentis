import type { ExportFile, PreparedSkill } from '../types'
import { inlineMarkdown, joinBlocks } from './text'
import { yamlFrontmatter } from './yaml'

function supportFilesSection(skill: PreparedSkill): string {
  if (skill.files.length === 0) return ''
  const items = skill.files.map((file) => `- [${inlineMarkdown(file.path)}](${file.path})`)
  return `## Arquivos de apoio\n\n${items.join('\n')}`
}

function skillDocument(skill: PreparedSkill): string {
  const body = joinBlocks(skill.instructions, supportFilesSection(skill))
  return yamlFrontmatter(
    [
      ['name', skill.slug],
      ['description', skill.description],
    ],
    body,
  )
}

export function emitSkillFiles(skills: readonly PreparedSkill[], root: string): ExportFile[] {
  return skills.flatMap((skill) => [
    { path: `${root}/${skill.slug}/SKILL.md`, content: skillDocument(skill) },
    ...skill.files.map((file) => ({
      path: `${root}/${skill.slug}/${file.path}`,
      content: file.content,
    })),
  ])
}
