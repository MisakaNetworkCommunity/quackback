/**
 * board-owner fan-out for `post.created`.
 *
 * Covers the recipient rule (configured owners ∩ current teammates, actor
 * excluded), the bell's copy facts, and the email side's reachability +
 * notification-preference gating. The builders are called directly so the
 * suite exercises them without the integration/webhook sinks.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({
  board: null as null | { name: string; settings: Record<string, unknown> },
  owners: [] as Array<{ id: string }>,
  prefs: new Map<string, unknown>(),
  tokens: new Map<string, string>(),
}))

vi.mock('@/lib/server/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/db')>()
  return {
    ...actual,
    db: {
      query: {
        boards: { findFirst: async () => state.board },
        principal: { findMany: async () => state.owners },
      },
    },
  }
})

vi.mock('../test-event', () => ({
  isTestEvent: vi.fn(async () => false),
}))

vi.mock('@/lib/server/domains/subscriptions/subscription.service', () => ({
  getSubscribersForEvent: vi.fn(async () => []),
  batchGetNotificationPreferences: vi.fn(async () => state.prefs),
  batchGenerateUnsubscribeTokens: vi.fn(async () => state.tokens),
}))

vi.mock('@/lib/server/email/recipient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/email/recipient')>()
  return {
    ...actual,
    resolveContactRecipients: vi.fn(
      async (ids: string[]) => new Map(ids.map((id) => [id, `${id}@example.com`]))
    ),
  }
})

vi.mock('@/lib/server/domains/channel-accounts/sender-resolver', () => ({
  resolveSender: vi.fn(async () => ({
    from: 'ideas@acme.example',
    senderName: 'Acme Ideas',
  })),
}))

import { getPostCreatedOwnerTargets, getPostCreatedOwnerEmailTargets } from '../targets'
import type { HookContext } from '../hook-context'
import type { EventData } from '../types'

const context: HookContext = {
  workspaceName: 'Acme',
  portalBaseUrl: 'https://acme.example',
  logoUrl: 'https://acme.example/logo.png',
}

function makeEvent(actorPrincipalId = 'principal_actor'): EventData {
  return {
    id: 'evt-1',
    type: 'post.created',
    timestamp: new Date().toISOString(),
    actor: { type: 'user', principalId: actorPrincipalId },
    data: {
      post: {
        id: 'post_1',
        title: 'Dark mode',
        content: 'Please add dark mode to the dashboard.',
        boardId: 'board_1',
        boardSlug: 'ideas',
        authorName: 'Ada Customer',
        voteCount: 1,
      },
    },
  } as unknown as EventData
}

beforeEach(() => {
  state.board = null
  state.owners = []
  state.prefs = new Map()
  state.tokens = new Map()
})

describe('post.created board-owner bell', () => {
  it('notifies the configured owners and excludes the author', async () => {
    state.board = {
      name: 'Feature Requests',
      settings: {
        ownerPrincipalIds: ['principal_owner_a', 'principal_owner_b', 'principal_actor'],
      },
    }
    state.owners = [{ id: 'principal_owner_a' }, { id: 'principal_owner_b' }]

    const target = await getPostCreatedOwnerTargets(makeEvent())

    expect(target).toEqual({
      type: 'notification',
      target: { principalIds: ['principal_owner_a', 'principal_owner_b'] },
      config: {
        postId: 'post_1',
        postTitle: 'Dark mode',
        boardSlug: 'ideas',
        boardName: 'Feature Requests',
        authorName: 'Ada Customer',
      },
    })
  })

  it('stays silent when the board configures no owners', async () => {
    state.board = { name: 'Feature Requests', settings: {} }
    expect(await getPostCreatedOwnerTargets(makeEvent())).toBeNull()
  })

  it('stays silent when every configured owner is a former teammate', async () => {
    state.board = {
      name: 'Feature Requests',
      settings: { ownerPrincipalIds: ['principal_former'] },
    }
    state.owners = []

    expect(await getPostCreatedOwnerTargets(makeEvent())).toBeNull()
  })

  it('stays silent when the only owner is the author', async () => {
    state.board = {
      name: 'Feature Requests',
      settings: { ownerPrincipalIds: ['principal_actor'] },
    }
    state.owners = [{ id: 'principal_actor' }]

    expect(await getPostCreatedOwnerTargets(makeEvent())).toBeNull()
  })
})

describe('post.created board-owner email', () => {
  it('emails reachable owners who allow this notification type', async () => {
    state.board = {
      name: 'Feature Requests',
      settings: { ownerPrincipalIds: ['principal_owner_a', 'principal_owner_b'] },
    }
    state.owners = [{ id: 'principal_owner_a' }, { id: 'principal_owner_b' }]
    // owner_b muted email for this type; the bell still reaches them.
    state.prefs = new Map([['principal_owner_b', { matrix: { post_created: { email: false } } }]])
    state.tokens = new Map([['principal_owner_a', 'tok-a']])

    const targets = await getPostCreatedOwnerEmailTargets(makeEvent(), context)

    expect(targets).toHaveLength(1)
    expect(targets[0].target).toEqual({
      email: 'principal_owner_a@example.com',
      unsubscribeUrl: 'https://acme.example/unsubscribe?token=tok-a',
    })
    expect(targets[0].config).toMatchObject({
      postTitle: 'Dark mode',
      postUrl: 'https://acme.example/b/ideas/posts/post_1',
      boardName: 'Feature Requests',
      authorName: 'Ada Customer',
      contentPreview: 'Please add dark mode to the dashboard.',
      workspaceName: 'Acme',
      preferencesUrl: 'https://acme.example/settings/preferences',
      from: 'ideas@acme.example',
      fromDisplayName: 'Acme Ideas',
    })
  })

  it('produces no email when there are no owners', async () => {
    state.board = { name: 'Feature Requests', settings: {} }
    expect(await getPostCreatedOwnerEmailTargets(makeEvent(), context)).toEqual([])
  })
})
