import { useEffect, useMemo, useState } from 'react'
import {
  Accordion,
  Badge,
  Box,
  Group,
  Paper,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core'
import { IconBulb, IconSparkles } from '@tabler/icons-react'
import {
  analyzeAllInsightFacts,
  analyzeInsightFacts,
  buildInsightsFingerprint,
  buildNarrateDiaryContext,
  entriesInWindow,
  fetchNarratedInsightLines,
  hashInsightsFingerprint,
  readNarrateCache,
  templateInsightLines,
  writeNarrateCache,
} from './insights/index.ts'
import { localDate, type DiaryEntry } from './diary'
import LoadingIndicator from './LoadingIndicator'
import './InsightsPanel.css'

type InsightsPanelProps = {
  entries: DiaryEntry[]
  loading: boolean
  csrfToken: string
}

function formatAiSummary(lines: string[]): string {
  return lines.join(' ').replace(/\s+/g, ' ').trim()
}

function InsightLineCards({ lines }: { lines: string[] }) {
  const multiple = lines.length > 1
  return (
    <Stack gap={multiple ? 'sm' : 0}>
      {lines.map((line, index) => (
        <Paper
          key={line}
          component="article"
          p="md"
          radius="md"
          className="insights-panel-line"
        >
          <Group gap="md" wrap="nowrap" align="center">
            <ThemeIcon
              size={26}
              radius="xl"
              variant="light"
              color="sage"
              aria-hidden
            >
              <Text span size="xs" fw={700} component="span">
                {index + 1}
              </Text>
            </ThemeIcon>
            <Text size="sm" lh={1.55} style={{ flex: 1, minWidth: 0 }}>
              {line}
            </Text>
          </Group>
        </Paper>
      ))}
    </Stack>
  )
}

export default function InsightsPanel({
  entries,
  loading,
  csrfToken,
}: InsightsPanelProps) {
  const [opened, setOpened] = useState<string | null>(null)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [wordingBusy, setWordingBusy] = useState(false)
  const [hasAiSummary, setHasAiSummary] = useState(false)

  const today = localDate()
  const windowEntries = useMemo(
    () => entriesInWindow(entries, today),
    [entries, today],
  )
  const analysis = useMemo(
    () => analyzeInsightFacts(windowEntries),
    [windowEntries],
  )
  const templateLines = useMemo(
    () => templateInsightLines(analysis),
    [analysis],
  )
  const fingerprint = useMemo(
    () => buildInsightsFingerprint(entries),
    [entries],
  )
  const diaryContext = useMemo(
    () => buildNarrateDiaryContext(entries, today),
    [entries, today],
  )
  const allFacts = useMemo(
    () => analyzeAllInsightFacts(windowEntries),
    [windowEntries],
  )
  const isOpen = opened === 'insights'
  const hasFactInsights = analysis.facts.length > 0

  useEffect(() => {
    if (!isOpen || loading) return
    if (analysis.facts.length === 0) {
      setAiSummary(null)
      setHasAiSummary(false)
      return
    }

    const cached = readNarrateCache(fingerprint)
    if (cached) {
      setAiSummary(formatAiSummary(cached))
      setHasAiSummary(true)
      return
    }

    const controller = new AbortController()
    async function narrate() {
      setWordingBusy(true)
      setAiSummary(null)
      setHasAiSummary(false)
      const digest = await hashInsightsFingerprint(fingerprint)
      const aiLines = await fetchNarratedInsightLines(
        digest,
        analysis.facts,
        csrfToken,
        controller.signal,
        diaryContext,
        allFacts,
      )
      if (controller.signal.aborted) return
      if (aiLines && aiLines.length > 0) {
        writeNarrateCache(fingerprint, aiLines)
        setAiSummary(formatAiSummary(aiLines))
        setHasAiSummary(true)
      }
      setWordingBusy(false)
    }
    void narrate()
    return () => controller.abort()
  }, [
    isOpen,
    loading,
    analysis,
    fingerprint,
    csrfToken,
    diaryContext,
    allFacts,
  ])

  const showAiSummarySlot = hasFactInsights && (wordingBusy || hasAiSummary)

  return (
    <Box component="section" aria-label="Insights" className="insights-panel">
      <Accordion
        radius="lg"
        value={opened}
        onChange={setOpened}
        chevronPosition="right"
      >
        <Accordion.Item value="insights">
          <Accordion.Control
            className="insights-panel-control"
            icon={
              <ThemeIcon size={32} radius="md" color="sage" variant="light">
                <IconBulb size={18} stroke={1.75} aria-hidden />
              </ThemeIcon>
            }
          >
            <Group
              justify="space-between"
              wrap="nowrap"
              align="center"
              gap="md"
              w="100%"
              pr="xs"
            >
              <Stack gap={2} mih={0} style={{ flex: 1, minWidth: 0 }}>
                <Text
                  fw={700}
                  size="sm"
                  c="light-dark(var(--mantine-color-sage-9), var(--mantine-color-sage-2))"
                >
                  Insights
                </Text>
                <Text size="xs" className="insights-panel-subtitle">
                  Patterns from your last three months
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {hasFactInsights ? (
                  <Badge
                    size="sm"
                    variant="light"
                    color="sage"
                    visibleFrom="xs"
                  >
                    {analysis.facts.length}{' '}
                    {analysis.facts.length === 1 ? 'pattern' : 'patterns'}
                  </Badge>
                ) : null}
                {hasAiSummary ? (
                  <Badge
                    size="sm"
                    variant="light"
                    color="sage"
                    leftSection={<IconSparkles size={12} stroke={1.75} />}
                  >
                    AI SUMMARY
                  </Badge>
                ) : null}
              </Group>
            </Group>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="md" className="insights-panel-body">
              {loading ? (
                <LoadingIndicator label="Loading diary" />
              ) : (
                <>
                  {showAiSummarySlot ? (
                    <Paper
                      radius="md"
                      p="md"
                      className="insights-panel-ai-summary"
                    >
                      <Group
                        gap="sm"
                        wrap="nowrap"
                        align="center"
                        mb="xs"
                        className="insights-panel-ai-summary-heading"
                      >
                        <ThemeIcon
                          size={28}
                          radius="md"
                          variant="light"
                          color="sage"
                          aria-hidden
                        >
                          <IconSparkles size={16} stroke={1.75} />
                        </ThemeIcon>
                        <Text
                          fw={600}
                          size="sm"
                          c="light-dark(var(--mantine-color-sage-9), var(--mantine-color-sage-2))"
                        >
                          AI assisted summary
                        </Text>
                      </Group>
                      {wordingBusy && !aiSummary ? (
                        <LoadingIndicator label="Preparing AI summary" />
                      ) : aiSummary ? (
                        <Text size="sm" lh={1.6}>
                          {aiSummary}
                        </Text>
                      ) : null}
                    </Paper>
                  ) : null}
                  <InsightLineCards lines={templateLines} />
                  <Box className="insights-panel-disclaimer">
                    <Text size="xs" c="dimmed" lh={1.55}>
                      These observations reflect what you logged. They are not
                      medical advice and do not prove cause and effect.
                    </Text>
                  </Box>
                </>
              )}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Box>
  )
}
