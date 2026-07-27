import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  Notification,
  NotificationInbox,
} from "../api/notifications";
import {
  useMarkNotificationRead,
  useNotifications,
} from "../hooks/useNotifications";
import { NotificationMenu } from "./NotificationMenu";

vi.mock("../hooks/useNotifications", () => ({
  useNotifications: vi.fn(),
  useMarkNotificationRead: vi.fn(),
}));

const mockedUseNotifications = vi.mocked(useNotifications);
const mockedUseMarkRead = vi.mocked(useMarkNotificationRead);
const markMutate = vi.fn();
const refetch = vi.fn();

const group = {
  id: 7,
  name: "Grace Cell",
  leader: {
    id: 6,
    username: "leader",
    first_name: "",
    last_name: "",
  },
  area_leader: null,
  meeting_day: "saturday" as const,
  meeting_time: "17:00:00",
  location: "1 Oikos Way",
  capacity: null,
};

const unread = {
  id: 41,
  notification_type: "status_critical",
  message: "Ada Member is now Critical.",
  cell_member: {
    id: 11,
    name: "Ada Member",
    status: "critical",
    source: "existing_member",
  },
  cell_group: group,
  is_read: false,
  read_at: null,
  email_delivery_status: "sent",
  created_at: "2026-07-27T10:00:00Z",
} satisfies Notification;

const read = {
  ...unread,
  id: 42,
  notification_type: "status_at_risk",
  message: "Bea Member is now At-Risk.",
  cell_member: {
    ...unread.cell_member,
    id: 12,
    name: "Bea Member",
    status: "at_risk",
  },
  is_read: true,
  read_at: "2026-07-27T09:00:00Z",
  created_at: "2026-07-27T09:00:00Z",
} satisfies Notification;

function inboxResult(
  data: NotificationInbox | undefined,
  overrides: Record<string, unknown> = {},
) {
  return {
    data,
    isPending: false,
    isError: false,
    isSuccess: Boolean(data),
    error: null,
    refetch,
    ...overrides,
  };
}

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route
          path="/dashboard"
          element={
            <div>
              <NotificationMenu />
              <h1>Dashboard</h1>
            </div>
          }
        />
        <Route path="/members/:memberId" element={<h1>Member destination</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("NotificationMenu", () => {
  beforeEach(() => {
    markMutate.mockReset();
    refetch.mockReset();
    mockedUseNotifications.mockReturnValue(
      inboxResult({
        unread_count: 1,
        notifications: [unread, read],
      }) as unknown as ReturnType<typeof useNotifications>,
    );
    mockedUseMarkRead.mockReturnValue({
      mutate: markMutate,
      isPending: false,
      variables: undefined,
    } as unknown as ReturnType<typeof useMarkNotificationRead>);
  });

  it("shows the accurate unread badge and newest-first user inbox", async () => {
    const user = userEvent.setup();
    renderMenu();

    const trigger = screen.getByRole("button", {
      name: "Notifications, 1 unread",
    });
    expect(trigger).toHaveTextContent("1");
    await user.click(trigger);

    const inbox = screen.getByRole("region", { name: "Notifications" });
    expect(within(inbox).getByText("1 unread")).toBeInTheDocument();
    expect(within(inbox).getByText("Ada Member")).toBeInTheDocument();
    expect(within(inbox).getByText("Bea Member")).toBeInTheDocument();
    const items = within(inbox).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Ada Member");
    expect(items[0]).toHaveTextContent("New");
    expect(items[1]).toHaveTextContent("Bea Member");
  });

  it("caps a large unread badge at 99+", () => {
    mockedUseNotifications.mockReturnValue(
      inboxResult({
        unread_count: 120,
        notifications: [unread],
      }) as unknown as ReturnType<typeof useNotifications>,
    );
    renderMenu();

    expect(
      screen.getByRole("button", {
        name: "Notifications, 120 unread",
      }),
    ).toHaveTextContent("99+");
  });

  it("marks an unread notification and navigates to its member even after settlement", async () => {
    const user = userEvent.setup();
    markMutate.mockImplementation((_id, options) => {
      options?.onSettled?.(
        undefined,
        new Error("Network"),
        41,
        undefined,
      );
    });
    renderMenu();
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    await user.click(
      screen.getByRole("button", {
        name: /Ada Member.*Ada Member is now Critical/s,
      }),
    );

    expect(markMutate).toHaveBeenCalledWith(
      41,
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
    expect(
      screen.getByRole("heading", { name: "Member destination" }),
    ).toBeInTheDocument();
  });

  it("navigates directly for an already-read notification", async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    await user.click(
      screen.getByRole("button", {
        name: /Bea Member.*Bea Member is now At-Risk/s,
      }),
    );

    expect(markMutate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Member destination" }),
    ).toBeInTheDocument();
  });

  it("shows empty, loading, and retryable error states", async () => {
    const user = userEvent.setup();
    mockedUseNotifications.mockReturnValue(
      inboxResult({
        unread_count: 0,
        notifications: [],
      }) as unknown as ReturnType<typeof useNotifications>,
    );
    const empty = renderMenu();
    await user.click(
      screen.getByRole("button", { name: "Notifications, 0 unread" }),
    );
    expect(screen.getByText("You’re all caught up")).toBeInTheDocument();
    empty.unmount();

    mockedUseNotifications.mockReturnValue(
      inboxResult(undefined, {
        isPending: true,
        isSuccess: false,
      }) as unknown as ReturnType<typeof useNotifications>,
    );
    const loading = renderMenu();
    await user.click(
      screen.getByRole("button", { name: "Notifications, 0 unread" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading notifications",
    );
    loading.unmount();

    mockedUseNotifications.mockReturnValue(
      inboxResult(undefined, {
        isError: true,
        isSuccess: false,
        error: new Error("Network"),
      }) as unknown as ReturnType<typeof useNotifications>,
    );
    renderMenu();
    await user.click(
      screen.getByRole("button", { name: "Notifications, 0 unread" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "could not be loaded",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("closes on Escape and outside interaction", async () => {
    const user = userEvent.setup();
    renderMenu();
    const trigger = screen.getByRole("button", {
      name: "Notifications, 1 unread",
    });
    await user.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Notifications" }),
    ).not.toBeInTheDocument();

    await user.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("region", { name: "Notifications" }),
    ).not.toBeInTheDocument();
  });

  it("closes when the application route changes", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <NotificationMenu />
        <Routes>
          <Route
            path="/dashboard"
            element={<Link to="/other">Open another page</Link>}
          />
          <Route path="/other" element={<h1>Other page</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    expect(
      screen.getByRole("region", { name: "Notifications" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Open another page" }));

    expect(
      screen.getByRole("heading", { name: "Other page" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Notifications" }),
    ).not.toBeInTheDocument();
  });
});
