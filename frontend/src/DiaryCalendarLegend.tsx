import { Group, Stack, Text } from '@mantine/core'
import { IconPill } from '@tabler/icons-react'

export default function DiaryCalendarLegend() {
  return (
    <Stack
      gap="xs"
      mt="md"
      className="diary-calendar-legend"
      aria-label="Calendar legend"
    >
      <Text size="xs" fw={600}>
        Legend
      </Text>
      <Stack gap={8}>
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            Migraine day — pain severity
          </Text>
          <div className="calendar-legend-severity-ramp" aria-hidden />
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Text size="xs" c="dimmed">
              Mild 0–3
            </Text>
            <Text size="xs" c="dimmed">
              Moderate 4–6
            </Text>
            <Text size="xs" c="dimmed">
              Severe 7–10
            </Text>
          </Group>
        </Stack>
        <Group gap="md" wrap="wrap">
          <Group gap={6}>
            <span
              className="calendar-legend-swatch calendar-legend-swatch--migraine_free"
              aria-hidden
            />
            <Text size="xs">Migraine-free</Text>
          </Group>
          <Group gap={6}>
            <span
              className="calendar-legend-swatch calendar-legend-swatch--migraine_unrated"
              aria-hidden
            />
            <Text size="xs">Pain not logged</Text>
          </Group>
          <Group gap={6}>
            <span className="calendar-legend-med" aria-hidden>
              <IconPill size={12} stroke={2.25} />
            </span>
            <Text size="xs">Acute medication</Text>
          </Group>
        </Group>
      </Stack>
    </Stack>
  )
}
