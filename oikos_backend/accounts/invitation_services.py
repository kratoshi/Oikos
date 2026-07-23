import hashlib
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMultiAlternatives
from django.db import IntegrityError, transaction
from django.template.loader import render_to_string
from django.utils import timezone

from .models import InvitationStatus, UserInvitation
from .roles import (
    COORDINATOR_INVITABLE_ROLES,
    MEMBERSHIP_LEAD_INVITABLE_ROLES,
    UserRole,
)


class InvitationConflictError(Exception):
    pass


class InvitationDeliveryError(Exception):
    pass


class InvitationStateError(Exception):
    def __init__(self, state):
        self.state = state
        super().__init__(f"Invitation is {state}.")


def normalize_invitation_email(email):
    return email.strip().casefold()


def hash_invitation_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_invitation_token():
    token = secrets.token_urlsafe(32)
    return token, hash_invitation_token(token)


def invitation_expiry():
    return timezone.now() + timedelta(days=settings.INVITATION_EXPIRY_DAYS)


def expire_stale_invitations():
    return UserInvitation.objects.filter(
        status=InvitationStatus.PENDING,
        expires_at__lte=timezone.now(),
    ).update(status=InvitationStatus.EXPIRED)


def invitation_queryset_for(user):
    queryset = UserInvitation.objects.select_related("invited_by")
    if user.role == UserRole.ADMIN:
        return queryset
    if user.role == UserRole.COORDINATOR:
        return queryset.filter(role__in=COORDINATOR_INVITABLE_ROLES)
    if user.role == UserRole.MEMBERSHIP_LEAD:
        return queryset.filter(role__in=MEMBERSHIP_LEAD_INVITABLE_ROLES)
    return queryset.none()


def create_invitation(*, email, role, invited_by):
    expire_stale_invitations()
    email = normalize_invitation_email(email)
    User = get_user_model()

    if User.objects.filter(email__iexact=email).exists():
        raise InvitationConflictError("A user with this email already exists.")
    if UserInvitation.objects.filter(
        email__iexact=email, status=InvitationStatus.PENDING
    ).exists():
        raise InvitationConflictError("A pending invitation already exists.")

    raw_token, token_hash = generate_invitation_token()
    try:
        with transaction.atomic():
            invitation = UserInvitation.objects.create(
                email=email,
                role=role,
                invited_by=invited_by,
                token_hash=token_hash,
                expires_at=invitation_expiry(),
            )
            send_invitation_email(invitation, raw_token)
    except IntegrityError as error:
        raise InvitationConflictError("A pending invitation already exists.") from error

    return invitation


def resend_invitation(invitation_id):
    expire_stale_invitations()
    raw_token, token_hash = generate_invitation_token()

    with transaction.atomic():
        invitation = UserInvitation.objects.select_for_update().get(pk=invitation_id)
        if invitation.status != InvitationStatus.PENDING:
            raise InvitationStateError(invitation.status)

        invitation.token_hash = token_hash
        invitation.expires_at = invitation_expiry()
        invitation.save(update_fields=("token_hash", "expires_at"))
        send_invitation_email(invitation, raw_token)

    return invitation


def revoke_invitation(invitation_id):
    expire_stale_invitations()

    with transaction.atomic():
        invitation = UserInvitation.objects.select_for_update().get(pk=invitation_id)
        if invitation.status != InvitationStatus.PENDING:
            raise InvitationStateError(invitation.status)
        invitation.status = InvitationStatus.REVOKED
        invitation.save(update_fields=("status",))

    return invitation


def get_invitation_state(token):
    if not token or len(token) > 512:
        return "invalid", None

    expire_stale_invitations()
    invitation = UserInvitation.objects.filter(
        token_hash=hash_invitation_token(token)
    ).first()
    if invitation is None:
        return "invalid", None
    return invitation.status, invitation


def accept_invitation(*, token, first_name, last_name, username, password):
    token_hash = hash_invitation_token(token)
    state = None
    user = None

    with transaction.atomic():
        invitation = (
            UserInvitation.objects.select_for_update()
            .filter(token_hash=token_hash)
            .first()
        )
        if invitation is None:
            state = "invalid"
        elif invitation.status != InvitationStatus.PENDING:
            state = invitation.status
        elif invitation.expires_at <= timezone.now():
            invitation.status = InvitationStatus.EXPIRED
            invitation.save(update_fields=("status",))
            state = InvitationStatus.EXPIRED
        else:
            User = get_user_model()
            if User.objects.filter(email__iexact=invitation.email).exists():
                raise InvitationConflictError("A user with this email already exists.")
            if User.objects.filter(username=username).exists():
                raise InvitationConflictError("This username is already in use.")

            user = User.objects.create_user(
                username=username,
                email=invitation.email,
                password=password,
                role=invitation.role,
                first_name=first_name,
                last_name=last_name,
            )
            invitation.status = InvitationStatus.ACCEPTED
            invitation.accepted_at = timezone.now()
            invitation.save(update_fields=("status", "accepted_at"))

    if state is not None:
        raise InvitationStateError(state)
    return user


def send_invitation_email(invitation, raw_token):
    query = urlencode({"token": raw_token})
    accept_url = f"{settings.FRONTEND_URL}/accept-invite?{query}"
    context = {"invitation": invitation, "accept_url": accept_url}
    text_body = render_to_string("accounts/email/invitation.txt", context)
    html_body = render_to_string("accounts/email/invitation.html", context)

    message = EmailMultiAlternatives(
        subject="You have been invited to Oikos",
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[invitation.email],
    )
    message.attach_alternative(html_body, "text/html")

    try:
        sent_count = message.send(fail_silently=False)
    except Exception as error:
        raise InvitationDeliveryError(
            "The invitation email could not be sent."
        ) from error
    if sent_count != 1:
        raise InvitationDeliveryError("The invitation email could not be sent.")
