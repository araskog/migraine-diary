import calendar
import uuid
from datetime import date, timedelta

from django.db import transaction

from diary.models import DiaryEntry

from .models import User

DEMO_EMAIL_DOMAIN = "demo.session.example.test"
MAX_UNRECORDED_DAYS_PER_MONTH = 5
# Prefer these calendar days as gaps when they have no seeded entry (stable across demos).
UNRECORDED_DAY_CANDIDATES = (2, 7, 13, 19, 25, 4, 11, 18, 26, 1, 9, 16, 23, 28)

# Offsets are days before the reference "today" supplied when seeding.
# Migraines cluster every 7 days so weekday insights are stable; optional fields
# support three ranked pattern cards (weekday, sleep duration, medication).
# Short nights go with migraine days and with more pain, so that the AI summary
# has clear findings to write about.
SAMPLE_ENTRY_SPECS = [
    {"days_ago": 29, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 28,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 8,
        "sleep": DiaryEntry.Sleep.POOR,
        "sleep_duration": DiaryEntry.SleepDuration.LESS,
        "medication_taken": False,
    },
    {"days_ago": 26, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 21,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 7,
        "sleep": DiaryEntry.Sleep.POOR,
        "sleep_duration": DiaryEntry.SleepDuration.LESS,
        "medication_taken": False,
        "symptoms": ["nausea", "light_sensitivity"],
    },
    {"days_ago": 18, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 14,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 5,
        "sleep_duration": DiaryEntry.SleepDuration.USUAL,
        "medication_taken": True,
        "medication_name": "Sample reliever",
    },
    {"days_ago": 11, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 10,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 4,
        "sleep_duration": DiaryEntry.SleepDuration.USUAL,
        "medication_taken": False,
    },
    {"days_ago": 8, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 7,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 8,
        "sleep": DiaryEntry.Sleep.POOR,
        "sleep_duration": DiaryEntry.SleepDuration.LESS,
        "medication_taken": False,
        "symptoms": ["nausea", "fatigue"],
    },
    {"days_ago": 5, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 4,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 3,
        "sleep_duration": DiaryEntry.SleepDuration.USUAL,
        "medication_taken": False,
        "symptoms": ["light_sensitivity"],
    },
    {"days_ago": 2, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 1,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 5,
        "sleep_duration": DiaryEntry.SleepDuration.USUAL,
        "medication_taken": False,
    },
]

# (months_before_reference_month, day_of_month, entry fields)
PRIOR_MONTH_MIGRAINE_SPECS = [
    (
        2,
        11,
        {
            "pain_severity": 8,
            "sleep": DiaryEntry.Sleep.POOR,
            "sleep_duration": DiaryEntry.SleepDuration.LESS,
            "symptoms": ["nausea", "light_sensitivity"],
        },
    ),
    (
        2,
        24,
        {
            "pain_severity": 4,
            "sleep": DiaryEntry.Sleep.GOOD,
            "sleep_duration": DiaryEntry.SleepDuration.MORE,
        },
    ),
    (
        1,
        6,
        {
            "pain_severity": 5,
            "medication_taken": True,
            "medication_name": "Sample reliever",
            "sleep": DiaryEntry.Sleep.OKAY,
            "sleep_duration": DiaryEntry.SleepDuration.USUAL,
            "symptoms": ["fatigue"],
        },
    ),
    (
        1,
        16,
        {
            "pain_severity": 7,
            "sleep": DiaryEntry.Sleep.POOR,
            "sleep_duration": DiaryEntry.SleepDuration.LESS,
            "symptoms": ["neck_pain"],
        },
    ),
]


def demo_email():
    return f"demo-{uuid.uuid4().hex}@{DEMO_EMAIL_DOMAIN}"


def _date_in_months_before(reference_date: date, months_before: int, day: int) -> date:
    year = reference_date.year
    month = reference_date.month - months_before
    while month < 1:
        month += 12
        year -= 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, last_day))


