import { Alert, Button, Stack, Text } from '@mantine/core'

type ConnectionNoticeProps = {
  busy: boolean
  disabled: boolean
  onRetry: () => void
}

export default function ConnectionNotice({
  busy,
  disabled,
  onRetry,
}: ConnectionNoticeProps) {
  return (
    <Alert
      variant="default"
      radius="lg"
      role="status"
      title="Unable to connect"
      className="connection-notice"
    >
      <Stack gap="sm" align="flex-start">
        <Text size="sm">
          Diaries, sign-in, and the demo are unavailable right now. If you were
          already signed in, try again to return to your diary.
        </Text>
        <Button
          size="sm"
          variant="light"
          loading={busy}
          disabled={disabled && !busy}
          onClick={onRetry}
        >
          Try again
        </Button>
      </Stack>
    </Alert>
  )
}
