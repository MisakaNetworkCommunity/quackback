import { Button, Column, Heading, Row, Section, Text } from '@react-email/components'
import { EmailLayout, NotificationFooter } from './email-layout'
import { typography, button, colors } from './shared-styles'

export interface NewFeedbackEmailProps {
  postTitle: string
  postUrl: string
  /** The board the feedback landed on. Empty string omits the board line. */
  boardName: string
  authorName: string
  /** Plain-text preview of the submission body. Empty string suppresses the quote. */
  contentPreview: string
  organizationName: string
  unsubscribeUrl?: string
  preferencesUrl?: string
  logoUrl?: string
}

/**
 * Sent to a board's owners when a new feedback post is submitted. Unlike the
 * subscriber emails, the reason line speaks to ownership of the board, not to
 * the recipient having subscribed to this particular post.
 */
export function NewFeedbackEmail({
  postTitle,
  postUrl,
  boardName,
  authorName,
  contentPreview,
  organizationName,
  unsubscribeUrl,
  preferencesUrl,
  logoUrl,
}: NewFeedbackEmailProps) {
  const displayName = authorName.trim() || 'A customer'
  const hasBoard = boardName.trim().length > 0
  const hasPreview = contentPreview.trim().length > 0

  return (
    <EmailLayout
      preview={
        hasBoard ? `New feedback in ${boardName}: "${postTitle}"` : `New feedback: "${postTitle}"`
      }
      logoUrl={logoUrl}
      logoAlt={organizationName}
    >
      <Heading style={typography.h1}>
        {hasBoard ? `New feedback in ${boardName}` : 'New feedback'}
      </Heading>
      <Text style={typography.text}>
        {displayName} just submitted new feedback in {organizationName}.
      </Text>

      <Section
        style={{
          backgroundColor: colors.surfaceMuted,
          borderRadius: '8px',
          padding: '16px 20px',
          marginBottom: '16px',
        }}
      >
        <Text
          style={{
            ...typography.textSmall,
            marginTop: '0',
            marginBottom: '4px',
            color: colors.textMuted,
          }}
        >
          Feedback
        </Text>
        <Text style={{ ...typography.text, marginTop: '0', marginBottom: '0', fontWeight: '600' }}>
          {postTitle}
        </Text>
      </Section>

      {/* Row/Column instead of border-left for Outlook compatibility. */}
      {hasPreview ? (
        <Row style={{ marginBottom: '24px' }}>
          <Column style={{ width: '3px', backgroundColor: colors.primary, borderRadius: '2px' }} />
          <Column style={{ paddingLeft: '16px' }}>
            <Text
              style={{
                ...typography.text,
                marginTop: '0',
                marginBottom: '0',
                fontStyle: 'italic',
              }}
            >
              &quot;{contentPreview}&quot;
            </Text>
          </Column>
        </Row>
      ) : null}

      <Section style={{ textAlign: 'center', marginTop: '32px', marginBottom: '32px' }}>
        <Button style={button.primary} href={postUrl}>
          View Feedback
        </Button>
      </Section>

      {unsubscribeUrl ? (
        <NotificationFooter
          reason={`You received this email because you own a board in ${organizationName}.`}
          unsubscribeUrl={unsubscribeUrl}
          preferencesUrl={preferencesUrl}
        />
      ) : (
        <Text style={typography.footer}>
          You received this email because you own a board in {organizationName}.
        </Text>
      )}
    </EmailLayout>
  )
}
