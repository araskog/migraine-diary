import type { ReactNode } from 'react'
import {
  ActionIcon,
  Box,
  Group,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core'
import { IconMoon, IconSun } from '@tabler/icons-react'

type AppHeaderProps = {
  bleed?: boolean
  brandExtra?: ReactNode
  center?: ReactNode
  children?: ReactNode
  onBrandClick?: () => void
}

export default function AppHeader({
  bleed = false,
  brandExtra,
  center,
  children,
  onBrandClick,
}: AppHeaderProps) {
  const { toggleColorScheme } = useMantineColorScheme()
  const colorScheme = useComputedColorScheme('dark')
  const themeLabel = `Switch to ${colorScheme === 'dark' ? 'light' : 'dark'} mode`

  const brand = (
    <Group gap="xs" wrap="nowrap" className="app-brand">
      {onBrandClick ? (
        <UnstyledButton
          type="button"
          className="app-brand-home"
          aria-label="Back to diary"
          onClick={onBrandClick}
        >
          <Group gap="xs" wrap="nowrap">
            <BrandMark />
            <Text className="app-brand-name">Migraine Diary</Text>
          </Group>
        </UnstyledButton>
      ) : (
        <Group gap="xs" wrap="nowrap">
          <BrandMark />
          <Text className="app-brand-name">Migraine Diary</Text>
        </Group>
      )}
      {brandExtra}
    </Group>
  )

  const actions = (
    <Group gap="xs" wrap="nowrap" className="app-header-actions">
      <Tooltip label={themeLabel}>
        <ActionIcon
          aria-label={themeLabel}
          onClick={() => toggleColorScheme()}
        >
          {colorScheme === 'dark' ? (
            <IconSun size={22} stroke={1.8} aria-hidden />
          ) : (
            <IconMoon size={22} stroke={1.8} aria-hidden />
          )}
        </ActionIcon>
      </Tooltip>
      {children}
    </Group>
  )

  const headerClass = center
    ? 'app-header app-header--with-center'
    : 'app-header'

  const body = center ? (
  <div className="app-header-layout">
    <div className="app-header-layout__start">{brand}</div>
    <div className="app-header-layout__center">{center}</div>
    <div className="app-header-layout__end">{actions}</div>
  </div>
  ) : (
    <>
      {brand}
      {actions}
    </>
  )

  if (bleed) {
    return (
      <Box
        component="header"
        className={`${headerClass} app-header--chrome-bleed app-chrome-bleed`}
      >
        {center ? (
          <Box className="app-chrome-inner">{body}</Box>
        ) : (
          <Group
            className="app-chrome-inner"
            justify="space-between"
            gap="sm"
            wrap="nowrap"
          >
            {body}
          </Group>
        )}
      </Box>
    )
  }

  if (center) {
    return (
      <Box component="header" className={headerClass}>
        {body}
      </Box>
    )
  }

  return (
    <Group
      component="header"
      justify="space-between"
      gap="sm"
      wrap="nowrap"
      className={headerClass}
    >
      {body}
    </Group>
  )
}

function BrandMark() {
  return (
    <svg
      className="app-brand-icon"
      viewBox="0 0 128 128"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M87 10C59 4 25 25 20 55 14 87 36 112 62 113c13 0 23-8 28-20-8 11-16 16-27 16-24 0-37-24-32-49C36 33 59 11 87 10Z" />
      <path d="M73 76C68 72 54 59 54 49c0-7 4-11 9-10 5 0 7 5 8 9 3-6 7-10 12-9 7 2 6 9 3 15-3 8-9 16-13 22Z" />
      <path
        d="M73 109c8-6 14-15 17-26"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M82 99c-1-16 8-36 25-42 7 16-8 34-25 42Z" />
      <path d="M85 103c11-10 24-12 32-7-6 12-21 15-32 7Z" />
      <path d="M79 106c-11-3-14-11-12-20 10 2 14 10 12 20Z" />
    </svg>
  )
}
