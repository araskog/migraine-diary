import type { ReactNode } from 'react'
import { Box, Tabs } from '@mantine/core'
import { IconCalendar, IconChartBar } from '@tabler/icons-react'
import AppHeader from './AppHeader'

export type DiarySection = 'calendar' | 'insights'

type DiarySectionTabsProps = {
  value: DiarySection
  onChange: (value: DiarySection) => void
  disabled?: boolean
  headerBleed?: boolean
  onBrandClick?: () => void
  headerActions?: ReactNode
  children: ReactNode
}

function isDiarySection(value: string): value is DiarySection {
  return value === 'calendar' || value === 'insights'
}

export default function DiarySectionTabs({
  value,
  onChange,
  disabled = false,
  headerBleed = false,
  onBrandClick,
  headerActions,
  children,
}: DiarySectionTabsProps) {
  const tabList = (
    <Tabs.List aria-label="Diary views">
      <Tabs.Tab
        value="calendar"
        disabled={disabled}
        leftSection={
          <IconCalendar
            className="diary-section-tabs__icon"
            size={22}
            stroke={1.75}
            aria-hidden
          />
        }
      >
        Calendar
      </Tabs.Tab>
      <Tabs.Tab
        value="insights"
        disabled={disabled}
        leftSection={
          <IconChartBar
            className="diary-section-tabs__icon"
            size={22}
            stroke={1.75}
            aria-hidden
          />
        }
      >
        Statistics
      </Tabs.Tab>
    </Tabs.List>
  )

  return (
    <Tabs
      value={value}
      onChange={(next) => {
        if (next && isDiarySection(next)) onChange(next)
      }}
      keepMounted={false}
      color="sage"
      variant="default"
      classNames={{
        root: 'diary-section-tabs',
        list: 'diary-section-tabs__list',
        tab: 'diary-section-tabs__tab',
        panel: 'diary-section-tabs__panel',
      }}
    >
      <Box className="diary-section-chrome app-chrome-bleed">
        <AppHeader
          bleed={headerBleed}
          center={tabList}
          onBrandClick={onBrandClick}
        >
          {headerActions}
        </AppHeader>
      </Box>
      {children}
    </Tabs>
  )
}
