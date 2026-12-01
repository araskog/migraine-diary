from datetime import date, datetime, timezone
from unittest.mock import patch

from django.db import IntegrityError, transaction
from django.test import Client, TestCase

from accounts.models import User
from accounts.test_helpers import generated_password

from .models import DiaryEntry


def entry_output(day, status, **details):
    return {
        "date": day,
        "status": status,
        "medication_taken": None,
        "medication_name": "",
        "sleep": "",
        "sleep_duration": "",
        "pain_severity": None,
        "symptoms": [],
        "personal_note": "",
        "on_period": None,
        **details,
    }


class DiaryEntryTests(TestCase):
    path = "/api/diary/entries/"

    def setUp(self):
        self.password = generated_password()
        self.user = User.objects.create_user("diary@example.test", self.password)
        self.other = User.objects.create_user(
            "other@example.test", generated_password()
        )
        self.client = Client(enforce_csrf_checks=True)
        self.sign_in()
        self.clock = patch(
            "diary.serializers.timezone.now",
            return_value=datetime(2026, 1, 2, 0, 30, tzinfo=timezone.utc),
        )
        self.clock.start()
        self.addCleanup(self.clock.stop)

    def sign_in(self):
        token = self.client.get("/api/session/").json()["csrfToken"]
        response = self.client.post(
            "/api/sign-in/",
            {"email": self.user.email, "password": self.password},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(response.status_code, 200)
        self.token = response.json()["csrfToken"]

    def save(self, **overrides):
        data = {
            "date": "2026-01-01",
            "status": "migraine",
            "timezone": "Europe/Stockholm",
        }
        data.update(overrides)
        return self.client.post(
            self.path,
            data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.token,
        )

    def test_save_correct_and_reopen_persistent_diary(self):
        self.assertEqual(self.client.get(self.path).json(), [])
        response = self.save()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), entry_output("2026-01-01", "migraine"))
        self.assertEqual(self.save(status="migraine_free").status_code, 200)
        entry = DiaryEntry.objects.get(user=self.user)
        self.assertEqual(entry.date, date(2026, 1, 1))
        self.assertEqual(entry.status, "migraine_free")
        self.assertEqual(self.save(date="2025-12-31").status_code, 201)
        response = self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(response.status_code, 200)
        self.client = Client(enforce_csrf_checks=True)
        self.sign_in()
        response = self.client.get(self.path)
        self.assertEqual(
            response.json(),
            [
                entry_output("2026-01-01", "migraine_free"),
                entry_output("2025-12-31", "migraine"),
            ],
        )
        self.assertIn("no-store", response["Cache-Control"])
        self.assertIn("private", response["Cache-Control"])

    def test_users_cannot_list_or_overwrite_another_users_entries(self):
        other_entry = DiaryEntry.objects.create(
            user=self.other, date="2026-01-01", status="migraine_free"
        )
        self.assertEqual(self.client.get(self.path).json(), [])
        response = self.save(user=self.other.pk, user_id=self.other.pk)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(DiaryEntry.objects.get(user=self.user).status, "migraine")
        other_entry.refresh_from_db()
        self.assertEqual(other_entry.status, "migraine_free")
        self.assertEqual(
            self.client.get(self.path).json(),
            [entry_output("2026-01-01", "migraine")],
        )

    def test_invalid_input_does_not_create_or_overwrite(self):
        self.save()
        invalid = [
            {"date": "2026-02-30"},
            {"date": "not-a-date"},
            {"date": "2026-01-03", "today": "2099-01-01"},
            {"date": None},
            {"status": "unknown"},
            {"status": None},
            {"timezone": "Invalid/Zone"},
            {"timezone": "../UTC"},
            {"timezone": ""},
            {"timezone": None},
        ]
        for overrides in invalid:
            with self.subTest(overrides=overrides):
                response = self.save(**overrides)
                self.assertEqual(response.status_code, 400)
                self.assertIn("no-store", response["Cache-Control"])
                self.assertEqual(DiaryEntry.objects.count(), 1)
                self.assertEqual(DiaryEntry.objects.get().status, "migraine")
        for missing in ["date", "status", "timezone"]:
            data = {"date": "2026-01-01", "status": "migraine_free", "timezone": "UTC"}
            del data[missing]
            response = self.client.post(
                self.path,
                data,
                content_type="application/json",
                HTTP_X_CSRFTOKEN=self.token,
            )
            self.assertEqual(response.status_code, 400)
        self.assertEqual(DiaryEntry.objects.get().status, "migraine")

    def test_today_uses_supplied_timezone_and_stored_dates_do_not_shift(self):
        self.assertEqual(
            self.save(date="2026-01-02", timezone="America/Los_Angeles").status_code,
            400,
        )
        with patch(
            "diary.serializers.timezone.now",
            return_value=datetime(2026, 1, 1, 23, 30, tzinfo=timezone.utc),
        ):
            self.assertEqual(
                self.save(date="2026-01-02", timezone="Pacific/Kiritimati").status_code,
                201,
            )
        self.assertEqual(self.save(timezone="America/Los_Angeles").status_code, 201)
        self.assertEqual(
            self.client.get(self.path).json(),
            [
                entry_output("2026-01-02", "migraine"),
                entry_output("2026-01-01", "migraine"),
            ],
        )

    def test_anonymous_and_signed_out_sessions_cannot_access_entries(self):
        anonymous = Client(enforce_csrf_checks=True)
        for method in [anonymous.get, anonymous.post, anonymous.delete]:
            response = method(self.path)
            self.assertEqual(response.status_code, 403)
            self.assertIn("no-store", response["Cache-Control"])
        old_session = Client(enforce_csrf_checks=True)
        old_session.cookies = self.client.cookies.copy()
        self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(old_session.get(self.path).status_code, 403)
        self.assertEqual(self.save().status_code, 403)
        self.assertFalse(DiaryEntry.objects.exists())

    def test_authenticated_writes_require_csrf_and_reject_cross_origin(self):
        data = {"date": "2026-01-01", "status": "migraine", "timezone": "UTC"}
        for headers in [
            {},
            {"HTTP_X_CSRFTOKEN": "x" * 64},
            {
                "HTTP_X_CSRFTOKEN": self.token,
                "HTTP_ORIGIN": "https://untrusted.example",
            },
        ]:
            with self.subTest(headers=headers):
                response = self.client.post(
                    self.path, data, content_type="application/json", **headers
                )
                self.assertEqual(response.status_code, 403)
        self.assertFalse(DiaryEntry.objects.exists())
        self.assertEqual(self.save().status_code, 201)
        self.assertEqual(
            self.client.delete(self.path, HTTP_X_CSRFTOKEN=self.token).status_code, 400
        )

    def clear(self, **overrides):
        data = {"date": "2026-01-01", "timezone": "UTC"}
        data.update(overrides)
        return self.client.delete(
            self.path,
            data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.token,
        )

    def test_clear_both_statuses_persists_and_is_safe_to_retry(self):
        for status in ["migraine", "migraine_free"]:
            with self.subTest(status=status):
                self.save(status=status)
                response = self.clear()
                self.assertEqual(response.status_code, 204)
                self.assertEqual(response.content, b"")
                self.assertIn("no-store", response["Cache-Control"])
                self.assertFalse(DiaryEntry.objects.filter(user=self.user).exists())
                self.assertEqual(self.clear().status_code, 204)
                self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
                self.client = Client(enforce_csrf_checks=True)
                self.sign_in()
                self.assertEqual(self.client.get(self.path).json(), [])

    def test_clear_only_removes_own_entry_for_requested_date(self):
        self.save()
        self.save(date="2025-12-31")
        other = DiaryEntry.objects.create(
            user=self.other, date="2026-01-01", status="migraine_free"
        )
        self.assertEqual(self.clear(user=self.other.pk).status_code, 204)
        self.assertTrue(DiaryEntry.objects.filter(pk=other.pk).exists())
        self.assertEqual(
            self.client.get(self.path).json(),
            [entry_output("2025-12-31", "migraine")],
        )

    def test_invalid_or_unprotected_clear_preserves_entry(self):
        self.save()
        for overrides in [
            {"date": "2026-02-30"},
            {"date": "2026-01-03"},
            {"date": None},
            {"timezone": "Invalid/Zone"},
            {"timezone": None},
            {"date": "2026-01-02", "timezone": "America/Los_Angeles"},
        ]:
            with self.subTest(overrides=overrides):
                self.assertEqual(self.clear(**overrides).status_code, 400)
        for headers in [
            {},
            {"HTTP_X_CSRFTOKEN": "x" * 64},
            {
                "HTTP_X_CSRFTOKEN": self.token,
                "HTTP_ORIGIN": "https://untrusted.example",
            },
        ]:
            response = self.client.delete(
                self.path,
                {"date": "2026-01-01", "timezone": "UTC"},
                content_type="application/json",
                **headers,
            )
            self.assertEqual(response.status_code, 403)
        self.assertEqual(DiaryEntry.objects.get(user=self.user).status, "migraine")
        self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(self.clear().status_code, 403)

    def test_database_enforces_one_status_per_user_date_and_valid_status(self):
        DiaryEntry.objects.create(user=self.user, date="2026-01-01", status="migraine")
        for values in [
            entry_output("2026-01-01", "migraine_free"),
            {"date": "2025-12-31", "status": "unknown"},
        ]:
            with self.subTest(values=values):
                with self.assertRaises(IntegrityError), transaction.atomic():
                    DiaryEntry.objects.create(user=self.user, **values)
        self.assertEqual(DiaryEntry.objects.count(), 1)
        DiaryEntry.objects.create(user=self.other, date="2026-01-01", status="migraine")
        self.assertEqual(DiaryEntry.objects.count(), 2)

    def test_optional_details_persist_and_status_only_updates_preserve_answers(self):
        self.assertEqual(self.save().json(), entry_output("2026-01-01", "migraine"))
        details = {
            "medication_taken": True,
            "medication_name": "Synthetic medication",
            "sleep": "poor",
            "sleep_duration": "less",
            "pain_severity": 7,
        }
        response = self.save(**details)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(), entry_output("2026-01-01", "migraine", **details)
        )
        self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.client = Client(enforce_csrf_checks=True)
        self.sign_in()
        self.assertEqual(self.client.get(self.path).json(), [response.json()])
        response = self.save(status="migraine_free")
        self.assertEqual(
            response.json(),
            entry_output(
                "2026-01-01", "migraine_free", **{**details, "pain_severity": None}
            ),
        )
        self.assertEqual(self.save().json()["sleep"], "poor")
        self.assertEqual(self.save().json()["sleep_duration"], "less")
        self.assertIsNone(self.save().json()["pain_severity"])

    def test_answers_can_be_cleared_without_treating_no_or_zero_as_unanswered(self):
        response = self.save(medication_taken=False, sleep="good", pain_severity=0)
        self.assertIs(response.json()["medication_taken"], False)
        self.assertEqual(response.json()["pain_severity"], 0)
        self.save(
            medication_taken=True,
            medication_name="Synthetic medication",
            pain_severity=10,
        )
        response = self.save(medication_taken=False)
        self.assertIs(response.json()["medication_taken"], False)
        self.assertEqual(response.json()["medication_name"], "")
        self.assertEqual(DiaryEntry.objects.get(user=self.user).medication_name, "")
        response = self.save(medication_taken=None, sleep="", pain_severity=None)
        self.assertEqual(response.json(), entry_output("2026-01-01", "migraine"))
        self.assertEqual(DiaryEntry.objects.count(), 1)

    def test_invalid_details_do_not_overwrite_saved_answers(self):
        self.save(sleep="okay", pain_severity=4)
        for values in [
            {"pain_severity": -1},
            {"pain_severity": 11},
            {"pain_severity": 2.5},
            {"sleep": "unknown"},
            {"sleep": None},
            {"sleep_duration": "invalid"},
            {"sleep_duration": None},
            {"medication_taken": "sometimes"},
            {"on_period": "yes"},
            {"medication_name": "x" * 201, "medication_taken": True},
            {"medication_name": "Synthetic medication"},
            {"status": "migraine_free", "pain_severity": 4},
        ]:
            with self.subTest(values=values):
                self.assertEqual(self.save(**values).status_code, 400)
                entry = DiaryEntry.objects.get(user=self.user)
                self.assertEqual(entry.sleep, "okay")
                self.assertEqual(entry.pain_severity, 4)

    def test_details_are_private_and_require_csrf(self):
        self.save(
            medication_taken=True,
            medication_name="Synthetic medication",
            sleep="poor",
            pain_severity=8,
        )
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.path).json(), [])
        self.assertEqual(self.save(sleep="good").status_code, 201)
        self.assertEqual(DiaryEntry.objects.get(user=self.user).sleep, "poor")
        response = self.client.post(
            self.path,
            {
                "date": "2026-01-01",
                "status": "migraine",
                "timezone": "UTC",
                "sleep": "poor",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(DiaryEntry.objects.get(user=self.other).sleep, "good")

    def test_sleep_duration_choices_and_clearing_on_either_status(self):
        for status in ["migraine", "migraine_free"]:
            for duration in ["less", "usual", "more", ""]:
                with self.subTest(status=status, duration=duration):
                    response = self.save(status=status, sleep_duration=duration)
                    self.assertIn(response.status_code, [200, 201])
                    self.assertEqual(response.json()["sleep_duration"], duration)
                    self.assertEqual(
                        DiaryEntry.objects.get(user=self.user).sleep_duration, duration
                    )

    def test_on_period_persists_on_migraine_and_migraine_free_days(self):
        for status in ["migraine", "migraine_free"]:
            with self.subTest(status=status):
                response = self.save(status=status, on_period=True)
                self.assertIn(response.status_code, [200, 201])
                self.assertIs(response.json()["on_period"], True)
                response = self.save(status=status, on_period=False)
                self.assertIs(response.json()["on_period"], False)
                response = self.save(status=status, on_period=None)
                self.assertIsNone(response.json()["on_period"])
                self.assertIsNone(
                    DiaryEntry.objects.get(user=self.user).on_period
                )

    def test_phase_a_symptoms_persist_on_migraine_days(self):
        self.save()
        response = self.save(symptoms=["nausea", "throbbing"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["symptoms"], ["nausea", "throbbing"])
        self.client.post("/api/sign-out/", HTTP_X_CSRFTOKEN=self.token)
        self.client = Client(enforce_csrf_checks=True)
        self.sign_in()
        self.assertEqual(
            self.client.get(self.path).json()[0]["symptoms"],
            ["nausea", "throbbing"],
        )

    def test_phase_a_invalid_symptoms_rejected_without_overwrite(self):
        self.save(symptoms=["nausea"])
        for payload in [
            {"symptoms": ["not_a_symptom"]},
            {"symptoms": ["nausea", "unknown"]},
        ]:
            with self.subTest(payload=payload):
                self.assertEqual(self.save(**payload).status_code, 400)
                self.assertEqual(
                    DiaryEntry.objects.get(user=self.user).symptoms, ["nausea"]
                )

    def test_phase_a_symptoms_cleared_when_migraine_free(self):
        self.save(symptoms=["fatigue"], pain_severity=6)
        response = self.save(status="migraine_free")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["symptoms"], [])
        self.assertIsNone(response.json()["pain_severity"])
        response = self.save(status="migraine")
        self.assertEqual(response.json()["symptoms"], [])

    def test_phase_a_personal_note_on_any_recorded_day(self):
        response = self.save(personal_note="Afternoon headache", status="migraine")
        self.assertEqual(response.json()["personal_note"], "Afternoon headache")
        response = self.save(
            status="migraine_free",
            personal_note="Afternoon headache",
        )
        self.assertEqual(response.json()["personal_note"], "Afternoon headache")
        response = self.save(status="migraine_free", personal_note="")
        self.assertEqual(response.json()["personal_note"], "")

    def test_phase_a_symptoms_rejected_on_migraine_free(self):
        self.save(status="migraine_free")
        self.assertEqual(
            self.save(status="migraine_free", symptoms=["nausea"]).status_code, 400
        )
