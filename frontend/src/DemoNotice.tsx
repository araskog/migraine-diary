import { Badge, Button, Group, Paper, Text } from '@mantine/core'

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
      aria-label="Demo mode"
    >
      <Group justify="space-between" gap="md" wrap="wrap">
        <Group gap="sm" wrap="nowrap" className="demo-mode-banner-copy">
          <Badge
            variant="light"
            color="pink"
            radius="xl"
            size="sm"
            className="demo-mode-badge"
          >
            Demo
          </Badge>
          <Text size="sm" c="dimmed" className="demo-mode-banner-detail">
            Sample diary with synthetic data.
          </Text>
        </Group>
        <Button
          className="app-brand-demo"
          color="pink"
          radius="xl"
          variant="light"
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
