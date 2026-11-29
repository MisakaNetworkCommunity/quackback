/**
 * Server functions for board operations
 */

import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import type { BoardId, PrincipalId } from '@quackback/ids'
import type { BoardSettings } from '@/lib/server/db'
import { requireAuth } from './auth-helpers'
import { db, boards, eq } from '@/lib/server/db'
import { listTeamMembers } from '@/lib/server/domains/principals/principal.service'
import {
  listBoards,
  listBoardsWithDetails,
  getBoardById,
  createBoard,
  updateBoard,
  deleteBoard,
} from '@/lib/server/domains/boards/board.service'
import { boardAccessSchema, boardPresetSchema, accessForPreset } from '@/lib/shared/schemas/boards'
import { PERMISSIONS } from '@/lib/shared/permissions'
import { logger } from '@/lib/server/logger'

// Re-export for back-compat: existing test imports `boardAccessSchema`
// from '../boards'. The actual definition lives in @/lib/shared/schemas/boards
// alongside the other board schemas, keeping it out of the client → server
// import-protection chain.
export { boardAccessSchema }

const log = logger.child({ component: 'boards' })

// ============================================
// Schemas
// ============================================

const createBoardSchema = z.object({
  name: z
    .string()
    .min(1, 'Board name is required')
    .max(100, 'Board name must be 100 characters or less'),
  description: z.string().max(500, 'Description must be 500 characters or less').optional(),
  // Two-preset selector the admin create dialog renders as tiles. Mapped
  // to a BoardAccess matrix via accessForPreset(). Richer tier choices
  // (authenticated, segments[], asymmetric matrices) land via
  // updateBoardAccessFn after the board exists — admin-only, audited.
  preset: boardPresetSchema.default('public'),
})

const getBoardSchema = z.object({
  id: z.string(),
})

const boardSettingsSchema = z
  .object({
    roadmapStatusIds: z.array(z.string()).optional(),
  })
  .strict()

const updateBoardSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  // Visibility (access + moderation) is NOT accepted here — those are
  // policy changes, admin-only via updateBoardAccessFn. If we accepted
  // access on this team-level path, members could grant/revoke board
  // visibility despite the access-control split.
  settings: boardSettingsSchema.optional(),
})

const deleteBoardSchema = z.object({
  id: z.string(),
})

// ============================================
// Type Exports
// ============================================

export type CreateBoardInput = z.infer<typeof createBoardSchema>
export type GetBoardInput = z.infer<typeof getBoardSchema>
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>
export type DeleteBoardInput = z.infer<typeof deleteBoardSchema>

// ============================================
// Read Operations
// ============================================

function serializeBoard(b: Awaited<ReturnType<typeof listBoards>>[number]) {
  return {
    ...b,
    settings: (b.settings ?? {}) as BoardSettings,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  }
}

/**
 * List all boards for the authenticated user's workspace
 */
export const fetchBoardsFn = createServerFn({ method: 'GET' }).handler(async () => {
  log.debug({}, 'fetch boards')
  await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

  const boards = await listBoards()
  log.debug({ count: boards.length }, 'fetch boards')
  return boards.map(serializeBoard)
})

/**
 * List boards with post counts for the settings list page.
 * Separate from fetchBoardsFn so the app-wide boards reference query
 * stays a cheap row read.
 */
export const fetchBoardsWithCountsFn = createServerFn({ method: 'GET' }).handler(async () => {
  log.debug({}, 'fetch boards with counts')
  await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

  const boards = await listBoardsWithDetails()
  log.debug({ count: boards.length }, 'fetch boards with counts')
  return boards.map((b) => ({
    ...serializeBoard(b),
    postCount: b.postCount,
  }))
})

/**
 * Get a single board by ID
 */
export const fetchBoardFn = createServerFn({ method: 'GET' })
  .validator(getBoardSchema)
  .handler(async ({ data }) => {
    log.debug({ board_id: data.id }, 'fetch board')
    await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

    const board = await getBoardById(data.id as BoardId)
    log.debug({ found: !!board }, 'fetch board')
    return serializeBoard(board)
  })

// ============================================
// Write Operations
// ============================================

/**
 * Create a new board
 */
export const createBoardFn = createServerFn({ method: 'POST' })
  .validator(createBoardSchema)
  .handler(async ({ data }) => {
    log.debug({ name: data.name, preset: data.preset }, 'create board')
    await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

    // Map the binary preset choice (Public/Private) into a BoardAccess
    // matrix via the shared helper. For finer-grained access (segments,
    // asymmetric tiers) the admin uses updateBoardAccessFn after create —
    // that path is admin-only and audited.
    const board = await createBoard({
      name: data.name,
      description: data.description,
      access: accessForPreset(data.preset),
    })
    log.info({ board_id: board.id }, 'board created')
    return serializeBoard(board)
  })

/**
 * Update an existing board
 *
 * Updates name / description / settings only. Board visibility (access)
 * is a policy change and must go through updateBoardAccessFn (admin-only,
 * audited). Accepting access here would let member-role callers silently
 * override a segments or authenticated tier with a bare public/team one.
 */
