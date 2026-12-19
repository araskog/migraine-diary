import { UnstyledButton } from '@mantine/core'

export type DiarySection = 'calendar' | 'insights'

type DiarySectionNavProps = {
  value: DiarySection
  onChange: (value: DiarySection) => void
  disabled?: boolean
  className?: string
}

const SECTIONS: { value: DiarySection; label: string }[] = [
  { value: 'calendar', label: 'Calendar' },
  { value: 'insights', label: 'Statistics' },
]

export default function DiarySectionNav({
  value,
  onChange,
  disabled = false,
  className,
}: DiarySectionNavProps) {
  const navClass = ['diary-section-nav', className].filter(Boolean).join(' ')
  return (
    <nav className={navClass} aria-label="Diary views">
      <div className="diary-section-nav__list" role="tablist">
        {SECTIONS.map((section) => {
          const selected = value === section.value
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
              {section.label}
            </UnstyledButton>
          )
        })}
      </div>
    </nav>
  )
}
