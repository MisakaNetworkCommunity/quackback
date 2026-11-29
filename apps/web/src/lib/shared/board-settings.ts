/**
 * The part of a board's settings that may leave the team surfaces.
 *
 * `ownerPrincipalIds` is internal routing config — who is notified when new
 * feedback lands on the board. Portal visitors and external API clients have no
 * use for it, so every non-admin serializer drops it while keeping the settings
 * those surfaces do read (custom fields, roadmap statuses).
 */
import type { BoardSettings } from '@/lib/shared/db-types'

export function externalBoardSettings(
  settings: BoardSettings | null | undefined
): Omit<BoardSettings, 'ownerPrincipalIds'> {
  const { ownerPrincipalIds: _ownerPrincipalIds, ...rest } = settings ?? {}
  return rest
}
