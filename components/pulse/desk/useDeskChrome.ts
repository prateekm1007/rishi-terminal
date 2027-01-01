"use client";

/**
 * components/pulse/desk/useDeskChrome.ts — the v7 desk shell's state and
 * handlers (token: pulse-v7-desk-chrome).
 *
 * One hook owns every desk surface on /pulse: the reading depth, the My
 * Brief pins and desk note, the command palette, the 60-Sec Brief modal, the
 * signal inspector, the toast, and the GLOBAL handlers the sibling tabs
 * compose through — a delegated click on the pulse root for
 * `[data-inspect]` / `[data-pin]` / `[data-unpin]` / `[data-toast]`, the
 * document keyboard shortcuts (⌘K / Ctrl+K / `/`, Esc closing the topmost
 * surface, 1–6 switching tabs, Enter/Space on a focused inspectable row),
 * and the pin-button refresher that re-applies the pressed state whenever
 * a sibling tab re-renders its rows.
 *
 * Every figure the desk shows is computed from the SAME snapshot the page
 * already fetched (the index, the brief, the palette items are derived
 * here, in render, from those payloads). Navigation is injected: the hook
 * never touches the router itself, so it renders under SSR and in tests.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import type { PulseTab } from "@/lib/pulse/pulseTabs";
import { PULSE_TABS } from "@/lib/pulse/pulseTabs";
import type { BlocksPayload } from "@/lib/pulse/dealsFace";
import { setDeskDepth, setDeskNote, setDeskPins, useDeskDepth, useDeskNote, useDeskPins } from "./deskStore";
import { copyText } from "./clipboard";
import { isTypingEvent } from "./useDialogFocus";
import { type Depth } from "@/lib/pulse/desk/depth";
import {
  buildSignalIndex,
  type DeskSignal,
  type SignalIndex,
  type SignalIndexInput,
} from "@/lib/pulse/desk/signalIndex";
import { buildBrief, type DeskBrief } from "@/lib/pulse/desk/brief";
import { buildBriefText, buildMarkdownMemo } from "@/lib/pulse/desk/memo";
import { buildPaletteItems, type PaletteItem } from "@/lib/pulse/desk/palette";

export interface DeskChromeInput {
  prices: SignalIndexInput["prices"];
  breadth: SignalIndexInput["breadth"];
  /** The breadth payload's own freshness, as the masthead badge computes it. */
  breadthStatus: string | null;
  blocks: BlocksPayload | null;
  /** The observed US 10Y yield, percent — null when unobserved. */
  us10yPct: number | null;
  /** Labels of the monthly indicators with no datable source. */
  withdrawnLabels: readonly string[];
  /** The Evidence tab's STALE example, verbatim — or null. */
  staleNote: string | null;
  tab: PulseTab;
  /** The raw `?sub=` value (the route hint decides whether it names a sub-view). */
  sub: string | null;
  /** Client navigation to a pulse href (`/pulse?tab=<id>[&sub=…]`). */
  navigate: (href: string) => void;
  /** The pulse root's ref — the delegated handlers and the pin refresher observe it. */
  rootRef: RefObject<HTMLDivElement | null>;
}

export interface DeskToastState {
  message: string | null;
  visible: boolean;
}

/** The toast's on-screen life (the mockup's 2.5 s). */
const TOAST_MS = 2500;

