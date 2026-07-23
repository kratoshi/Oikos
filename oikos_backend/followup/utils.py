from datetime import timedelta

from django.utils import timezone

from .models import FollowUpStage


OVERDUE_AFTER = timedelta(days=7)
OVERDUE_STAGES = (FollowUpStage.NEW, FollowUpStage.CONTACTED)


def overdue_cutoff(now=None):
    return (now or timezone.now()) - OVERDUE_AFTER


def is_follow_up_overdue(follow_up, now=None):
    return (
        follow_up.stage in OVERDUE_STAGES
        and follow_up.stage_changed_at <= overdue_cutoff(now)
    )
