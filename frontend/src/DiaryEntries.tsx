import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Group,
  Paper,
  Popover,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { IconPill } from '@tabler/icons-react'
import { DatePicker } from '@mantine/dates'
import LoadingIndicator from './LoadingIndicator'
import DiaryEntryForm from './DiaryEntryForm'
import DiaryStatusPicker from './DiaryStatusPicker'
import ConfirmDialog from './ConfirmDialog'
import ErrorMessages from './ErrorMessages'
import {
  calendarDayDescription,
  calendarDayVisual,
  calendarDayVisualClass,
  calendarStatusSummary,
  summarizeVisibleMonth,
} from './calendarDayVisual'
import { dateLabel, loadEntries, localDate } from './diary'
import DiaryMonthSummary from './DiaryMonthSummary'
import InsightsPanel from './InsightsPanel'
import type { DiaryEntry } from './diary'
import type { Session } from './session'
import './DiaryEntries.css'

type DiaryEntriesProps = {
  csrfToken: string
  disabled: boolean
  saving: boolean
  dirty: boolean
  menstruationTracking: boolean
  onDirtyChange: (dirty: boolean) => void
  onSavingChange: (saving: boolean) => void
  onStatusSavingChange: (saving: boolean) => void
  onSignedOut: (session: Session) => void
  onSessionRefreshed: (session: Session) => void
}

