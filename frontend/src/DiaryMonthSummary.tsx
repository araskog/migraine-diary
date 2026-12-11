import { Group, Stack, Text } from '@mantine/core'
import type { VisibleMonthSummary } from './calendarDayVisual'

type DiaryMonthSummaryProps = {
  monthLabel: string
  summary: VisibleMonthSummary
}

function Stat({
  swatchClass,
  label,
  value,
}: {
  swatchClass?: string
  label: string
  value: number
}) {
  return (
    <Group gap={6} wrap="nowrap">
      {swatchClass ? (
        <span className={`month-summary-swatch ${swatchClass}`} aria-hidden />
      ) : null}
      <Text size="xs" c="dimmed">
        <Text span fw={600} c="var(--mantine-color-text)">
          {value}
        </Text>{' '}
        {label}
      </Text>
    </Group>
  )
}

export default function DiaryMonthSummary({
  monthLabel,
  summary,
}: DiaryMonthSummaryProps) {
  const hasMigraineBreakdown =
    summary.mildDays +
      summary.moderateDays +
      summary.severeDays +
      summary.unratedMigraineDays >
    0

  return (
    <Stack
      gap="xs"
      mt="md"
      className="diary-month-summary"
      aria-label={`${monthLabel} summary`}
    >
      <Text size="xs" fw={600}>
        {monthLabel}
      </Text>
      <Group gap="md" wrap="wrap">
        <Stat label="migraine days" value={summary.migraineDays} />
        <Stat label="migraine-free days" value={summary.migraineFreeDays} />
        {summary.acuteMedicationDays > 0 ? (
          <Stat
            label="acute medication days"
            value={summary.acuteMedicationDays}
          />
        ) : null}
      </Group>
      {hasMigraineBreakdown ? (
        <Group gap="md" wrap="wrap">
          <Stat
            swatchClass="month-summary-swatch--pain_mild"
            label="mild pain"
            value={summary.mildDays}
          />
          <Stat
            swatchClass="month-summary-swatch--pain_moderate"
            label="moderate pain"
            value={summary.moderateDays}
          />
          <Stat
            swatchClass="month-summary-swatch--pain_severe"
            label="severe pain"
            value={summary.severeDays}
          />
          {summary.unratedMigraineDays > 0 ? (
            <Stat
              swatchClass="month-summary-swatch--migraine_unrated"
              label="pain not logged"
              value={summary.unratedMigraineDays}
            />
          ) : null}
        </Group>
      ) : null}
    </Stack>
  )
}