export const updateBoardFn = createServerFn({ method: 'POST' })
  .validator(updateBoardSchema)
  .handler(async ({ data }) => {
    log.debug({ board_id: data.id }, 'update board')
    await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

    const board = await updateBoard(data.id as BoardId, {
      name: data.name,
      description: data.description,
      settings: data.settings as BoardSettings | undefined,
    })

    log.info({ board_id: board.id }, 'board updated')
    return serializeBoard(board)
  })

/**
 * Delete a board
 */
export const deleteBoardFn = createServerFn({ method: 'POST' })
  .validator(deleteBoardSchema)
  .handler(async ({ data }) => {
    log.debug({ board_id: data.id }, 'delete board')
    await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })

    await deleteBoard(data.id as BoardId)
    log.info({ board_id: data.id }, 'board deleted')
    return { id: data.id }
  })

import { NotFoundError, ValidationError } from '@/lib/shared/errors'
import { recordAuditEvent, actorFromAuth } from '@/lib/server/audit/log'

// ============================================
// Board owners — who hears about new feedback
// ============================================

/** A teammate selectable as a board owner. */
export interface BoardOwnerCandidate {
  principalId: string
  name: string
  email: string | null
  avatarUrl: string | null
}

/**
 * The team roster as board-owner candidates. Gated on board.manage (the same
 * capability the Board settings page already requires), not member.view, so a
 * role that can configure boards can always populate its own picker.
 */
export const listBoardOwnerCandidatesFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BoardOwnerCandidate[]> => {
    await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })
    const members = await listTeamMembers()
    return members.map((m) => ({
      principalId: m.id,
      name: m.name ?? m.email ?? '',
      email: m.email,
      avatarUrl: m.image,
    }))
  }
)

const updateBoardOwnersSchema = z.object({
  boardId: z.string(),
  // A board with a long owner list would be a routing mistake, not a use case.
  principalIds: z.array(z.string()).max(20),
})

/**
 * Replace a board's owners (the teammates notified when new feedback lands on
 * it). Only current team members are accepted, so a stale id can never be
 * saved; the notification fan-out additionally re-checks membership at
 * delivery time. The rest of `boards.settings` is preserved verbatim.
 */
export const updateBoardOwnersFn = createServerFn({ method: 'POST' })
  .validator(updateBoardOwnersSchema)
  .handler(async ({ data }) => {
    const auth = await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })
    const boardId = data.boardId as BoardId
    const before = await db.query.boards.findFirst({ where: eq(boards.id, boardId) })
    if (!before) throw new NotFoundError('BOARD_NOT_FOUND', `Board ${data.boardId} not found`)

    const ownerPrincipalIds = [...new Set(data.principalIds)] as PrincipalId[]
    if (ownerPrincipalIds.length > 0) {
      const members = await listTeamMembers()
      const allowed = new Set<string>(members.map((m) => m.id))
      const unknown = ownerPrincipalIds.filter((id) => !allowed.has(id))
      if (unknown.length > 0) {
        throw new ValidationError(
          'INVALID_BOARD_OWNER',
          'Board owners must be current team members'
        )
      }
    }

    const settings: BoardSettings = { ...(before.settings ?? {}) }
    if (ownerPrincipalIds.length > 0) settings.ownerPrincipalIds = ownerPrincipalIds
    else delete settings.ownerPrincipalIds

    const [updated] = await db
      .update(boards)
      .set({ settings, updatedAt: new Date() })
      .where(eq(boards.id, boardId))
      .returning()
    if (!updated) throw new NotFoundError('BOARD_NOT_FOUND', `Board ${data.boardId} not found`)

    await recordAuditEvent({
      event: 'board.owners.changed',
      actor: actorFromAuth(auth),
      target: { type: 'board', id: boardId },
      before: { ownerPrincipalIds: before.settings?.ownerPrincipalIds ?? [] },
      after: { ownerPrincipalIds },
    })

    log.info({ board_id: boardId, owner_count: ownerPrincipalIds.length }, 'board owners updated')
    return serializeBoard(updated)
  })

// ============================================
// v1 access controls — board access matrix
// ============================================

const updateBoardAccessSchema = z.object({
  boardId: z.string(),
  access: boardAccessSchema,
})

/**
 * Update board access policy.
 *
 * isAdmin-gated — granting/revoking access is policy-level work. Members can
 * moderate posts (approve/reject) but not change who sees the board.
 *
 * Accepts a per-action tier matrix (BoardAccess). Each call records a
 * `board.access.changed` audit event capturing the before/after access shape.
 */
export const updateBoardAccessFn = createServerFn({ method: 'POST' })
  .validator(updateBoardAccessSchema.parse)
  .handler(async ({ data }) => {
    const auth = await requireAuth({ permission: PERMISSIONS.BOARD_MANAGE })
    const before = await db.query.boards.findFirst({
      where: eq(boards.id, data.boardId as BoardId),
    })
    if (!before) throw new NotFoundError('BOARD_NOT_FOUND', `Board ${data.boardId} not found`)

    await db
      .update(boards)
      .set({ access: data.access })
      .where(eq(boards.id, data.boardId as BoardId))

    await recordAuditEvent({
      event: 'board.access.changed',
      actor: actorFromAuth(auth),
      target: { type: 'board', id: data.boardId },
      before: { access: before.access },
      after: { access: data.access },
    })

    return { ok: true }
  })