export default function DiaryEntries({
  csrfToken,
  disabled,
  saving,
  dirty,
  menstruationTracking,
  onDirtyChange,
  onSavingChange,
  onStatusSavingChange,
  onSignedOut,
  onSessionRefreshed,
}: DiaryEntriesProps) {
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [date, setDate] = useState(localDate)
  const [selectionOpened, setSelectionOpened] = useState(false)
  const [revision, setRevision] = useState(0)
  const [pendingDate, setPendingDate] = useState<string | null>(null)
  const [visibleMonth, setVisibleMonth] = useState(localDate)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const today = localDate()
  const current = entries.find((entry) => entry.date === date)
  const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
  const monthSummary = summarizeVisibleMonth(entries, visibleMonth)
  const visibleMonthLabel = new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${visibleMonth.slice(0, 7)}-15T12:00:00`))

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const saved = await loadEntries(controller.signal)
        if (!controller.signal.aborted) setEntries(saved)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])

  if (loading) return <LoadingIndicator fullPage label="Loading diary" />
  if (failed)
    return (
      <Stack gap="md">
        <ErrorMessages
          messages={['Unable to load your diary. Please try again.']}
        />
        <Button
          variant="light"
          disabled={disabled}
          onClick={() => {
            setFailed(false)
            setLoading(true)
            setAttempt((value) => value + 1)
          }}
        >
          Try again
        </Button>
      </Stack>
    )

  return (
    <Stack gap="lg" className="diary-entries">
      <InsightsPanel
        entries={entries}
        loading={loading}
        csrfToken={csrfToken}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl" verticalSpacing="xl">
        <ConfirmDialog
          opened={pendingDate !== null}
          title="Unsaved details"
          message="Discard your unfinished details and choose another day?"
          confirmLabel="Discard and continue"
          onClose={() => setPendingDate(null)}
          onConfirm={() => {
            if (pendingDate) {
              setDate(pendingDate)
              setSelectionOpened(true)
            }
            setRevision((value) => value + 1)
            setPendingDate(null)
          }}
        />
        <Box className="diary-calendar-column">
          <DatePicker
            aria-label="Diary calendar"
            value={date}
            date={visibleMonth}
            onDateChange={(month) => {
              if (!disabled && !saving) {
                setVisibleMonth(month)
                setSelectionOpened(false)
              }
            }}
            onChange={(value) => {
              if (!disabled && !saving && value && value <= localDate()) {
                if (dirty) {
                  setPendingDate(value)
                  return
                }
                setDate(value)
                setSelectionOpened(true)
              }
            }}
            firstDayOfWeek={1}
            fullWidth
            maxLevel="year"
            onLevelChange={() => setSelectionOpened(false)}
            ariaLabels={{
              monthLevelControl: 'Choose month',
              previousMonth: 'Previous month',
              nextMonth: 'Next month',
              previousYear: 'Previous year',
              nextYear: 'Next year',
            }}
            maxDate={today}
            size="md"
            withCellSpacing
            weekendDays={[]}
            styles={{
              monthCell: {
                padding: '0.1875rem',
              },
              day: {
                borderRadius: 'var(--mantine-radius-sm)',
                minHeight: '2.75rem',
                height: 'auto',
                width: '100%',
                fontSize: 'var(--mantine-font-size-sm)',
              },
              weekdaysRow: {
                marginBottom: '0.25rem',
              },
            }}
            getDayProps={(day) => {
              const entry = entriesByDate.get(day)
              const visual = calendarDayVisual(
                entry?.status,
                entry?.pain_severity,
              )
              const busyClass =
                (disabled || saving) && day <= today ? 'calendar-day-busy' : ''
              return {
                disabled: day > today,
                'aria-disabled': disabled || saving || day > today,
                className:
                  `${calendarDayVisualClass(visual)} ${busyClass}`.trim() ||
                  undefined,
                'aria-label': `${dateLabel(day)}, ${
                  day > today
                    ? 'Future date'
                    : calendarDayDescription(
                        entry?.status,
                        entry?.pain_severity,
                        entry?.medication_taken,
                      )
                }`,
                onClick: () => {
                  if (disabled || saving || day > today) return
                  if (day === date) setSelectionOpened(true)
                },
              }
            }}
            renderDay={(day) => {
              const entry = entriesByDate.get(day)
              const showPill =
                entry?.status === 'migraine' && entry.medication_taken === true
              const content = (
                <span className="calendar-day">
                  <span>{Number(day.slice(-2))}</span>
                  {showPill ? (
                    <span className="calendar-day-med" aria-hidden title="">
                      <IconPill size={11} stroke={2.25} />
                    </span>
                  ) : null}
                </span>
              )
              if (day !== date) return content
              return (
                <Popover
                  opened={selectionOpened}
                  onChange={(opened) => {
                    if (!disabled) setSelectionOpened(opened)
                  }}
                  position="bottom"
                  width={190}
                  shadow="sm"
                  trapFocus
                  returnFocus
                >
                  <Popover.Target>{content}</Popover.Target>
                  <Popover.Dropdown
                    p="xs"
                    aria-label={`Status for ${dateLabel(date)}`}
                  >
                    <DiaryStatusPicker
                      key={date}
                      date={date}
                      entry={current}
                      csrfToken={csrfToken}
                      disabled={disabled || saving}
                      onCleared={() => {
                        setSelectionOpened(false)
                        setEntries((previous) =>
                          previous.filter((entry) => entry.date !== date),
                        )
                      }}
                      onSaved={(saved) => {
                        setSelectionOpened(false)
                        setEntries((previous) => [
                          ...previous.filter(
                            (entry) => entry.date !== saved.date,
                          ),
                          saved,
                        ])
                      }}
                      onSavingChange={onStatusSavingChange}
                      onSignedOut={onSignedOut}
                      onSessionRefreshed={onSessionRefreshed}
                    />
                  </Popover.Dropdown>
                </Popover>
              )
            }}
          />
          <Group gap="md" mt="md" wrap="wrap" aria-label="Calendar legend">
            <Group gap={6}>
              <span
                className="calendar-legend-swatch calendar-legend-swatch--migraine_free"
                aria-hidden
              />
              <Text size="xs">Migraine-free</Text>
            </Group>
            <Group gap={6}>
              <span
                className="calendar-legend-swatch calendar-legend-swatch--pain_mild"
                aria-hidden
              />
              <Text size="xs">Mild pain (0–3)</Text>
            </Group>
            <Group gap={6}>
              <span
                className="calendar-legend-swatch calendar-legend-swatch--pain_moderate"
                aria-hidden
              />
              <Text size="xs">Moderate (4–6)</Text>
            </Group>
            <Group gap={6}>
              <span
                className="calendar-legend-swatch calendar-legend-swatch--pain_severe"
                aria-hidden
              />
              <Text size="xs">Severe (7–10)</Text>
            </Group>
            <Group gap={6}>
              <span
                className="calendar-legend-swatch calendar-legend-swatch--migraine_unrated"
                aria-hidden
              />
              <Text size="xs">Migraine, pain not logged</Text>
            </Group>
            <Group gap={6}>
              <span className="calendar-legend-med" aria-hidden>
                <IconPill size={12} stroke={2.25} />
              </span>
              <Text size="xs">Acute medication</Text>
            </Group>
          </Group>
          <DiaryMonthSummary
            monthLabel={visibleMonthLabel}
            summary={monthSummary}
          />
        </Box>
        {current && (
          <Paper
            component="section"
            className="diary-day-details"
            withBorder
            p="lg"
            aria-label={`Details for ${dateLabel(date)}`}
          >
            <Stack gap="lg">
              <Stack gap="sm" className="diary-day-details-header">
                <Group
                  justify="space-between"
                  align="flex-start"
                  wrap="nowrap"
                  gap="md"
                >
                  <Stack gap={2}>
                    <Title order={2} size="h3">
                      Daily details
                    </Title>
                    <Text size="sm" className="diary-details-secondary">
                      {dateLabel(date)}
                    </Text>
                  </Stack>
                  <span
                    className={`diary-day-details-swatch calendar-day-visual--${calendarDayVisual(current.status, current.pain_severity)}`}
                    aria-hidden
                  />
                </Group>
                <Text size="sm" fw={500}>
                  {calendarStatusSummary(current.status, current.pain_severity)}
                </Text>
              </Stack>
              <DiaryEntryForm
                key={`${date}-${current?.status ?? ''}-${revision}`}
                date={date}
                entry={current}
                csrfToken={csrfToken}
                disabled={disabled}
                menstruationTracking={menstruationTracking}
                onSaved={(saved) =>
                  setEntries((previous) => [
                    ...previous.filter((entry) => entry.date !== saved.date),
                    saved,
                  ])
                }
                onDirtyChange={onDirtyChange}
                onSavingChange={onSavingChange}
                onSignedOut={onSignedOut}
                onSessionRefreshed={onSessionRefreshed}
              />
            </Stack>
          </Paper>
        )}
      </SimpleGrid>
    </Stack>
  )
}
