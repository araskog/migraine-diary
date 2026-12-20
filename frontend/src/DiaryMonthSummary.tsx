import { Text } from '@mantine/core'
import type { VisibleMonthSummary } from './calendarDayVisual'

type DiaryMonthSummaryProps = {
  monthLabel: string
  summary: VisibleMonthSummary
}

export default function DiaryMonthSummary({
  monthLabel,
  summary,
}: DiaryMonthSummaryProps) {
  const headline =
    summary.migraineDays > 0 || summary.acuteMedicationDays > 0
      ? [
          `${summary.migraineDays} migraine day${summary.migraineDays === 1 ? '' : 's'}`,
          summary.acuteMedicationDays > 0
            ? `${summary.acuteMedicationDays} with acute medication`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : 'No migraine days recorded'

  return (
    <Text
      size="xs"
      c="dimmed"
      mt="sm"
      className="diary-month-summary"
      aria-label={`${monthLabel} summary`}
    >
      {headline}
    </Text>
  )
}
