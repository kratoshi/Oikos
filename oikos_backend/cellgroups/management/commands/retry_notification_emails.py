from django.core.management.base import BaseCommand, CommandError

from cellgroups.models import NotificationEmail, NotificationEmailStatus
from cellgroups.services import send_notification_email


class Command(BaseCommand):
    help = "Retry pending or failed Oikos status-notification emails."

    def add_arguments(self, parser):
        parser.add_argument(
            "--limit",
            type=int,
            default=100,
            help="Maximum number of pending or failed emails to retry.",
        )

    def handle(self, *args, **options):
        limit = options["limit"]
        if limit < 1:
            raise CommandError("--limit must be at least 1.")

        email_ids = list(
            NotificationEmail.objects.filter(
                status__in=(
                    NotificationEmailStatus.PENDING,
                    NotificationEmailStatus.FAILED,
                )
            )
            .order_by("created_at", "id")
            .values_list("id", flat=True)[:limit]
        )
        sent_count = 0
        failed_count = 0
        for email_id in email_ids:
            email = send_notification_email(email_id)
            if email.status == NotificationEmailStatus.SENT:
                sent_count += 1
            else:
                failed_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Processed {len(email_ids)} notification email(s): "
                f"{sent_count} sent, {failed_count} failed."
            )
        )
