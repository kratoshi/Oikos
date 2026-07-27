import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getNotifications,
  markNotificationRead,
  type Notification,
  type NotificationInbox,
} from "../api/notifications";
import {
  notificationKeys,
  useMarkNotificationRead,
  useNotifications,
} from "./useNotifications";

vi.mock("../api/notifications", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/notifications")>();
  return {
    ...original,
    getNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
  };
});

const mockedGetNotifications = vi.mocked(getNotifications);
const mockedMarkRead = vi.mocked(markNotificationRead);

const notification = {
  id: 41,
  notification_type: "status_at_risk",
  message: "Ada Member is now At-Risk.",
  cell_member: {
    id: 11,
    name: "Ada Member",
    status: "at_risk",
    source: "existing_member",
  },
  cell_group: {
    id: 7,
    name: "Grace Cell",
    leader: {
      id: 6,
      username: "leader",
      first_name: "",
      last_name: "",
    },
    area_leader: null,
    meeting_day: "saturday",
    meeting_time: "17:00:00",
    location: "1 Oikos Way",
    capacity: null,
  },
  is_read: false,
  read_at: null,
  email_delivery_status: "sent",
  created_at: "2026-07-27T10:00:00Z",
} satisfies Notification;

const inbox = {
  unread_count: 1,
  notifications: [notification],
} satisfies NotificationInbox;

function client() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

describe("notification hooks", () => {
  beforeEach(() => {
    mockedGetNotifications.mockReset();
    mockedMarkRead.mockReset();
  });

  it("loads the inbox and polls it every 60 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockedGetNotifications.mockResolvedValue(inbox);
    const queryClient = client();
    const { unmount } = renderHook(() => useNotifications(), {
      wrapper: wrapper(queryClient),
    });

    await waitFor(() => expect(mockedGetNotifications).toHaveBeenCalledTimes(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(mockedGetNotifications).toHaveBeenCalledTimes(2));
    unmount();
    queryClient.clear();
    vi.useRealTimers();
  });

  it("optimistically marks a notification read and keeps the server result", async () => {
    const queryClient = client();
    queryClient.setQueryData(notificationKeys.inbox(), inbox);
    let resolveRequest!: (value: Notification) => void;
    mockedMarkRead.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const { result } = renderHook(() => useMarkNotificationRead(), {
      wrapper: wrapper(queryClient),
    });

    act(() => result.current.mutate(41));
    await waitFor(() =>
      expect(
        queryClient.getQueryData<NotificationInbox>(
          notificationKeys.inbox(),
        )?.unread_count,
      ).toBe(0),
    );
    resolveRequest({
      ...notification,
      is_read: true,
      read_at: "2026-07-27T11:00:00Z",
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(
      queryClient.getQueryData<NotificationInbox>(
        notificationKeys.inbox(),
      )?.notifications[0].read_at,
    ).toBe("2026-07-27T11:00:00Z");
  });

  it("rolls the optimistic unread state back when the request fails", async () => {
    const queryClient = client();
    queryClient.setQueryData(notificationKeys.inbox(), inbox);
    mockedMarkRead.mockRejectedValue(new Error("Network"));
    const { result } = renderHook(() => useMarkNotificationRead(), {
      wrapper: wrapper(queryClient),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(41)).rejects.toThrow("Network");
    });

    expect(
      queryClient.getQueryData<NotificationInbox>(
        notificationKeys.inbox(),
      ),
    ).toEqual(inbox);
  });
});