def _diary_entry_from_spec(user, entry_date: date, spec: dict) -> DiaryEntry:
    return DiaryEntry(
        user=user,
        date=entry_date,
        status=spec["status"],
        pain_severity=spec.get("pain_severity"),
        medication_taken=spec.get("medication_taken"),
        medication_name=spec.get("medication_name", ""),
        sleep=spec.get("sleep", ""),
        sleep_duration=spec.get("sleep_duration", ""),
        symptoms=spec.get("symptoms", []),
        on_period=spec.get("on_period"),
    )


def _demo_coverage_start(reference_date: date) -> date:
    earliest = reference_date - timedelta(
        days=max(spec["days_ago"] for spec in SAMPLE_ENTRY_SPECS)
    )
    for months_before, day, _fields in PRIOR_MONTH_MIGRAINE_SPECS:
        earliest = min(
            earliest,
            _date_in_months_before(reference_date, months_before, day),
        )
    return date(earliest.year, earliest.month, 1)


def _unrecorded_days_for_month(
    year: int, month: int, last_day_inclusive: int, by_date: dict[date, DiaryEntry]
) -> set[date]:
    gaps: set[date] = set()
    for day in UNRECORDED_DAY_CANDIDATES:
        if len(gaps) >= MAX_UNRECORDED_DAYS_PER_MONTH:
            break
        if day > last_day_inclusive:
            continue
        candidate = date(year, month, day)
        if candidate not in by_date:
            gaps.add(candidate)
    return gaps


def _fill_demo_month_coverage(
    by_date: dict[date, DiaryEntry],
    user,
    *,
    reference_date: date,
) -> None:
    start = _demo_coverage_start(reference_date)
    year, month = start.year, start.month
    end_year, end_month = reference_date.year, reference_date.month

    while (year, month) <= (end_year, end_month):
        last_dom = calendar.monthrange(year, month)[1]
        if (year, month) == (end_year, end_month):
            last_dom = min(last_dom, reference_date.day)
        gaps = _unrecorded_days_for_month(year, month, last_dom, by_date)
        for day in range(1, last_dom + 1):
            entry_date = date(year, month, day)
            if entry_date in by_date or entry_date in gaps:
                continue
            by_date[entry_date] = _diary_entry_from_spec(
                user,
                entry_date,
                {
                    "status": DiaryEntry.Status.MIGRAINE_FREE,
                    "sleep_duration": DiaryEntry.SleepDuration.USUAL,
                },
            )

        if month == 12:
            year += 1
            month = 1
        else:
            month += 1


def prior_month_migraine_specs(reference_date: date) -> list[tuple[date, dict]]:
    specs = []
    for months_before, day, fields in PRIOR_MONTH_MIGRAINE_SPECS:
        entry_date = _date_in_months_before(reference_date, months_before, day)
        spec = {**fields, "status": DiaryEntry.Status.MIGRAINE}
        specs.append((entry_date, spec))
    return specs


def seed_sample_entries(user, *, reference_date):
    by_date: dict[date, DiaryEntry] = {}
    for spec in SAMPLE_ENTRY_SPECS:
        entry_date = reference_date - timedelta(days=spec["days_ago"])
        by_date[entry_date] = _diary_entry_from_spec(user, entry_date, spec)
    for entry_date, spec in prior_month_migraine_specs(reference_date):
        by_date[entry_date] = _diary_entry_from_spec(user, entry_date, spec)
    _fill_demo_month_coverage(by_date, user, reference_date=reference_date)
    entries = list(by_date.values())
    DiaryEntry.objects.bulk_create(entries)
    return entries


@transaction.atomic
def create_demo_user(*, reference_date):
    user = User(email=demo_email(), is_demo=True)
    user.set_unusable_password()
    user.save()
    entries = seed_sample_entries(user, reference_date=reference_date)
    entries.sort(key=lambda entry: entry.date, reverse=True)
    return user, entries
