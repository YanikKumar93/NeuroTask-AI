import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  ExternalLink,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { formatDateTimeIso } from '../../utils/date';
import { PriorityBadge } from '../common/Badges';

export const NotificationBellPopover: React.FC = () => {
  const {
    notificationLogs,
    unreadNotificationCount,
    notificationEnv,
    settings,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotificationLogs,
    openTaskDetail,
    setActivePage,
  } = useApp();

  const [open, setOpen] = useState(false);

  const recent = notificationLogs.slice(0, 15);
  const enabled = settings.notifications.enabled;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open notifications"
        title={
          !enabled
            ? 'Notifications disabled'
            : `Notifications (${notificationEnv.permission})`
        }
        className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
      >
        {enabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4 text-slate-400" />}
        {unreadNotificationCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-label="Notification center"
            className="absolute right-0 mt-2 w-80 sm:w-96 z-40 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Notifications
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Desktop: {notificationEnv.permission} •{' '}
                  {settings.notifications.quietHours.enabled ? 'Quiet hours configured' : 'Active'}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {unreadNotificationCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    title="Mark all read"
                    className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <CheckCheck className="w-4 h-4" />
                  </button>
                )}
                {notificationLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void clearNotificationLogs()}
                    title="Clear log"
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setActivePage('settings');
                  }}
                  title="Notification settings"
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {recent.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No notifications triggered yet.
                </div>
              ) : (
                recent.map((log) => (
                  <div
                    key={log.id}
                    className={`px-4 py-3 text-xs space-y-1 ${
                      log.read ? 'opacity-75' : 'bg-indigo-50/40 dark:bg-indigo-950/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {log.title}
                      </span>
                      {log.priority && <PriorityBadge priority={log.priority} />}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {log.body}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                      <span>
                        {formatDateTimeIso(log.timestamp)} • {log.status}
                      </span>
                      <div className="flex items-center gap-2">
                        {log.taskId && (
                          <button
                            type="button"
                            onClick={() => {
                              void markNotificationRead(log.id);
                              openTaskDetail(log.taskId!);
                              setOpen(false);
                            }}
                            className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            <span>Open</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const InAppToastStack: React.FC = () => {
  const { inAppToasts, dismissToast, openTaskDetail, markNotificationRead } = useApp();

  if (inAppToasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 w-80 sm:w-96 pointer-events-none"
      aria-live="polite"
    >
      {inAppToasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 shadow-xl p-4 space-y-1.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {toast.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{toast.body}</p>
          {toast.taskId && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  void markNotificationRead(toast.id);
                  openTaskDetail(toast.taskId!);
                  dismissToast(toast.id);
                }}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Open Task Details →
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
