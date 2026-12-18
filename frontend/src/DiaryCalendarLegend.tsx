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
      <Group gap="md" wrap="wrap">
        <Group gap={6}>
          <span
            className="calendar-legend-swatch calendar-legend-swatch--stripe calendar-legend-swatch--pain_mild"
            aria-hidden
          />
          <Text size="xs" fw={500}>
            Mild (0–3)
          </Text>
        </Group>
        <Group gap={6}>
          <span
            className="calendar-legend-swatch calendar-legend-swatch--stripe calendar-legend-swatch--pain_moderate"
            aria-hidden
          />
          <Text size="xs" fw={500}>
            Moderate (4–6)
          </Text>
        </Group>
        <Group gap={6}>
          <span
            className="calendar-legend-swatch calendar-legend-swatch--stripe calendar-legend-swatch--pain_severe"
            aria-hidden
          />
          <Text size="xs" fw={500}>
            Severe (7–10)
          </Text>
        </Group>
      </Group>
      <Group gap="md" wrap="wrap">
        <Group gap={6}>
          <span
            className="calendar-legend-swatch calendar-legend-swatch--stripe calendar-legend-swatch--migraine_free"
            aria-hidden
          />
          <Text size="xs">Migraine-free</Text>
        </Group>
        <Group gap={6}>
          <span
            className="calendar-legend-swatch calendar-legend-swatch--stripe calendar-legend-swatch--migraine_unrated"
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
  )
}
