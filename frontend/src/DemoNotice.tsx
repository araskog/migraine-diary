import { Button, Group, Paper, Text } from '@mantine/core'

type DemoModeBannerProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoModeBanner({ busy, onCreateAccount }: DemoModeBannerProps) {
  return (
    <Paper
      className="demo-mode-banner"
      radius="md"
      p="sm"
      withBorder
      bg="var(--app-demo-banner-bg)"
      style={{ borderColor: 'var(--app-demo-banner-border)' }}
      aria-label="Demo mode"
    >
      <Group justify="space-between" gap="md" wrap="nowrap">
        <Text span className="demo-mode-label" c="var(--app-demo-banner-label)">
          Demo
        </Text>
        <Button
          className="app-brand-demo"
          color="pink"
          radius="xl"
          variant="filled"
          disabled={busy}
          onClick={onCreateAccount}
        >
          <span className="demo-cta-label-full">Create account</span>
          <span className="demo-cta-label-short">Sign up</span>
        </Button>
      </Group>
    </Paper>
  )
}
