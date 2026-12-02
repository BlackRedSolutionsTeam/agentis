import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { users } from './auth'
import { communityListings } from './community'
import { projects } from './projects'

export interface ThumbnailNode {
  x: number
  y: number
  kind: 'agent' | 'skill'
}

export interface ThumbnailEdge {
  from: number
  to: number
  kind: 'skill' | 'delegation'
}

export interface Thumbnail {
  nodes: ThumbnailNode[]
  edges: ThumbnailEdge[]
}

export const LAST_EDIT_SOURCES = ['web', 'mcp', 'import', 'community'] as const
export type LastEditSource = (typeof LAST_EDIT_SOURCES)[number]

export const workflows = pgTable(
  'workflows',
  {
    id: uuid('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    document: jsonb('document').notNull(),
    documentVersion: smallint('document_version').notNull(),
    revision: integer('revision').notNull().default(1),
    agentCount: integer('agent_count').notNull().default(0),
    skillCount: integer('skill_count').notNull().default(0),
    linkCount: integer('link_count').notNull().default(0),
    delegationCount: integer('delegation_count').notNull().default(0),
    sizeBytes: integer('size_bytes').notNull(),
    thumbnail: jsonb('thumbnail').$type<Thumbnail>(),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    sourceListingId: uuid('source_listing_id').references((): AnyPgColumn => communityListings.id, {
      onDelete: 'set null',
    }),
    sourceRevision: integer('source_revision'),
    lastEditSource: text('last_edit_source').$type<LastEditSource>().notNull().default('web'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    check('workflows_name_length', sql`char_length(${table.name}) between 1 and 80`),
    check('workflows_description_length', sql`char_length(${table.description}) <= 500`),
    check('workflows_revision_positive', sql`${table.revision} >= 1`),
    check(
      'workflows_counts_non_negative',
      sql`${table.agentCount} >= 0 and ${table.skillCount} >= 0 and ${table.linkCount} >= 0 and ${table.delegationCount} >= 0`,
    ),
    check(
      'workflows_last_edit_source',
      sql`${table.lastEditSource} in ('web', 'mcp', 'import', 'community')`,
    ),
    index('workflows_owner_updated_idx')
      .on(table.ownerId, table.updatedAt.desc(), table.id)
      .where(sql`${table.deletedAt} is null`),
    index('workflows_owner_created_idx')
      .on(table.ownerId, table.createdAt.desc(), table.id)
      .where(sql`${table.deletedAt} is null`),
    index('workflows_owner_name_idx')
      .on(table.ownerId, sql`lower(${table.name})`, table.id)
      .where(sql`${table.deletedAt} is null`),
    index('workflows_owner_project_idx')
      .on(table.ownerId, table.projectId)
      .where(sql`${table.deletedAt} is null`),
    uniqueIndex('workflows_owner_source_idx')
      .on(table.ownerId, table.sourceListingId)
      .where(sql`${table.deletedAt} is null and ${table.sourceListingId} is not null`),
    index('workflows_source_listing_idx')
      .on(table.sourceListingId)
      .where(sql`${table.sourceListingId} is not null`),
    index('workflows_deleted_at_idx')
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`),
  ],
)
