import json
import os
import subprocess
import sys
from pathlib import Path

from django.test import SimpleTestCase


BACKEND_ROOT = Path(__file__).resolve().parents[2]
SETTINGS_PROBE = """
import json
from config.settings import base

print(json.dumps({
    "backend": base.EMAIL_BACKEND,
    "host": base.EMAIL_HOST,
    "port": base.EMAIL_PORT,
    "user": base.EMAIL_HOST_USER,
    "password_configured": bool(base.EMAIL_HOST_PASSWORD),
    "tls": base.EMAIL_USE_TLS,
    "from_email": base.DEFAULT_FROM_EMAIL,
}))
"""


def email_settings(*, password="", backend=""):
    environment = os.environ.copy()
    environment.update(
        {
            "DEBUG": "false",
            "SECRET_KEY": "email-settings-test-secret",
            "DATABASE_URL": "sqlite:///:memory:",
            "ALLOWED_HOSTS": "localhost",
            "CORS_ALLOWED_ORIGINS": "http://localhost:3000",
            "CSRF_TRUSTED_ORIGINS": "http://localhost:3000",
            "INVITATION_EXPIRY_DAYS": "7",
            "EMAIL_BACKEND": backend,
            "EMAIL_HOST": "smtp.gmail.com",
            "EMAIL_PORT": "587",
            "EMAIL_HOST_USER": "oikos.church@gmail.com",
            "EMAIL_HOST_PASSWORD": password,
            "EMAIL_USE_TLS": "true",
            "DEFAULT_FROM_EMAIL": (
                "Oikos Church <oikos.church@gmail.com>"
            ),
        }
    )
    completed = subprocess.run(
        [sys.executable, "-c", SETTINGS_PROBE],
        cwd=BACKEND_ROOT,
        env=environment,
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(completed.stdout)


class GoogleSMTPSettingsTests(SimpleTestCase):
    def test_app_password_enables_google_smtp(self):
        configured = email_settings(password="google-app-password")

        self.assertEqual(
            configured,
            {
                "backend": "django.core.mail.backends.smtp.EmailBackend",
                "host": "smtp.gmail.com",
                "port": 587,
                "user": "oikos.church@gmail.com",
                "password_configured": True,
                "tls": True,
                "from_email": (
                    "Oikos Church <oikos.church@gmail.com>"
                ),
            },
        )

    def test_missing_app_password_uses_console_email(self):
        configured = email_settings()

        self.assertEqual(
            configured["backend"],
            "django.core.mail.backends.console.EmailBackend",
        )
        self.assertFalse(configured["password_configured"])
        self.assertEqual(configured["host"], "smtp.gmail.com")

    def test_explicit_test_backend_takes_precedence(self):
        configured = email_settings(
            backend="django.core.mail.backends.locmem.EmailBackend",
        )

        self.assertEqual(
            configured["backend"],
            "django.core.mail.backends.locmem.EmailBackend",
        )
