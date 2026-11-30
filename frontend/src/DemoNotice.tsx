import { Button, Text } from '@mantine/core'

type DemoCreateAccountProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoOnlyLabel() {
  return (
    <Text component="span" className="demo-header-label">
      Demo only
    </Text>
  )
}

export function DemoCreateAccountButton({
  busy,
  onCreateAccount,
}: DemoCreateAccountProps) {
  return (
    <Button
      size="compact-sm"
      color="pink"
      className="demo-header-create-account"
      disabled={busy}
      onClick={onCreateAccount}
    >
      Create account
    </Button>
  )
}
