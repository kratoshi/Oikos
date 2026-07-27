import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getNotifications,
  markNotificationRead,
  type NotificationInbox,
} from "../api/notifications";

export const notificationKeys = {
  all: ["notifications"] as const,
  inbox: () => [...notificationKeys.all, "inbox"] as const,
};

export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.inbox(),
    queryFn: getNotifications,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (notificationId) => {
      await queryClient.cancelQueries({
        queryKey: notificationKeys.inbox(),
      });
      const previous = queryClient.getQueryData<NotificationInbox>(
        notificationKeys.inbox(),
      );
      queryClient.setQueryData<NotificationInbox>(
        notificationKeys.inbox(),
        (current) => {
          if (!current) return current;
          const target = current.notifications.find(
            (notification) => notification.id === notificationId,
          );
          if (!target || target.is_read) return current;
          return {
            unread_count: Math.max(0, current.unread_count - 1),
            notifications: current.notifications.map((notification) =>
              notification.id === notificationId
                ? {
                    ...notification,
                    is_read: true,
                    read_at: new Date().toISOString(),
                  }
                : notification,
            ),
          };
        },
      );
      return { previous };
    },
    onError: (_error, _notificationId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          notificationKeys.inbox(),
          context.previous,
        );
      }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<NotificationInbox>(
        notificationKeys.inbox(),
        (current) => {
          if (!current) return current;
          const notifications = current.notifications.map((notification) =>
            notification.id === updated.id ? updated : notification,
          );
          return {
            unread_count: notifications.filter(
              (notification) => !notification.is_read,
            ).length,
            notifications,
          };
        },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: notificationKeys.inbox(),
      });
    },
  });
}
