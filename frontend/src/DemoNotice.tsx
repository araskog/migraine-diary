import { Badge, Button } from '@mantine/core'

export function DemoBadge() {
  return (
    <Badge
      className="demo-mode-badge"
      variant="outline"
      color="gray"
      radius="sm"
      size="sm"
    >
      Demo
    </Badge>
  )
}

type DemoCreateAccountButtonProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoCreateAccountButton({
  busy,
  onCreateAccount,
}: DemoCreateAccountButtonProps) {
  return (
    <Button
      className="demo-create-account"
      color="sage"
      variant="light"
      size="compact-sm"
      radius="md"
      disabled={busy}
      onClick={onCreateAccount}
    >
      <span className="demo-cta-label-full">Create account</span>
      <span className="demo-cta-label-short">Sign up</span>
    </Button>
  )
}
