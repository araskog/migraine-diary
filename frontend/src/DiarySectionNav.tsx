import { UnstyledButton } from '@mantine/core'
import { IconCalendar, IconChartBar } from '@tabler/icons-react'

export type DiarySection = 'calendar' | 'insights'

type DiarySectionNavProps = {
  value: DiarySection
  onChange: (value: DiarySection) => void
  disabled?: boolean
  className?: string
  variant: 'header' | 'dock'
}

const SECTIONS: {
  value: DiarySection
  label: string
  icon: typeof IconCalendar
}[] = [
  { value: 'calendar', label: 'Calendar', icon: IconCalendar },
  { value: 'insights', label: 'Statistics', icon: IconChartBar },
]

export default function DiarySectionNav({
  value,
  onChange,
  disabled = false,
  className,
  variant,
}: DiarySectionNavProps) {
  const navClass = [
    'diary-section-nav',
    `diary-section-nav--${variant}`,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <nav className={navClass} aria-label="Diary views">
      <div
        className={
          variant === 'dock'
            ? 'diary-section-nav__dock'
            : 'diary-section-nav__list'
        }
        role="tablist"
      >
        {SECTIONS.map((section) => {
          const selected = value === section.value
          const Icon = section.icon
          return (
            <UnstyledButton
              key={section.value}
              type="button"
              role="tab"
              aria-selected={selected}
              disabled={disabled}
              className={`diary-section-nav__tab${selected ? ' diary-section-nav__tab--selected' : ''}`}
              onClick={() => onChange(section.value)}
            >
              {variant === 'dock' ? (
                <>
                  <Icon size={22} stroke={1.75} aria-hidden />
                  <span className="diary-section-nav__dock-label">
                    {section.label}
                  </span>
                </>
              ) : (
                <>
                  <Icon
                    className="diary-section-nav__header-icon"
                    size={17}
                    stroke={1.85}
                    aria-hidden
                  />
                  <span>{section.label}</span>
                </>
              )}
            </UnstyledButton>
          )
        })}
      </div>
    </nav>
  )
}
