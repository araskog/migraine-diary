import { Button, Group, Paper, Text } from '@mantine/core'

type DemoModeBannerProps = {
  busy?: boolean
  onCreateAccount: () => void
}

function DemoModeBannerContent({ busy, onCreateAccount }: DemoModeBannerProps) {
  return (
    <>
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
    </>
  )
}

export function DemoModeBanner({ busy, onCreateAccount }: DemoModeBannerProps) {
  return (
    <Paper
      className="demo-mode-banner demo-mode-banner--page-top app-chrome-bleed"
      radius={0}
      withBorder
      bg="var(--app-demo-banner-bg)"
      style={{ borderColor: 'var(--app-demo-banner-border)' }}
      aria-label="Demo mode"
    >
      <Group
        className="demo-mode-banner__inner app-chrome-inner"
        justify="space-between"
        gap="md"
        wrap="nowrap"
      >
        <DemoModeBannerContent busy={busy} onCreateAccount={onCreateAccount} />
      </Group>
    </Paper>
  )
}
