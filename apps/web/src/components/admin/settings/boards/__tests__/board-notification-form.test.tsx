// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { BoardId } from '@quackback/ids'

const mutate = vi.fn()
vi.mock('@/lib/client/mutations', () => ({
  useUpdateBoardOwners: () => ({
    mutate,
    isPending: false,
  }),
}))

const candidates = [
  { principalId: 'principal_a', name: 'Ada', email: 'ada@example.com', avatarUrl: null },
  { principalId: 'principal_b', name: 'Bea', email: 'bea@example.com', avatarUrl: null },
]
const useQuery = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => useQuery(...args),
}))

vi.mock('@/lib/client/queries/admin', () => ({
  adminQueries: { boardOwnerCandidates: () => ({ queryKey: ['candidates'], queryFn: () => [] }) },
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))
vi.mock('@/lib/client/error-notice', () => ({ toastError: vi.fn() }))

vi.mock('@/components/ui/use-optional-intl', () => ({
  useOptionalIntl: () => ({
    formatMessage: (message: { defaultMessage: string }) => message.defaultMessage,
  }),
}))

import { BoardNotificationForm } from '../board-notification-form'

const board = {
  id: 'board_01test' as BoardId,
  settings: { ownerPrincipalIds: ['principal_a'] },
}

beforeEach(() => {
  mutate.mockReset()
  useQuery.mockReset()
  useQuery.mockReturnValue({ data: candidates, isLoading: false })
})

describe('<BoardNotificationForm>', () => {
  it('shows the current owners selected and keeps Save disabled until a change', () => {
    render(<BoardNotificationForm board={board} />)

    expect(screen.getByRole('checkbox', { name: /Ada/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Bea/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Save owners' })).toBeDisabled()
  })

  it('saves the selected owner set', () => {
    render(<BoardNotificationForm board={board} />)

    act(() => {
      fireEvent.click(screen.getByRole('checkbox', { name: /Bea/ }))
    })
    const save = screen.getByRole('button', { name: 'Save owners' })
    expect(save).toBeEnabled()

    act(() => {
      fireEvent.click(save)
    })

    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate.mock.calls[0]![0]).toEqual({
      boardId: board.id,
      principalIds: ['principal_a', 'principal_b'],
    })
  })

  it('can remove an owner and save the empty selection', () => {
    render(<BoardNotificationForm board={board} />)

    act(() => {
      fireEvent.click(screen.getByRole('checkbox', { name: /Ada/ }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Save owners' }))
    })

    expect(mutate.mock.calls[0]![0]).toEqual({ boardId: board.id, principalIds: [] })
  })
})
