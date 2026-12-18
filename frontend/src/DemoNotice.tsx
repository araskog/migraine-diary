import { Badge, Button, Group } from '@mantine/core'

type DemoHeaderStripProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoHeaderStrip({
  busy,
  onCreateAccount,
}: DemoHeaderStripProps) {
  return (
    <Group className="demo-header-strip" gap={6} wrap="nowrap">
      <Badge
        className="demo-mode-badge"
        variant="light"
        color="pink"
        radius="xl"
        size="sm"
      >
        Demo
      </Badge>
      <Button
        className="demo-create-account"
        color="pink"
        variant="filled"
        size="compact-sm"
        radius="xl"
        disabled={busy}
        onClick={onCreateAccount}
      >
        <span className="demo-cta-label-full">Create account</span>
        <span className="demo-cta-label-short">Sign up</span>
      </Button>
    </Group>
  )
}
