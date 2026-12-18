import calendar
from datetime import date, datetime
from datetime import timezone as dt_timezone
from unittest.mock import patch

from django.test import Client, TestCase

from diary.models import DiaryEntry

from .demo import (
    MAX_UNRECORDED_DAYS_PER_MONTH,
    _demo_coverage_start,
    seed_sample_entries,
)
from .models import User
from .test_helpers import generated_password


class DemoModeTests(TestCase):
    def setUp(self):
        self.password = generated_password()
        self.client = Client(enforce_csrf_checks=True)
        self.token = self.client.get("/api/session/").json()["csrfToken"]
        self.clock = patch(
            "accounts.views.timezone.now",
            return_value=datetime(2026, 3, 15, 12, 0, tzinfo=dt_timezone.utc),
        )
        self.clock.start()
        self.addCleanup(self.clock.stop)

    def post(self, path, data=None, token=None):
        return self.client.post(
            path,
            data or {},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token or self.token,
        )

    def start_demo(self, **extra):
        return self.post(
            "/api/demo/start/",
            {"timezone": "Europe/Stockholm", **extra},
        )

    def test_start_demo_creates_isolated_session_with_sample_entries(self):
        response = self.start_demo()
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertTrue(body["user"]["isDemo"])
        self.assertTrue(body["user"]["email"].endswith("@demo.session.example.test"))
        self.assertIn("diaryEntries", body)
        self.assertGreater(len(body["diaryEntries"]), 5)
        self.assertGreater(DiaryEntry.objects.count(), 5)
        user = User.objects.get(pk=self.client.session["_auth_user_id"])
        self.assertTrue(user.is_demo)
        self.assertFalse(user.has_usable_password())
        entries = list(
            DiaryEntry.objects.filter(user=user).values_list("date", "status")
        )
        self.assertIn((date(2026, 3, 14), DiaryEntry.Status.MIGRAINE), entries)

        migraines = DiaryEntry.objects.filter(
            user=user, status=DiaryEntry.Status.MIGRAINE
        )
        self.assertGreaterEqual(migraines.count(), 5)
        self.assertGreaterEqual(
            migraines.exclude(sleep_duration="").count(),
            3,
        )
        self.assertGreaterEqual(
            migraines.filter(medication_taken__isnull=False).count(),
            3,
        )

        other = Client(enforce_csrf_checks=True)
        other_token = other.get("/api/session/").json()["csrfToken"]
        other_response = other.post(
            "/api/demo/start/",
            {"timezone": "Europe/Stockholm"},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=other_token,
        )
        self.assertEqual(other_response.status_code, 201)
        self.assertEqual(User.objects.filter(is_demo=True).count(), 2)
        self.assertNotEqual(
            other_response.json()["user"]["email"], body["user"]["email"]
        )

    def test_demo_edits_persist_in_session(self):
        self.start_demo()
        self.token = self.client.get("/api/session/").json()["csrfToken"]
        response = self.client.post(
            "/api/diary/entries/",
            {
                "date": "2026-03-10",
                "status": "migraine_free",
                "timezone": "Europe/Stockholm",
            },
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.token,
        )
        self.assertIn(response.status_code, {200, 201})
        user = User.objects.get(is_demo=True)
        self.assertTrue(user.is_demo)
        self.assertEqual(
            DiaryEntry.objects.get(user=user, date=date(2026, 3, 10)).status,
            DiaryEntry.Status.MIGRAINE_FREE,
        )
        reopened = Client(enforce_csrf_checks=True)
        reopened.cookies = self.client.cookies.copy()
        saved = next(
            entry
            for entry in reopened.get("/api/diary/entries/").json()
            if entry["date"] == "2026-03-10"
        )
        self.assertEqual(saved["status"], "migraine_free")

    def test_demo_sign_in_rejected(self):
        self.start_demo()
        demo_email = User.objects.get(is_demo=True).email
        self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.token = self.client.get("/api/session/").json()["csrfToken"]
        response = self.post(
            "/api/sign-in/", {"email": demo_email, "password": "anything"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "Email or password is incorrect.")

    def test_signed_in_user_cannot_start_demo(self):
        User.objects.create_user("member@example.test", self.password)
        response = self.post(
            "/api/sign-in/", {"email": "member@example.test", "password": self.password}
        )
        self.assertEqual(response.status_code, 200)
        self.token = response.json()["csrfToken"]
        self.assertEqual(self.start_demo().status_code, 400)

    def test_demo_seeds_prior_month_migraine_days(self):
        self.start_demo()
        user = User.objects.get(is_demo=True)
        expected = [
            date(2026, 1, 11),
            date(2026, 1, 24),
            date(2026, 2, 6),
            date(2026, 2, 16),
        ]
        migraines = {
            entry.date: entry
            for entry in DiaryEntry.objects.filter(
                user=user, status=DiaryEntry.Status.MIGRAINE
            )
        }
        for day in expected:
            with self.subTest(day=day):
                self.assertIn(day, migraines)
                self.assertIsNotNone(migraines[day].pain_severity)

    def test_demo_leaves_at_most_five_unrecorded_days_per_month(self):
        reference = date(2026, 3, 15)
        user = User.objects.create(email="coverage@example.test")
        seed_sample_entries(user, reference_date=reference)
        start = _demo_coverage_start(reference)
        month = start.month
        year = start.year
        while (year, month) <= (reference.year, reference.month):
            last_dom = calendar.monthrange(year, month)[1]
            if (year, month) == (reference.year, reference.month):
                last_dom = min(last_dom, reference.day)
            days = [date(year, month, day) for day in range(1, last_dom + 1)]
            recorded = {
                entry.date
                for entry in DiaryEntry.objects.filter(user=user, date__in=days)
            }
            unrecorded = len(days) - len(recorded)
            with self.subTest(year=year, month=month):
                self.assertLessEqual(
                    unrecorded,
                    MAX_UNRECORDED_DAYS_PER_MONTH,
                )
            if month == 12:
                year += 1
                month = 1
            else:
                month += 1

    def test_demo_start_uses_client_timezone_for_sample_dates(self):
        response = self.post(
            "/api/demo/start/",
            {"timezone": "Pacific/Kiritimati"},
        )
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(is_demo=True)
        latest = max(
            DiaryEntry.objects.filter(user=user).values_list("date", flat=True)
        )
        self.assertEqual(latest, date(2026, 3, 15))
