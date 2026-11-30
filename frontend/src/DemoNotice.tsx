import { Button } from '@mantine/core'

type DemoHeaderBrandProps = {
  busy?: boolean
  onCreateAccount: () => void
}

export function DemoHeaderBrand({
  busy,
  onCreateAccount,
}: DemoHeaderBrandProps) {
  return (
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
  )
}
