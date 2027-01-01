from django.db import IntegrityError, transaction
from django.test import Client, TestCase
from django.utils import timezone

from .models import PreventiveMedication, User
from .test_helpers import generated_password

DEFAULT_TRACKING_PREFERENCES = {
    "menstruationTracking": False,
    "preventiveMedications": [],
}


def user_session(email, is_demo=False, tracking=None):
    return {
        "email": email,
        "isDemo": is_demo,
        "trackingPreferences": tracking or DEFAULT_TRACKING_PREFERENCES,
    }


class AccountTests(TestCase):
    def setUp(self):
        self.password = generated_password()
        self.client = Client(enforce_csrf_checks=True)
        self.token = self.client.get("/api/session/").json()["csrfToken"]

    def post(self, path, data=None, token=None):
        return self.client.post(
            path,
            data or {},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token or self.token,
        )

    def patch(self, path, data, token=None):
        return self.client.patch(
            path,
            data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token or self.token,
        )

    def register(self, email="synthetic@example.test"):
        response = self.post(
            "/api/register/",
            {
                "email": email,
                "password": self.password,
                "health_consent": True,
                "privacy_policy_version": "2026-12-30",
            },
        )
        if response.status_code == 201:
            self.token = response.json()["csrfToken"]
        return response

    def test_new_visitor_session_needs_no_database(self):
        with self.assertNumQueries(0):
            response = Client().get("/api/session/")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["user"])

    def test_registration_hashes_password_and_creates_persistent_session(self):
        response = self.register("Synthetic@Example.test")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.json()["user"],
            user_session("synthetic@example.test"),
        )
        user = User.objects.get()
        self.assertNotEqual(user.password, self.password)
        self.assertTrue(user.check_password(self.password))
        reopened = Client(enforce_csrf_checks=True)
        reopened.cookies = self.client.cookies.copy()
        self.assertEqual(reopened.get("/api/diary/").status_code, 200)
        self.assertEqual(
            reopened.get("/api/session/").json()["user"], response.json()["user"]
        )
        self.assertTrue(self.client.cookies["sessionid"]["httponly"])
        self.assertIn("no-store", response["Cache-Control"])

    def test_invalid_registration_does_not_create_accounts(self):
        cases = [
            ({}, "email"),
            ({"email": "invalid", "password": self.password}, "email"),
            ({"email": "a@example.test", "password": "short"}, "password"),
            ({"email": "a@example.test", "password": "123456789012"}, "password"),
            ({"email": "a@example.test", "password": "password"}, "password"),
            (
                {"email": "similar@example.test", "password": "similar@example.test"},
                "password",
            ),
        ]
        for data, field in cases:
            with self.subTest(data=data):
                response = self.post("/api/register/", data)
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.json())
        self.assertEqual(User.objects.count(), 0)

    def test_duplicate_email_is_case_insensitive_in_api_and_database(self):
        self.assertEqual(self.register().status_code, 201)
        self.assertEqual(self.register("SYNTHETIC@example.test").status_code, 400)
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create(
                email="SYNTHETIC@example.test", password=generated_password()
            )
        self.assertEqual(User.objects.count(), 1)

    def test_login_logout_and_old_session_rejection(self):
        User.objects.create_user("synthetic@example.test", self.password)
        for email, password in [
            ("missing@example.test", self.password),
            ("synthetic@example.test", "wrong"),
        ]:
            response = self.post(
                "/api/sign-in/", {"email": email, "password": password}
            )
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.json(), {"detail": "Email or password is incorrect."}
            )
        self.assertEqual(self.client.get("/api/diary/").status_code, 403)
        response = self.post(
            "/api/sign-in/",
            {"email": "SYNTHETIC@example.test", "password": self.password},
        )
        self.assertEqual(response.status_code, 200)
        self.token = response.json()["csrfToken"]
        old_session = Client(enforce_csrf_checks=True)
        old_session.cookies = self.client.cookies.copy()
        self.assertEqual(self.client.get("/api/diary/").status_code, 200)
        response = self.post("/api/sign-out/")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["user"])
        self.assertEqual(self.client.get("/api/diary/").status_code, 403)
        self.assertEqual(old_session.get("/api/diary/").status_code, 403)

    def test_anonymous_registration_and_login_require_csrf(self):
        for path in ["/api/register/", "/api/sign-in/"]:
            response = self.client.post(
                path,
                {"email": "synthetic@example.test", "password": self.password},
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 403)
            response = self.post(path, token="x" * 64)
            self.assertEqual(response.status_code, 403)
        response = self.client.post(
            "/api/register/",
            {"email": "synthetic@example.test", "password": self.password},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.token,
            HTTP_ORIGIN="https://untrusted.example",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(User.objects.count(), 0)

    def test_authenticated_logout_requires_csrf_and_rejects_cross_origin(self):
        self.register()
        self.assertEqual(self.client.post("/api/sign-out/").status_code, 403)
        response = self.client.post(
            "/api/sign-out/",
            HTTP_X_CSRFTOKEN=self.token,
            HTTP_ORIGIN="https://untrusted.example",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.get("/api/diary/").status_code, 200)

    def test_anonymous_session_does_not_query_database(self):
        # workers/keep-warm polls this endpoint.
        with self.assertNumQueries(0):
            response = Client().get("/api/session/")
        self.assertEqual(response.status_code, 200)

    def test_public_health_and_read_only_endpoints(self):
        self.assertEqual(self.client.get("/api/health/").status_code, 200)
        self.assertIsNone(self.client.get("/api/session/").json()["user"])
        self.assertEqual(self.client.get("/api/register/").status_code, 405)
        self.register()
        self.assertEqual(self.post("/api/diary/").status_code, 405)
        self.assertEqual(self.client.get("/api/sign-out/").status_code, 405)

    def test_browser_origin_matches_preserved_development_host(self):
        for port in [5173, 5174]:
            with self.subTest(port=port):
                response = self.client.post(
                    "/api/sign-in/",
                    {"email": "missing@example.test", "password": self.password},
                    content_type="application/json",
                    HTTP_X_CSRFTOKEN=self.token,
                    HTTP_HOST=f"127.0.0.1:{port}",
                    HTTP_ORIGIN=f"http://127.0.0.1:{port}",
                )
                # The credentials reach authentication rather than failing CSRF.
                self.assertEqual(response.status_code, 400)
                self.assertEqual(
                    response.json(), {"detail": "Email or password is incorrect."}
                )


class PrivacyTests(AccountTests):
    def test_registration_requires_explicit_current_consent(self):
        for extra in [
            {},
            {"health_consent": False},
            {"health_consent": True, "privacy_policy_version": "old"},
        ]:
            response = self.post(
                "/api/register/",
                {"email": "consent@example.test", "password": self.password, **extra},
            )
            self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.exists())
        self.assertEqual(self.register().status_code, 201)
        user = User.objects.get()
        self.assertIsNotNone(user.health_consent_at)
        self.assertEqual(user.privacy_policy_version, "2026-12-30")

    def test_deletion_requires_password_csrf_and_preserves_other_owner(self):
        from diary.models import DiaryEntry

        self.register()
        user = User.objects.get()
        other = User.objects.create_user("other@example.test", generated_password())
        DiaryEntry.objects.create(user=user, date="2020-01-01", status="migraine")
        DiaryEntry.objects.create(user=other, date="2020-01-01", status="migraine")
        self.assertEqual(
            self.client.post(
                "/api/account/delete/", {"password": self.password}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.post("/api/account/delete/", {"password": "incorrect"}).status_code,
            400,
        )
        self.assertTrue(User.objects.filter(pk=user.pk).exists())
        response = self.post(
            "/api/account/delete/", {"password": self.password, "user": other.pk}
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["user"])
        self.assertFalse(User.objects.filter(pk=user.pk).exists())
        self.assertEqual(
            list(DiaryEntry.objects.values_list("user_id", flat=True)), [other.pk]
        )
        self.assertEqual(self.client.get("/api/diary/").status_code, 403)
        self.assertEqual(
            self.post("/api/account/delete/", {"password": self.password}).status_code,
            403,
        )


class TrackingPreferencesTests(AccountTests):
    def test_session_includes_default_tracking_preferences(self):
        self.register()
        self.assertEqual(
            self.client.get("/api/session/").json()["user"]["trackingPreferences"],
            DEFAULT_TRACKING_PREFERENCES,
        )

    def test_authenticated_session_includes_diary_entries(self):
        self.register()
        session = self.client.get("/api/session/").json()
        self.assertIn("diaryEntries", session)
        self.assertEqual(session["diaryEntries"], [])

    def test_tracking_preferences_update_persists(self):
        self.register()
        started = timezone.localdate().isoformat()
        response = self.patch(
            "/api/account/tracking-preferences/",
            {
                "menstruationTracking": True,
                "preventiveMedications": [
                    {"name": "Topiramate", "startedOn": started},
                    {"name": "Propranolol", "startedOn": None},
                ],
            },
        )
        self.assertEqual(response.status_code, 200)
        prefs = response.json()["user"]["trackingPreferences"]
        self.assertEqual(
            prefs,
            {
                "menstruationTracking": True,
                "preventiveMedications": [
                    {"name": "Topiramate", "startedOn": started},
                    {"name": "Propranolol", "startedOn": None},
                ],
            },
        )
        user = User.objects.get()
        self.assertTrue(user.menstruation_tracking_enabled)
        medications = list(
            user.preventive_medications.values_list("name", "started_on")
        )
        self.assertEqual(len(medications), 2)
        self.assertEqual(medications[0][0], "Topiramate")
        self.assertEqual(medications[0][1].isoformat(), started)
        self.assertEqual(medications[1][0], "Propranolol")
        self.assertIsNone(medications[1][1])

    def test_tracking_preferences_validation_and_isolation(self):
        self.register()
        self.assertEqual(
            self.client.patch("/api/account/tracking-preferences/").status_code, 403
        )
        self.assertEqual(
            self.patch(
                "/api/account/tracking-preferences/",
                {
                    "menstruationTracking": False,
                    "preventiveMedications": [
                        {"name": "Topiramate", "startedOn": "2099-01-01"},
                    ],
                },
            ).status_code,
            400,
        )
        self.assertEqual(
            self.patch(
                "/api/account/tracking-preferences/",
                {
                    "menstruationTracking": False,
                    "preventiveMedications": [
                        {"name": "", "startedOn": timezone.localdate().isoformat()},
                    ],
                },
            ).status_code,
            400,
        )
        other = Client(enforce_csrf_checks=True)
        other_token = other.get("/api/session/").json()["csrfToken"]
        other_password = generated_password()
        User.objects.create_user("other@example.test", other_password)
        other.post(
            "/api/sign-in/",
            {"email": "other@example.test", "password": other_password},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=other_token,
        )
        other_token = other.get("/api/session/").json()["csrfToken"]
        self.patch(
            "/api/account/tracking-preferences/",
            {
                "menstruationTracking": True,
                "preventiveMedications": [{"name": "Member med", "startedOn": None}],
            },
        )
        self.assertFalse(
            User.objects.get(email="other@example.test").menstruation_tracking_enabled
        )
        self.assertEqual(
            other.patch(
                "/api/account/tracking-preferences/",
                {
                    "menstruationTracking": True,
                    "preventiveMedications": [],
                },
                content_type="application/json",
                HTTP_X_CSRFTOKEN=other_token,
            ).json()["user"]["trackingPreferences"]["menstruationTracking"],
            True,
        )
        clearing = self.patch(
            "/api/account/tracking-preferences/",
            {
                "menstruationTracking": False,
                "preventiveMedications": [],
            },
        )
        self.assertEqual(clearing.status_code, 200)
        self.assertFalse(
            PreventiveMedication.objects.filter(
                user__email="synthetic@example.test"
            ).exists()
        )
