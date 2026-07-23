from django.core.exceptions import ValidationError
from django.db import transaction

from .models import FollowUpNote, FollowUpRecord, FollowUpStage


@transaction.atomic
def transition_follow_up(*, follow_up_id, stage):
    if stage not in FollowUpStage.values:
        raise ValidationError({"stage": f"{stage!r} is not a valid follow-up stage."})

    follow_up = FollowUpRecord.objects.select_for_update().get(pk=follow_up_id)
    if follow_up.stage == stage:
        return follow_up

    follow_up.stage = stage
    follow_up.save(update_fields={"stage", "stage_changed_at", "updated_at"})
    return follow_up


def add_follow_up_note(*, follow_up, body, authored_by):
    note = FollowUpNote(
        follow_up=follow_up,
        body=body,
        authored_by=authored_by,
    )
    note.full_clean()
    note.save()
    return note
