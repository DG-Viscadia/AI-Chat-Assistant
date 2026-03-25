/**
 * ============================================================
 * TOAST COMPONENT
 * ============================================================
 * @file   Toast.jsx
 * @path   src/components/Toast.jsx
 * @desc   Renders toast notifications dispatched by notificationService.
 *         Mount ONCE at the top level (e.g. in App.jsx or LoggedInParent.jsx).
 *
 * RULES / LOGIC DEFINED IN THIS FILE:
 * ──────────────────────────────────────
 *  1. ICON_MAP            – Maps toast type → Lucide icon component (success, error, warning, info)
 *  2. Subscription Rule   – useEffect subscribes on mount, unsubscribes on unmount
 *  3. Auto-Dismiss Rule   – setTimeout after toast.duration ms triggers exit animation
 *  4. Exit Animation Rule – 300ms slide-out animation via exiting flag before removal from state
 *  5. Manual Dismiss Rule – X button calls dismissToast immediately
 *
 * EXPORTS: default Toast
 *
 * CONSUMED BY: LoggedInParent.jsx or App.jsx (mounted once at root)
 * ============================================================
 */

import React, { useState, useEffect, useCallback } from "react";
import { subscribe } from "../services/notificationService";
import { LuX, LuCheckCircle, LuAlertTriangle, LuInfo, LuXCircle } from "react-icons/lu";
import "./Toast.css";

/**
 * Maps each toast type to its Lucide React icon component.
 * The icon is rendered to the left of the toast message.
 *   success → green checkmark circle
 *   error   → red X circle
 *   warning → orange triangle with exclamation
 *   info    → blue info circle
 */
const ICON_MAP = {
  success: LuCheckCircle,
  error: LuXCircle,
  warning: LuAlertTriangle,
  info: LuInfo,
};

/**
 * Toast Component
 * ─────────────────────────────────────────────────
 * Renders a stack of toast notifications in the top-right corner of the viewport.
 * Mount ONCE at the app root level (e.g. LoggedInParent.jsx or App.jsx).
 *
 * How it works:
 *   1. On mount, subscribes to the notificationService pub/sub channel.
 *   2. When notify.error()/success()/etc. is called anywhere in the app,
 *      the service emits a toast object to all subscribers.
 *   3. This component adds the toast to its local state and renders it with
 *      a slide-in CSS animation.
 *   4. After `toast.duration` ms, the toast starts an exit animation (300ms)
 *      and is then removed from state.
 *   5. The user can also manually dismiss by clicking the X button.
 *
 * State shape: [{ id, type, message, duration, exiting }]
 *   - exiting: boolean flag that triggers the slide-out CSS animation
 */
export default function Toast() {
  // Array of active toast objects currently being displayed
  const [toasts, setToasts] = useState([]);

  // Subscribe to the notificationService on mount.
  // When a new toast is emitted, add it to state and schedule auto-dismiss.
  useEffect(() => {
    const unsub = subscribe((toast) => {
      // Add toast with exiting=false (will animate in via CSS)
      setToasts(prev => [...prev, { ...toast, exiting: false }]);

      // Schedule auto-dismiss after toast.duration milliseconds
      if (toast.duration > 0) {
        setTimeout(() => dismissToast(toast.id), toast.duration);
      }
    });

    // Cleanup: unsubscribe when this component unmounts
    return unsub;
  }, []);

  // Dismiss a toast: first trigger the exit animation, then remove from state after 300ms.
  const dismissToast = useCallback((id) => {
    // Set exiting=true → CSS class switches from "toast-enter" to "toast-exit" (slide out)
    setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
    // After the 300ms animation completes, fully remove from the array
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 300);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" role="alert" aria-live="polite">
      {toasts.map(toast => {
        const Icon = ICON_MAP[toast.type] || LuInfo;
        return (
          <div
            key={toast.id}
            className={`toast-item toast-${toast.type} ${toast.exiting ? "toast-exit" : "toast-enter"}`}
          >
            <div className="toast-icon">
              <Icon size={18} />
            </div>
            <div className="toast-message">{toast.message}</div>
            <button
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <LuX size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
