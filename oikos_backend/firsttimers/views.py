from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from followup.utils import OVERDUE_STAGES, overdue_cutoff
from cellgroups.models import CellMembership

from .access import first_timers_visible_to
from .models import FirstTimer
from .pagination import FirstTimerPagination
from .permissions import CanSubmitFirstTimer
from .serializers import (
    FirstTimerDetailSerializer,
    FirstTimerFilterSerializer,
    FirstTimerListSerializer,
    PublicFirstTimerCreateSerializer,
)
from .services import create_first_timer


def first_timer_queryset():
    current_memberships = CellMembership.objects.filter(
        ended_at__isnull=True
    ).select_related("cell_group__leader", "cell_group__area_leader")
    return FirstTimer.objects.select_related(
        "created_by",
        "follow_up",
        "cell_member",
    ).prefetch_related(
        "follow_up__notes__authored_by",
        Prefetch(
            "cell_member__memberships",
            queryset=current_memberships,
            to_attr="current_memberships_cache",
        ),
    )


class FirstTimerListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [CanSubmitFirstTimer()]
        return [IsAuthenticated()]

    def post(self, request):
        serializer = PublicFirstTimerCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        creator = request.user if request.user.is_authenticated else None
        first_timer = create_first_timer(
            **serializer.validated_data,
            created_by=creator,
        )
        return Response(
            {
                "message": "First-timer details submitted successfully.",
                "reference": str(first_timer.reference),
            },
            status=status.HTTP_201_CREATED,
        )

    def get(self, request):
        filter_data = {
            field: request.query_params[field]
            for field in FirstTimerFilterSerializer().fields
            if field in request.query_params
        }
        filters = FirstTimerFilterSerializer(data=filter_data)
        filters.is_valid(raise_exception=True)

        queryset = first_timers_visible_to(first_timer_queryset(), request.user)
        data = filters.validated_data
        if stage := data.get("stage"):
            queryset = queryset.filter(follow_up__stage=stage)
        if cell_group_id := data.get("cell_group_id"):
            queryset = queryset.filter(
                cell_member__memberships__cell_group_id=cell_group_id,
                cell_member__memberships__ended_at__isnull=True,
            )
        if date_from := data.get("service_date_from"):
            queryset = queryset.filter(service_date__gte=date_from)
        if date_to := data.get("service_date_to"):
            queryset = queryset.filter(service_date__lte=date_to)
        if "overdue" in data:
            overdue_query = Q(
                follow_up__stage__in=OVERDUE_STAGES,
                follow_up__stage_changed_at__lte=overdue_cutoff(),
            )
            queryset = (
                queryset.filter(overdue_query)
                if data["overdue"]
                else queryset.exclude(overdue_query)
            )

        queryset = queryset.order_by("-created_at", "-id")
        paginator = FirstTimerPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = FirstTimerListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class FirstTimerDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, reference):
        queryset = first_timers_visible_to(first_timer_queryset(), request.user)
        first_timer = get_object_or_404(queryset, reference=reference)
        return Response(FirstTimerDetailSerializer(first_timer).data)
