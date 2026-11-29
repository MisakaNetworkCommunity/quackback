import { describe, it, expect } from 'vitest'
import { render } from '@react-email/components'
import { NewFeedbackEmail } from '../templates/new-feedback'

describe('NewFeedbackEmail', () => {
  it('renders author, board, post title, preview, and CTA URL', async () => {
    const html = await render(
      <NewFeedbackEmail
        postTitle="Dark mode for the dashboard"
        postUrl="https://example.com/b/ideas/posts/post_1"
        boardName="Feature Requests"
        authorName="Alex"
        contentPreview="Please add a dark theme."
        organizationName="Acme"
        unsubscribeUrl="https://example.com/unsubscribe?token=t"
      />
    )
    expect(html).toContain('New feedback in Feature Requests')
    expect(html).toContain('Alex')
    expect(html).toContain('Dark mode for the dashboard')
    expect(html).toContain('Please add a dark theme.')
    expect(html).toContain('https://example.com/b/ideas/posts/post_1')
    expect(html).toContain('View Feedback')
  })

  it('falls back to a generic author and omits an empty preview', async () => {
    const html = await render(
      <NewFeedbackEmail
        postTitle="Test"
        postUrl="https://example.com/p/1"
        boardName=""
        authorName=""
        contentPreview=""
        organizationName="Acme"
        unsubscribeUrl="https://example.com/unsubscribe?token=t"
      />
    )
    expect(html).toContain('A customer')
    expect(html).toContain('New feedback')
    // Empty body preview: no quoted paragraph is rendered.
    expect(html).not.toContain('&quot;&quot;')
  })
})
