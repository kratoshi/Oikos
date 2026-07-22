from django.db import models


class UserRole(models.TextChoices):
    ADMIN = "admin", "Admin"
    COORDINATOR = "coordinator", "Coordinator"
    MEMBERSHIP_LEAD = "membership_lead", "Membership Lead"
    AREA_LEADER = "area_leader", "Area Leader"
    CELL_LEADER = "cell_leader", "Cell Leader"


INVITABLE_USER_ROLES = (
    UserRole.COORDINATOR,
    UserRole.MEMBERSHIP_LEAD,
    UserRole.AREA_LEADER,
    UserRole.CELL_LEADER,
)
INVITABLE_USER_ROLE_CHOICES = tuple(
    (role.value, role.label) for role in INVITABLE_USER_ROLES
)

COORDINATOR_INVITABLE_ROLES = (
    UserRole.AREA_LEADER,
    UserRole.CELL_LEADER,
)
