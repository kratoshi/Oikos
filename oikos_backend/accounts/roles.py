from django.db import models


class UserRole(models.TextChoices):
    ADMIN = "admin", "Admin"
    COORDINATOR = "coordinator", "Coordinator"
    MEMBERSHIP_LEAD = "membership_lead", "Membership Lead"
    AREA_LEADER = "area_leader", "Area Leader"
    CELL_LEADER = "cell_leader", "Cell Leader"

