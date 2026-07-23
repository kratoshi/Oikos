from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .invitation_serializers import (
    AcceptUserInvitationSerializer,
    CreateUserInvitationSerializer,
    UserInvitationSerializer,
)
from .invitation_services import (
    InvitationConflictError,
    InvitationDeliveryError,
    InvitationStateError,
    accept_invitation,
    create_invitation,
    expire_stale_invitations,
    get_invitation_state,
    invitation_queryset_for,
    resend_invitation,
    revoke_invitation,
)
from .models import InvitationStatus
from .permissions import CanManageInvitations


class InvitationListCreateView(APIView):
    permission_classes = [CanManageInvitations]

    def get(self, request):
        expire_stale_invitations()
        invitations = invitation_queryset_for(request.user)
        serializer = UserInvitationSerializer(invitations, many=True)
        return Response(serializer.data)

    def post(self, request):
        serializer = CreateUserInvitationSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)

        try:
            invitation = create_invitation(
                **serializer.validated_data,
                invited_by=request.user,
            )
        except InvitationConflictError as error:
            return Response(
                {"email": [str(error)]}, status=status.HTTP_400_BAD_REQUEST
            )
        except InvitationDeliveryError:
            return Response(
                {
                    "detail": (
                        "The invitation email could not be sent. "
                        "No invitation was created."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            UserInvitationSerializer(invitation).data,
            status=status.HTTP_201_CREATED,
        )


class InvitationActionView(APIView):
    permission_classes = [CanManageInvitations]
    action = None

    def post(self, request, invitation_id):
        expire_stale_invitations()
        invitation = get_object_or_404(
            invitation_queryset_for(request.user), pk=invitation_id
        )

        try:
            invitation = self.action(invitation.pk)
        except InvitationStateError as error:
            return Response(
                {"detail": str(error), "status": error.state},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except InvitationDeliveryError:
            return Response(
                {
                    "detail": (
                        "The invitation email could not be sent. "
                        "The existing invitation was not changed."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(UserInvitationSerializer(invitation).data)


class InvitationResendView(InvitationActionView):
    action = staticmethod(resend_invitation)


class InvitationRevokeView(InvitationActionView):
    action = staticmethod(revoke_invitation)


class InvitationValidateView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        invitation_state, invitation = get_invitation_state(
            request.query_params.get("token")
        )
        if invitation_state != InvitationStatus.PENDING:
            return Response({"valid": False, "status": invitation_state})

        return Response(
            {
                "valid": True,
                "status": InvitationStatus.PENDING,
                "email": invitation.email,
                "role": invitation.role,
                "expires_at": invitation.expires_at,
            }
        )


class InvitationAcceptView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        invitation_state, invitation = get_invitation_state(request.data.get("token"))
        if invitation_state != InvitationStatus.PENDING:
            return Response(
                {
                    "detail": f"Invitation is {invitation_state}.",
                    "status": invitation_state,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = AcceptUserInvitationSerializer(
            data=request.data,
            context={"invitation": invitation},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            accept_invitation(
                token=data["token"],
                first_name=data["first_name"],
                last_name=data["last_name"],
                username=data["username"],
                password=data["password"],
            )
        except InvitationStateError as error:
            return Response(
                {"detail": str(error), "status": error.state},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except InvitationConflictError as error:
            return Response(
                {"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {"detail": "Invitation accepted. You can now log in."},
            status=status.HTTP_201_CREATED,
        )
