import calendar
import secrets
import uuid
from datetime import date, timedelta

from django.contrib.auth.hashers import make_password
from django.db import transaction

from diary.models import DiaryEntry

from .models import User

DEMO_EMAIL_DOMAIN = "demo.session.example.test"

# Offsets are days before the reference "today" supplied when seeding.
# Migraines cluster every 7 days so weekday insights are stable; optional fields
# support three ranked narrate facts (weekday, sleep duration, medication).
SAMPLE_ENTRY_SPECS = [
    {"days_ago": 29, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 28,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 6,
        "medication_taken": False,
    },
    {"days_ago": 26, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 21,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 5,
        "medication_taken": False,
        "symptoms": ["nausea", "light_sensitivity"],
    },
    {"days_ago": 18, "status": DiaryEntry.Status.MIGRAINE_FREE},
    {
        "days_ago": 14,
        "status": DiaryEntry.Status.MIGRAINE,
        "pain_severity": 7,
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
        "pain_severity": 5,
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
            "pain_severity": 6,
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
            "pain_severity": 3,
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
    entries = list(by_date.values())
    DiaryEntry.objects.bulk_create(entries)
    return entries


@transaction.atomic
def create_demo_user(*, reference_date):
    password = secrets.token_urlsafe(32)
    user = User.objects.create(
        email=demo_email(),
        password=make_password(password),
        is_demo=True,
    )
    entries = seed_sample_entries(user, reference_date=reference_date)
    entries.sort(key=lambda entry: entry.date, reverse=True)
    return user, entries
