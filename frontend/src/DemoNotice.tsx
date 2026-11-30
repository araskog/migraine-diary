import { Button, Group, Text } from '@mantine/core'

type DemoHeaderBrandProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoHeaderBrand({
  busy,
  onCreateAccount,
}: DemoHeaderBrandProps) {
  return (
    <Group gap="sm" wrap="nowrap" className="demo-header-brand">
      <Text component="span" className="demo-header-label">
        Demo only
      </Text>
      <Button
        className="app-brand-demo"
        color="pink"
        radius="xl"
        variant="light"
        disabled={busy}
        onClick={onCreateAccount}
      >
        Create account
      </Button>
    </Group>
  )
}
