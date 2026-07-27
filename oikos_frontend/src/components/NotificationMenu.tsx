import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { Notification } from "../api/notifications";
import {
  useMarkNotificationRead,
  useNotifications,
} from "../hooks/useNotifications";

const relativeFormatter = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

function notificationTime(value: string) {
  const date = new Date(value);
  const differenceSeconds = Math.round(
    (date.getTime() - Date.now()) / 1_000,
  );
  if (Math.abs(differenceSeconds) < 60) {
    return relativeFormatter.format(differenceSeconds, "second");
  }
  const differenceMinutes = Math.round(differenceSeconds / 60);
  if (Math.abs(differenceMinutes) < 60) {
    return relativeFormatter.format(differenceMinutes, "minute");
  }
  const differenceHours = Math.round(differenceMinutes / 60);
  if (Math.abs(differenceHours) < 24) {
    return relativeFormatter.format(differenceHours, "hour");
  }
  return dateTimeFormatter.format(date);
}

export function NotificationMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const inboxQuery = useNotifications();
  const markRead = useMarkNotificationRead();
  const unreadCount = inboxQuery.data?.unread_count ?? 0;

  useEffect(() => setIsOpen(false), [location.pathname]);

  useEffect(() => {
    if (!isOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    function closeOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("mousedown", closeOutside);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("mousedown", closeOutside);
    };
  }, [isOpen]);

  function openNotification(notification: Notification) {
    const destination = `/members/${notification.cell_member.id}`;
    if (notification.is_read) {
      setIsOpen(false);
      navigate(destination);
      return;
    }
    markRead.mutate(notification.id, {
      onSettled: () => {
        setIsOpen(false);
        navigate(destination);
      },
    });
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={isOpen}
        aria-controls="notification-inbox"
        onClick={() => setIsOpen((current) => !current)}
        className="relative grid size-10 place-items-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="size-5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17H9m9-2V11a6 6 0 0 0-12 0v4l-2 2h16l-2-2Zm-4 5a2 2 0 0 1-4 0"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1.5 py-0.5 text-[0.65rem] font-black leading-none text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          id="notification-inbox"
          aria-label="Notifications"
          className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
            <div>
              <h2 className="font-serif text-xl font-bold">Notifications</h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {unreadCount} unread
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close notifications"
              className="grid size-9 place-items-center rounded-full text-xl text-stone-500 hover:bg-stone-100"
            >
              ×
            </button>
          </div>

          {inboxQuery.isPending && (
            <div role="status" className="space-y-3 p-5">
              <div className="h-20 animate-pulse rounded-2xl bg-stone-200" />
              <div className="h-20 animate-pulse rounded-2xl bg-stone-200" />
              <span className="sr-only">Loading notifications…</span>
            </div>
          )}

          {inboxQuery.isError && (
            <div className="p-6 text-center">
              <p role="alert" className="text-sm text-red-800">
                Notifications could not be loaded.
              </p>
              <button
                type="button"
                onClick={() => void inboxQuery.refetch()}
                className="mt-3 text-sm font-bold text-red-800 underline"
              >
                Try again
              </button>
            </div>
          )}

          {inboxQuery.isSuccess &&
            inboxQuery.data.notifications.length === 0 && (
              <div className="p-8 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-100 text-lg text-emerald-800">
                  ✓
                </span>
                <p className="mt-4 font-bold">You’re all caught up</p>
                <p className="mt-1 text-sm text-stone-500">
                  New member-care alerts will appear here.
                </p>
              </div>
            )}

          {inboxQuery.isSuccess &&
            inboxQuery.data.notifications.length > 0 && (
              <ul className="max-h-[min(32rem,70vh)] divide-y divide-stone-200 overflow-y-auto">
                {inboxQuery.data.notifications.map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(notification)}
                      disabled={
                        markRead.isPending &&
                        markRead.variables === notification.id
                      }
                      className={`w-full px-5 py-4 text-left transition hover:bg-stone-50 disabled:opacity-70 ${
                        notification.is_read ? "bg-white" : "bg-emerald-50/70"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-1 size-2.5 shrink-0 rounded-full ${
                            notification.notification_type ===
                            "status_critical"
                              ? "bg-red-600"
                              : "bg-amber-500"
                          }`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-3">
                            <span className="font-bold text-stone-900">
                              {notification.cell_member.name}
                            </span>
                            {!notification.is_read && (
                              <span className="shrink-0 rounded-full bg-emerald-700 px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-white">
                                New
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block text-sm leading-5 text-stone-700">
                            {notification.message}
                          </span>
                          <span className="mt-2 block text-xs text-stone-500">
                            {notification.cell_group.name} ·{" "}
                            {notificationTime(notification.created_at)}
                          </span>
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
    </div>
  );
}
