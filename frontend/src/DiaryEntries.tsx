import { useEffect, useMemo, useState } from 'react'
import {
  Box,
  Button,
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
} from './calendarDayVisual'
import { dateLabel, loadEntries, localDate } from './diary'
import InsightsPanel from './InsightsPanel'
import type { DiaryEntry } from './diary'
import type { PreventiveMedication, Session } from './session'
import './DiaryEntries.css'

type DiaryEntriesProps = {
  csrfToken: string
  disabled: boolean
  saving: boolean
  dirty: boolean
  menstruationTracking: boolean
  preventives: PreventiveMedication[]
  initialEntries?: DiaryEntry[]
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
  preventives,
  initialEntries,
  onDirtyChange,
  onSavingChange,
  onStatusSavingChange,
  onSignedOut,
  onSessionRefreshed,
}: DiaryEntriesProps) {
  const [entries, setEntries] = useState<DiaryEntry[]>(initialEntries ?? [])
  const [date, setDate] = useState(localDate)
  const [selectionOpened, setSelectionOpened] = useState(false)
  const [revision, setRevision] = useState(0)
  const [pendingDate, setPendingDate] = useState<string | null>(null)
  const [visibleMonth, setVisibleMonth] = useState(localDate)
  const [bootstrapped] = useState(() => initialEntries !== undefined)
  const [loading, setLoading] = useState(initialEntries === undefined)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const today = localDate()
  const current = entries.find((entry) => entry.date === date)
  const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
  const dayVisualByDate = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calendarDayVisual>>()
    for (const entry of entries) {
      map.set(entry.date, calendarDayVisual(entry.status, entry.pain_severity))
    }
    return map
  }, [entries])
  useEffect(() => {
    if (bootstrapped && attempt === 0) return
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
  }, [attempt, bootstrapped])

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
        preventives={preventives}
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
            highlightToday={false}
            weekendDays={[]}
            styles={{
              monthCell: {
                padding: '0.1875rem',
              },
              day: {
                borderRadius: 'var(--mantine-radius-md)',
                minHeight: '2.35rem',
                height: 'auto',
                width: '100%',
                fontSize: 'var(--mantine-font-size-sm)',
                '&[data-selected]': {
                  backgroundColor: 'transparent',
                  color: 'var(--mantine-color-text)',
                },
                '&[data-selected]:hover': {
                  backgroundColor: 'var(--app-calendar-cell-hover)',
                  color: 'var(--mantine-color-text)',
                },
                '&[data-selected]:focus': {
                  backgroundColor: 'transparent',
                  color: 'var(--mantine-color-text)',
                },
                '&[data-selected]:focus-visible': {
                  backgroundColor: 'transparent',
                  outline: '2px solid var(--app-calendar-focus-ring)',
                  outlineOffset: 2,
                },
              },
              weekdaysRow: {
                marginBottom: '0.25rem',
              },
            }}
            getDayProps={(day) => {
              const entry = entriesByDate.get(day)
              const visual = dayVisualByDate.get(day) ?? 'unrecorded'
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
              const visual = dayVisualByDate.get(day) ?? 'unrecorded'
              const showDot = visual !== 'unrecorded'
              const showPill =
                entry?.status === 'migraine' && entry.medication_taken === true
              const content = (
                <span className="calendar-day">
                  <span>{Number(day.slice(-2))}</span>
                  <span className="calendar-day-markers" aria-hidden>
                    {showDot ? (
                      <span
                        className={`calendar-day-dot calendar-day-dot--${visual}`}
                      />
                    ) : null}
                    {showPill ? (
                      <span className="calendar-day-med" title="">
                        <IconPill size={11} stroke={1.5} />
                      </span>
                    ) : null}
                  </span>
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
        </Box>
        <Paper
          component="section"
          className="diary-day-details"
          withBorder
          p="lg"
          aria-label={
            current
              ? `Details for ${dateLabel(date)}`
              : `Daily details for ${dateLabel(date)}`
          }
        >
          {current ? (
            <Stack gap="lg">
              <Stack gap="sm" className="diary-day-details-header">
                <Stack gap={2}>
                  <Title order={2} size="h3">
                    Daily details
                  </Title>
                  <Text size="sm" className="diary-details-secondary">
                    {dateLabel(date)}
                  </Text>
                </Stack>
              </Stack>
              <DiaryEntryForm
                key={`${date}-${current.status}-${revision}`}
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
          ) : (
            <Stack gap="sm" className="diary-day-empty">
              <Title order={2} size="h3">
                Daily details
              </Title>
              <Text size="sm" c="dimmed">
                {date === today
                  ? "Mark today's status on the calendar to add details."
                  : "Mark this day's status on the calendar to add details."}
              </Text>
            </Stack>
          )}
        </Paper>
      </SimpleGrid>
    </Stack>
  )
}