export function useDeskChrome(input: DeskChromeInput) {
  const { breadthStatus, blocks, us10yPct, withdrawnLabels, staleNote, tab, sub, navigate, rootRef } = input;

  // persisted reader state (SSR reads the defaults; see deskStore.ts)
  const depth = useDeskDepth();
  const pins = useDeskPins();
  const note = useDeskNote();

  // surface state — closed on the server, so the first byte carries no dialog
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspectKey, setInspectKey] = useState<string | null>(null);
  const [toast, setToast] = useState<DeskToastState>({ message: null, visible: false });
  const toastTimer = useRef<number | null>(null);

  // ── derived from the live snapshot (pure builders; no second vintage) ─────
  const prices = input.prices;
  const breadth = input.breadth;
  const index: SignalIndex = useMemo(
    () => buildSignalIndex({ prices, breadth, blocks, breadthStatus }),
    [prices, breadth, blocks, breadthStatus],
  );
  const brief: DeskBrief = useMemo(
    () => buildBrief({ index, blocks, breadthStatus, us10yPct, withdrawnLabels, staleNote }),
    [index, blocks, breadthStatus, us10yPct, withdrawnLabels, staleNote],
  );
  const paletteItems: PaletteItem[] = useMemo(() => buildPaletteItems(index), [index]);

  // ── toast ─────────────────────────────────────────────────────────────────
  const showToast = useCallback((message: string) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast({ message, visible: true });
    toastTimer.current = window.setTimeout(() => {
      setToast((current) => (current.visible ? { ...current, visible: false } : current));
    }, TOAST_MS);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // ── pins ──────────────────────────────────────────────────────────────────
  /** A pin is stored under its canonical display key (aliases collapse onto one signal). */
  const canonicalPin = useCallback((key: string): string => index.byKey(key)?.id ?? key.trim(), [index]);

  const togglePin = useCallback(
    (rawKey: string) => {
      const key = canonicalPin(rawKey);
      if (!key) return;
      const pinned = pins.includes(key);
      setDeskPins(pinned ? pins.filter((p) => p !== key) : [...pins, key]);
      showToast(pinned ? `Unpinned ${key}` : `Pinned ${key} to My Brief`);
    },
    [canonicalPin, pins, showToast],
  );
  const unpin = useCallback(
    (rawKey: string) => {
      const key = canonicalPin(rawKey);
      if (!key || !pins.includes(key)) return;
      setDeskPins(pins.filter((p) => p !== key));
      showToast(`Unpinned ${key}`);
    },
    [canonicalPin, pins, showToast],
  );
  const clearPins = useCallback(() => {
    if (pins.length === 0) return;
    setDeskPins([]);
    showToast("Cleared all pinned signals");
  }, [pins, showToast]);

  // ── depth ─────────────────────────────────────────────────────────────────
  const setDepth = useCallback(
    (next: Depth) => {
      setDeskDepth(next);
      showToast(next === "skim" ? "Skim mode active — details hidden" : "Deep view restored");
    },
    [showToast],
  );
  const toggleDepth = useCallback(() => setDepth(depth === "deep" ? "skim" : "deep"), [depth, setDepth]);

  // ── the inspector ─────────────────────────────────────────────────────────
  /** Open on a display key; a key the snapshot does not carry opens nothing. */
  const openInspect = useCallback(
    (rawKey: string) => {
      const signal = index.byKey(rawKey);
      if (!signal) return;
      setPaletteOpen(false);
      setBriefOpen(false);
      setInspectKey(signal.id);
    },
    [index],
  );
  const closeInspect = useCallback(() => setInspectKey(null), []);
  /** The inspector resolves its key on every render, so it stays live as the snapshot refreshes. */
  const inspected: DeskSignal | null = useMemo(() => (inspectKey === null ? null : index.byKey(inspectKey)), [index, inspectKey]);
  const openDesk = useCallback(
    (signal: DeskSignal) => {
      const href = signal.tab === "global" && signal.subTab ? `/pulse?tab=global&sub=${signal.subTab}` : `/pulse?tab=${signal.tab}`;
      setInspectKey(null);
      navigate(href);
    },
    [navigate],
  );

  // ── navigation ────────────────────────────────────────────────────────────
  const goTo = useCallback(
    (href: string) => {
      setPaletteOpen(false);
      setBriefOpen(false);
      navigate(href);
    },
    [navigate],
  );

  // ── palette ───────────────────────────────────────────────────────────────
  const runPaletteItem = useCallback(
    (item: PaletteItem) => {
      setPaletteOpen(false);
      switch (item.action.type) {
        case "tab":
        case "sub":
        case "evidence":
          navigate(item.href);
          break;
        case "brief":
          setBriefOpen(true);
          break;
        case "depth":
          toggleDepth();
          break;
        case "inspect":
          openInspect(item.action.key);
          break;
      }
    },
    [navigate, openInspect, toggleDepth],
  );

  // ── clipboard ─────────────────────────────────────────────────────────────
  const copy = useCallback(
    async (text: string, okMessage: string) => {
      const ok = await copyText(text);
      showToast(ok ? okMessage : "Copy unavailable in this browser");
    },
    [showToast],
  );
  const copyBrief = useCallback(
    () => copy(buildBriefText(brief, pins, index, note), "Copied the brief + desk note"),
    [brief, copy, index, note, pins],
  );
  const copyMemo = useCallback(
    () => copy(buildMarkdownMemo(brief, pins, index, note), "Copied Markdown desk memo"),
    [brief, copy, index, note, pins],
  );
  const copyBriefSummary = useCallback(
    () => copy(buildBriefText(brief, pins, index, note), "Copied the 60-second brief"),
    [brief, copy, index, note, pins],
  );

  // ── the delegated click handler on the pulse root ─────────────────────────
  const onRootClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const nearest = (selector: string): HTMLElement | null =>
        (target.closest(selector) as HTMLElement | null) ?? null;
      const pinBtn = nearest("[data-pin]");
      if (pinBtn) {
        // a pin inside an inspectable row toggles the pin only — it does not also open the inspector
        event.stopPropagation();
        togglePin(pinBtn.dataset.pin ?? "");
        return;
      }
      const unpinBtn = nearest("[data-unpin]");
      if (unpinBtn) {
        event.stopPropagation();
        unpin(unpinBtn.dataset.unpin ?? "");
        return;
      }
      const inspectable = nearest("[data-inspect]");
      if (inspectable) {
        openInspect(inspectable.dataset.inspect ?? "");
        return;
      }
      const toastTarget = nearest("[data-toast]");
      if (toastTarget) showToast(toastTarget.dataset.toast ?? "");
    },
    [openInspect, showToast, togglePin, unpin],
  );

  // ── global keyboard shortcuts ─────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      const typing = isTypingEvent(event);
      if (!typing && event.key === "/") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (event.key === "Escape") {
        // close the TOPMOST surface only: palette → inspector → brief → drawer
        if (paletteOpen) setPaletteOpen(false);
        else if (inspectKey !== null) setInspectKey(null);
        else if (briefOpen) setBriefOpen(false);
        else if (drawerOpen) {
          setDrawerOpen(false);
          document.querySelector<HTMLElement>("[data-desk-drawer-toggle]")?.focus();
        }
        return;
      }
      if (!typing && (event.key === "Enter" || event.key === " ")) {
        const el = event.target instanceof Element ? event.target : null;
        const tag = el?.tagName.toLowerCase();
        // a real button or link already fires its click; a pin button is not inspectable
        if (tag !== "button" && tag !== "a" && !el?.closest(".pin-btn")) {
          const inspectable = el?.closest("[data-inspect]");
          if (inspectable) {
            event.preventDefault();
            openInspect(inspectable.getAttribute("data-inspect") ?? "");
            return;
          }
          const toastTarget = el?.closest("[data-toast]");
          if (toastTarget) {
            event.preventDefault();
            showToast(toastTarget.getAttribute("data-toast") ?? "");
            return;
          }
        }
      }
      if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && /^[1-6]$/.test(event.key)) {
        navigate(`/pulse?tab=${PULSE_TABS[Number(event.key) - 1]}`);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [briefOpen, drawerOpen, inspectKey, navigate, openInspect, paletteOpen, showToast]);

  // ── keep every [data-pin] button in step with the pin list ────────────────
  // Sibling tabs render the plain "+" button; the shell owns the pressed
  // state. A MutationObserver re-applies it when those tabs re-render rows.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const refresh = () => {
      root.querySelectorAll<HTMLElement>("[data-pin]").forEach((btn) => {
        const key = btn.dataset.pin ?? "";
        const pinned = key.trim() !== "" && pins.includes(canonicalPin(key));
        const label = pinned ? `Unpin ${key}` : `Pin ${key} to My Brief`;
        const title = pinned ? `Pinned — click to remove ${key}` : `Pin ${key} to My Brief`;
        if (btn.textContent !== (pinned ? "✓" : "+")) btn.textContent = pinned ? "✓" : "+";
        if (btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
        if (btn.getAttribute("aria-pressed") !== String(pinned)) btn.setAttribute("aria-pressed", String(pinned));
        if (btn.getAttribute("title") !== title) btn.setAttribute("title", title);
        if (btn.classList.contains("pinned") !== pinned) btn.classList.toggle("pinned", pinned);
      });
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [pins, canonicalPin, rootRef]);

  return {
    // state
    depth,
    pins,
    note,
    tab,
    sub,
    paletteOpen,
    briefOpen,
    drawerOpen,
    inspectKey,
    inspected,
    toast,
    // derived from the snapshot
    index,
    brief,
    paletteItems,
    // actions
    setDepth,
    toggleDepth,
    setNote: setDeskNote,
    togglePin,
    unpin,
    clearPins,
    openPalette: useCallback(() => setPaletteOpen(true), []),
    closePalette: useCallback(() => setPaletteOpen(false), []),
    openBrief: useCallback(() => setBriefOpen(true), []),
    closeBrief: useCallback(() => setBriefOpen(false), []),
    toggleDrawer: useCallback(() => setDrawerOpen((open) => !open), []),
    openInspect,
    closeInspect,
    openDesk,
    goTo,
    runPaletteItem,
    copyBrief,
    copyMemo,
    copyBriefSummary,
    onRootClick,
    showToast,
  };
}

export type DeskChrome = ReturnType<typeof useDeskChrome>;
