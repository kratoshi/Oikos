import type {
  CellGroup,
  CellMemberSource,
  CellMemberStatus,
} from "./cellGroups";
import { apiClient } from "./client";

export type NotificationType = "status_at_risk" | "status_critical";
export type EmailDeliveryStatus = "pending" | "sent" | "failed";

export interface NotificationMember {
  id: number;
  name: string;
  status: CellMemberStatus;
  source: CellMemberSource;
}

export interface Notification {
  id: number;
  notification_type: NotificationType;
  message: string;
  cell_member: NotificationMember;
  cell_group: CellGroup;
  is_read: boolean;
  read_at: string | null;
  email_delivery_status: EmailDeliveryStatus;
  created_at: string;
}

export interface NotificationInbox {
  unread_count: number;
  notifications: Notification[];
}

export async function getNotifications() {
  const response = await apiClient.get<NotificationInbox>("/notifications/");
  return response.data;
}

export async function markNotificationRead(notificationId: number) {
  const response = await apiClient.patch<Notification>(
    `/notifications/${notificationId}/`,
    { is_read: true },
  );
  return response.data;
}
