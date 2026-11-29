import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { adminQueries } from '@/lib/client/queries/admin'
import { useUpdateBoardOwners } from '@/lib/client/mutations'
import { toastError } from '@/lib/client/error-notice'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { BoardId } from '@quackback/ids'

interface Board {
  id: BoardId
  settings?: {
    ownerPrincipalIds?: string[]
  }
}

interface BoardNotificationFormProps {
  board: Board
}

/**
 * Board owners: the teammates notified when new feedback is submitted to this
 * board. Selection is saved explicitly (unlike the General tab's blur-save):
 * the roster is a routing decision, and a half-made selection should not be
 * persisted while the admin is still ticking boxes.
 */
export function BoardNotificationForm({ board }: BoardNotificationFormProps) {
  const intl = useOptionalIntl()
  const mutation = useUpdateBoardOwners()
  const candidatesQuery = useQuery({ ...adminQueries.boardOwnerCandidates(), retry: false })

  const initial = useMemo(
    () => new Set(board.settings?.ownerPrincipalIds ?? []),
    [board.settings?.ownerPrincipalIds]
  )
  const [selected, setSelected] = useState<Set<string>>(initial)

  // Resync when the server-side board changes (e.g. after a successful save
  // invalidates the boards query). Keyed on the board's owner list so a parent
  // rerender with the same data never clobbers an in-progress selection.
  const ownerKey = [...initial].sort().join(',')
  useEffect(() => {
    setSelected(new Set(initial))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id, ownerKey])

  const candidates = candidatesQuery.data ?? []
  const changed = selected.size !== initial.size || [...selected].some((id) => !initial.has(id))

  function toggle(principalId: string): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(principalId)) next.delete(principalId)
      else next.add(principalId)
      return next
    })
  }

  function save(): void {
    mutation.mutate(
      { boardId: board.id, principalIds: [...selected] },
      {
        onSuccess: () => {
          toast.success(
            intl.formatMessage({
              id: 'admin.settings.boards.notifications.saved',
              defaultMessage: 'Board owners saved',
            })
          )
        },
        onError: (error) => {
          toastError(
            error,
            intl.formatMessage({
              id: 'admin.settings.boards.notifications.saveFailed',
              defaultMessage: 'Failed to save board owners',
            })
          )
        },
      }
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage({
          id: 'admin.settings.boards.notifications.description',
          defaultMessage: 'Choose who is notified when someone submits new feedback to this board.',
        })}
      </p>

      {candidatesQuery.isLoading ? null : candidates.length === 0 ? (
        <p className="rounded-md border border-border/50 p-3 text-sm text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.settings.boards.notifications.empty',
            defaultMessage: 'No teammates are available to own this board.',
          })}
        </p>
      ) : (
        <div className="max-h-72 divide-y divide-border/50 overflow-y-auto rounded-md border border-border/50">
          {candidates.map((member) => {
            const checkboxId = `board-owner-${member.principalId}`
            return (
              <div
                key={member.principalId}
                className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/40"
              >
                <Checkbox
                  id={checkboxId}
                  checked={selected.has(member.principalId)}
                  onCheckedChange={() => toggle(member.principalId)}
                />
                <label htmlFor={checkboxId} className="min-w-0 cursor-pointer">
                  <span className="block truncate text-sm font-medium">
                    {member.name ||
                      intl.formatMessage({
                        id: 'common.authorSelector.unnamed',
                        defaultMessage: 'Unnamed',
                      })}
                  </span>
                  {member.email && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {member.email}
                    </span>
                  )}
                </label>
              </div>
            )
          })}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {intl.formatMessage({
          id: 'admin.settings.boards.notifications.hint',
          defaultMessage:
            "Owners get an in-app notification and an email for each new feedback post. Changes apply to feedback submitted after you save; each teammate's notification settings still apply.",
        })}
      </p>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(
            {
              id: 'admin.settings.boards.notifications.selectedCount',
              defaultMessage: '{count, plural, one {# owner selected} other {# owners selected}}',
            },
            { count: selected.size }
          )}
        </span>
        <Button type="button" onClick={save} disabled={!changed || mutation.isPending} size="sm">
          {mutation.isPending
            ? intl.formatMessage({
                id: 'admin.settings.boards.notifications.saving',
                defaultMessage: 'Saving...',
              })
            : intl.formatMessage({
                id: 'admin.settings.boards.notifications.save',
                defaultMessage: 'Save owners',
              })}
        </Button>
      </div>
    </div>
  )
}
