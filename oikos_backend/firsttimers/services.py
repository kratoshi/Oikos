from django.db import transaction

from followup.models import FollowUpRecord

from .models import FirstTimer, IntakeSource


def _normalize_text(value):
    return value.strip() if isinstance(value, str) else value


@transaction.atomic
def create_first_timer(
    *,
    name,
    phone,
    service_date,
    email="",
    address="",
    how_heard="",
    invited_by="",
    created_by=None,
):
    authenticated_creator = (
        created_by if getattr(created_by, "is_authenticated", False) else None
    )
    first_timer = FirstTimer(
        name=_normalize_text(name),
        phone=_normalize_text(phone),
        email=_normalize_text(email),
        address=_normalize_text(address),
        service_date=service_date,
        how_heard=_normalize_text(how_heard),
        invited_by=_normalize_text(invited_by),
        created_by=authenticated_creator,
        intake_source=(
            IntakeSource.AUTHENTICATED_STAFF
            if authenticated_creator
            else IntakeSource.PUBLIC_USHER
        ),
    )
    first_timer.full_clean()
    first_timer.save()
    FollowUpRecord.objects.create(first_timer=first_timer)
    return first_timer
