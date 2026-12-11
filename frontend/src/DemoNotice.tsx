import { Badge, Button, Group } from '@mantine/core'

type DemoHeaderBrandProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoHeaderBrand({
  busy,
  onCreateAccount,
}: DemoHeaderBrandProps) {
  return (
    <Group gap="xs" wrap="nowrap" className="demo-header-actions">
      <Badge
        className="demo-header-badge"
        color="pink"
        variant="light"
        radius="sm"
      >
        Demo
      </Badge>
      <Button
        className="app-brand-demo-cta"
        color="sage"
        radius="xl"
        variant="light"
        size="compact-sm"
        disabled={busy}
        onClick={onCreateAccount}
      >
        <span className="demo-cta-label-full">Create account</span>
        <span className="demo-cta-label-short">Sign up</span>
      </Button>
    </Group>
  )
}