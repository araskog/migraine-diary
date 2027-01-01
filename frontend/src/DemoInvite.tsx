import { Button } from '@mantine/core'

import { importDiaryPage } from './diaryPageImport'

type DemoInviteProps = {
  busy?: boolean
  disabled?: boolean
  onStart: () => void
}

export default function DemoInvite({
  busy,
  disabled,
  onStart,
}: DemoInviteProps) {
  function prefetchDiary() {
    void importDiaryPage()
  }

  return (
    <Button
      className="app-brand-demo"
      color="pink"
      radius="xl"
      variant="light"
      aria-busy={busy}
      loading={busy}
      disabled={disabled}
      onPointerEnter={prefetchDiary}
      onFocus={prefetchDiary}
      onClick={onStart}
    >
      Try the demo
    </Button>
  )
}
