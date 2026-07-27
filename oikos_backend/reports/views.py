from rest_framework.response import Response
from rest_framework.views import APIView

from .permissions import CanViewReportSummary
from .serializers import ReportSummaryQuerySerializer, ReportSummarySerializer
from .services import build_report_summary


class ReportSummaryView(APIView):
    permission_classes = [CanViewReportSummary]

    def get(self, request):
        query_serializer = ReportSummaryQuerySerializer(
            data=request.query_params
        )
        query_serializer.is_valid(raise_exception=True)
        summary = build_report_summary(user=request.user)
        return Response(ReportSummarySerializer(summary).data)
