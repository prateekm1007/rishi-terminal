"use client";

/**
 * The live-region toast (token: pulse-v7-desk-chrome) — `role="status"`,
 * `aria-live="polite"`, on screen for 2.5 s. It stays in the DOM at all
 * times so a screen reader announces each new message as it arrives.
 */

export interface DeskToastProps {
  message: string | null;
  visible: boolean;
}

export function DeskToast({ message, visible }: DeskToastProps) {
  return (
    <div id="toast" role="status" aria-live="polite" className={`pvd-toast${visible ? " show" : ""}`}>
      {message}
    </div>
  );
}
