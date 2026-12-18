import { Stack, Text } from '@mantine/core'
import {
  calendarDayVisualClass,
  visibleMonthWeekRows,
} from './calendarDayVisual'
import type { DiaryEntry } from './diary'

type DiaryCalendarWeekHeatProps = {
  entries: DiaryEntry[]
  visibleMonth: string
  firstDayOfWeek?: number
}

export default function DiaryCalendarWeekHeat({
  entries,
  visibleMonth,
  firstDayOfWeek = 1,
}: DiaryCalendarWeekHeatProps) {
  const weeks = visibleMonthWeekRows(entries, visibleMonth, firstDayOfWeek)

  return (
    <Stack
      gap={6}
      className="diary-calendar-week-heat"
      aria-label="Week overview"
    >
      <Text size="xs" c="dimmed">
        Week overview
      </Text>
      <div className="diary-calendar-week-heat-grid">
        {weeks.map((week, weekIndex) => (
          <div
            key={week[0]?.date ?? weekIndex}
            className="diary-calendar-week-heat-row"
          >
            {week.map((cell) => (
              <span
                key={cell.date}
                className={`diary-calendar-week-heat-cell ${calendarDayVisualClass(cell.visual)}${cell.inMonth ? '' : ' diary-calendar-week-heat-cell--outside'}`}
                title={cell.date}
              />
            ))}
          </div>
        ))}
      </div>
    </Stack>
  )
}
