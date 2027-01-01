import { Anchor, Modal, ScrollArea, Stack, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'

export const privacyVersion = '2026-12-30'

export function PrivacyPolicyContent() {
  return (
    <Stack gap="md">
      <Text>
        We use your account details and the health information you choose to
        record to provide your saved diary.
      </Text>
      <Text>
        We rely on consent under GDPR Article 6(1)(a), with explicit consent
        under Article 9(2)(a) for health entries. You can correct entries in
        your diary and withdraw consent by deleting your account in Account
        settings. Withdrawal does not affect earlier lawful processing.
      </Text>
      <Text>
        Before deletion, you may request a copy of your data through the privacy
        contact.
      </Text>
      <Text>
        Migraine Diary is operated by Amanda Araskog. Contact:
        amanda.araskog@gmail.com. Hosting providers are Neon (database), Vercel
        (API) and Cloudflare (website). Optional Insights wording may use
        Cloudflare Workers AI on aggregated diary statistics and the names and
        start dates of preventive medications you add, not your personal notes
        or other medication.
      </Text>
      <Text>
        We retain your account and diary until you delete your account or
        withdraw consent. Deletion removes them from the active database.
        Deleted data may remain temporarily in protected recovery copies. Neon
        Free provides up to six hours of restore history; separate snapshots or
        copies may have different retention.
      </Text>
      <Text size="sm">Version {privacyVersion}</Text>
    </Stack>
  )
}

type PrivacyPolicyModalProps = {
  opened: boolean
  onClose: () => void
}

export function PrivacyPolicyModal({
  opened,
  onClose,
}: PrivacyPolicyModalProps) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Your privacy"
      scrollAreaComponent={ScrollArea.Autosize}
    >
      <PrivacyPolicyContent />
    </Modal>
  )
}

type PrivacyPolicyLinkProps = {
  children?: ReactNode
}

export function PrivacyPolicyLink({
  children = 'privacy policy',
}: PrivacyPolicyLinkProps) {
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Anchor
        component="button"
        type="button"
        size="inherit"
        c="var(--mantine-color-anchor)"
        onClick={(event) => {
          event.stopPropagation()
          event.preventDefault()
          setOpened(true)
        }}
      >
        {children}
      </Anchor>
      <PrivacyPolicyModal opened={opened} onClose={() => setOpened(false)} />
    </>
  )
}
