import { Stack, Text } from '@mantine/core'
import type { VisibleMonthSummary } from './calendarDayVisual'

type DiaryMonthSummaryProps = {
  monthLabel: string
  summary: VisibleMonthSummary
}

function formatBreakdown(summary: VisibleMonthSummary): string | null {
  const parts: string[] = []
  if (summary.mildDays > 0) parts.push(`${summary.mildDays} mild`)
  if (summary.moderateDays > 0) parts.push(`${summary.moderateDays} moderate`)
  if (summary.severeDays > 0) parts.push(`${summary.severeDays} severe`)
  if (summary.unratedMigraineDays > 0) {
    parts.push(`${summary.unratedMigraineDays} pain not logged`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

export default function DiaryMonthSummary({
  monthLabel,
  summary,
}: DiaryMonthSummaryProps) {
  const breakdown = formatBreakdown(summary)
  const headline = [
    `${summary.migraineDays} migraine day${summary.migraineDays === 1 ? '' : 's'}`,
    summary.acuteMedicationDays > 0
      ? `${summary.acuteMedicationDays} with acute medication`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Stack
      gap={4}
      mt="md"
      className="diary-month-summary"
      aria-label={`${monthLabel} summary`}
    >
      <Text size="xs" fw={600}>
        {monthLabel}
      </Text>
      {summary.migraineDays > 0 || summary.acuteMedicationDays > 0 ? (
        <Text size="xs" c="dimmed">
          {headline}
        </Text>
      ) : (
        <Text size="xs" c="dimmed">
          No migraine days recorded
        </Text>
      )}
      {breakdown ? (
        <Text size="xs" c="dimmed">
          {breakdown}
        </Text>
      ) : null}
    </Stack>
  )
}
