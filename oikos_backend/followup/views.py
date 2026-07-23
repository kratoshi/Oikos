from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import CanManageFirstTimerPipeline

from .models import FollowUpRecord
from .permissions import CanWriteFollowUpNote
from .serializers import (
    CreateFollowUpNoteSerializer,
    FollowUpDetailSerializer,
    FollowUpNoteSerializer,
    FollowUpStageUpdateSerializer,
)
from .services import add_follow_up_note, transition_follow_up


def follow_up_queryset():
    return FollowUpRecord.objects.select_related(
        "first_timer",
    ).prefetch_related("notes__authored_by")


class FollowUpUpdateView(APIView):
    permission_classes = [CanManageFirstTimerPipeline]

    def patch(self, request, follow_up_id):
        follow_up = get_object_or_404(follow_up_queryset(), pk=follow_up_id)
        serializer = FollowUpStageUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        transition_follow_up(
            follow_up_id=follow_up.pk,
            stage=serializer.validated_data["stage"],
        )
        updated_follow_up = get_object_or_404(
            follow_up_queryset(),
            pk=follow_up.pk,
        )
        return Response(FollowUpDetailSerializer(updated_follow_up).data)


class FollowUpNoteCreateView(APIView):
    permission_classes = [CanWriteFollowUpNote]

    def post(self, request, follow_up_id):
        follow_up = get_object_or_404(follow_up_queryset(), pk=follow_up_id)
        self.check_object_permissions(request, follow_up)

        serializer = CreateFollowUpNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        note = add_follow_up_note(
            follow_up=follow_up,
            body=serializer.validated_data["body"],
            authored_by=request.user,
        )
        return Response(
            FollowUpNoteSerializer(note).data,
            status=status.HTTP_201_CREATED,
        )
