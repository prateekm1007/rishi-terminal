"use client";

// components/today/TodayInteractions.tsx — today-v7-unified-intelligence.
//
// The page's ONE client island. Every piece of the edition is server-rendered
// (first-byte content, C9's paired guard on the bundle budget); this island
// only wires behaviour onto that markup through event delegation on the page
// root — the same shape as the prototype's single script. It never renders
// content of its own and never re-renders a server tree.
//
// Hydration-safe: localStorage and the clock are read ONLY inside the effect
// and inside handlers, never during render.

import { useEffect } from "react";
import { viewsRawWithFallback } from "@/lib/today/v8";
import {
  DEPTH_STORAGE_NAME,
  NOTE_STORAGE_NAME,
  PINS_STORAGE_NAME,
  clearPins,
  deskNoteClipboard,
  pinDeskHref,
  readDepth,
  readNote,
  readPins,
  togglePin,
  writeDepth,
  writeNote,
  writePins,
  type Depth, mergedNoteRaw } from "@/lib/today/briefStore";
import {
  FOLLOW_STORAGE_NAME,
  LEGACY_NOTE_STORAGE_NAME,
  VIEWS_STORAGE_NAME,
  LEGACY_VIEWS_STORAGE_NAME,
  appendView,
  readFollows,
  readViews,
  toggleFollow,
  writeFollows,
  writeViews,
  type DecisionView,
} from "@/lib/today/localStore";
import { scenarioPrice, stakeImpact } from "@/lib/today/numbers";
import { continuityLine, yciScore } from "@/lib/today/v9";

const all = <T extends Element>(root: ParentNode, sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));

export function TodayInteractions() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-today-panel]");
    if (!root) return;
    // the island's mount marker (the smoke suite waits on it — the SSR markup
    // already carries the default states, so this is the one honest signal
    // that the controls are wired)
    root.setAttribute("data-today-interactions", "ready");
    const store = (): Storage | null => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    };
    const get = (key: string): string | null => {
      const s = store();
      try {
        return s ? s.getItem(key) : null;
      } catch {
        return null;
      }
    };
    const set = (key: string, raw: string): boolean => {
      const s = store();
      if (!s) return false;
      try {
        s.setItem(key, raw);
        return true;
      } catch {
        return false;
      }
    };
    const reduceMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollTo = (target: Element | null, block: ScrollLogicalPosition): void => {
      target?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block });
    };
    const setStatus = (id: string, text: string): void => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };

    /* ── Skim / Deep (shared with Market Pulse) ─────────────────────── */
    const setDepth = (mode: Depth): void => {
      root.setAttribute("data-depth", mode);
      for (const btn of all<HTMLButtonElement>(root, "[data-depth-btn]")) {
        const on = btn.dataset.depthBtn === mode;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      }
      set(DEPTH_STORAGE_NAME, writeDepth(mode));
    };
    setDepth(readDepth(get(DEPTH_STORAGE_NAME), "deep"));

    /* ── today-v9: Edition Continuity strip (shared briefStore state) ──
       v9 production directive §5.C: the counts cover pinned signals,
       followed stories AND saved theses, all read from the SHARED keys
       (rishi_pulse_pins_v3 / rishi_follow / the v6 decision-views key). */
    const syncContinuity = (): void => {
      const el = root.querySelector<HTMLElement>("[data-continuity-summary]");
      if (!el) return;
      el.textContent = continuityLine({
        pins: readPins(get(PINS_STORAGE_NAME)),
        noteSaved: readNote(get(NOTE_STORAGE_NAME)).length > 0,
        followed: readFollows(get(FOLLOW_STORAGE_NAME)).length,
        views: readViews(get(VIEWS_STORAGE_NAME)).length,
      });
    };
    syncContinuity();

    /* ── My Brief: pins (shared) + desk note (shared) ────────────────── */
    let pins = readPins(get(PINS_STORAGE_NAME));
    const paintPins = (): void => {
      const count = root.querySelector<HTMLElement>("[data-today-pin-count]");
      if (count) count.textContent = String(pins.length);
      const list = root.querySelector<HTMLElement>("[data-today-pin-list]");
      if (list) {
        list.replaceChildren();
        if (pins.length === 0) {
          const empty = document.createElement("span");
          empty.className = "mute";
          empty.textContent = "No signals pinned yet. Use the + beside a figure.";
          list.append(empty);
        } else {
          for (const id of pins) {
            const chip = document.createElement("span");
            chip.className = "pin-chip";
            const open = document.createElement("a");
            open.className = "chip-open";
            open.textContent = id;
            open.href = pinDeskHref(id);
            open.title = `Open ${id} in its Market Pulse desk`;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "chip-x";
            remove.dataset.unpin = id;
            remove.setAttribute("aria-label", `Unpin ${id}`);
            remove.textContent = "×";
            chip.append(open, remove);
            list.append(chip);
          }
        }
      }
      for (const btn of all<HTMLButtonElement>(root, "[data-pin]")) {
        const id = btn.dataset.pin ?? "";
        const on = pins.includes(id);
        btn.classList.toggle("pinned", on);
        btn.textContent = on ? "✓" : "+";
        btn.setAttribute("aria-label", `${on ? "Unpin" : "Pin"} ${id} ${on ? "from" : "to"} My Brief`);
        btn.setAttribute("aria-pressed", String(on));
      }
      syncContinuity();
    };
    paintPins();

    const drawer = root.querySelector<HTMLElement>("[data-today-brief-drawer]");
    const toggleBrief = root.querySelector<HTMLButtonElement>("[data-today-brief-toggle]");
    const setDrawer = (open: boolean): void => {
      drawer?.classList.toggle("open", open);
      toggleBrief?.setAttribute("aria-expanded", String(open));
    };
    setDrawer(false);

    const note = root.querySelector<HTMLTextAreaElement>("[data-today-desk-note]");
    if (note) {
      // the one-time legacy-note migration (shared note wins; legacy text is
      // adopted only into an empty shared note, then the legacy key is retired)
      const migrated = mergedNoteRaw(get(NOTE_STORAGE_NAME), get(LEGACY_NOTE_STORAGE_NAME));
      if (migrated !== null && set(NOTE_STORAGE_NAME, migrated)) {
        try {
          store()?.removeItem(LEGACY_NOTE_STORAGE_NAME);
        } catch {
          // the legacy key stays; the shared note already holds the text
        }
      }
      note.value = readNote(get(NOTE_STORAGE_NAME));
      note.addEventListener("input", () => {
        const ok = set(NOTE_STORAGE_NAME, writeNote(note.value));
        setStatus("todayNoteStatus", ok ? "Saved locally · shared with Market Pulse." : "This browser did not allow local storage.");
        syncContinuity();
      });
    }

    /* ── the lead story frames ───────────────────────────────────────── */
    const selectFrame = (btn: HTMLElement): void => {
      const seq = btn.dataset.seq;
      for (const b of all<HTMLElement>(root, "[data-seq]")) b.setAttribute("aria-selected", String(b === btn));
      for (const panel of all<HTMLElement>(root, "[data-seq-panel]")) panel.hidden = panel.dataset.seqPanel !== seq;
    };

    /* ── the transmission explorer ───────────────────────────────────── */
    const selectPath = (btn: HTMLElement): void => {
      const path = btn.dataset.path;
      for (const b of all<HTMLElement>(root, "[data-path]")) b.setAttribute("aria-pressed", String(b === btn));
      for (const panel of all<HTMLElement>(root, "[data-path-panel]")) panel.hidden = panel.dataset.pathPanel !== path;
    };

    /* ── the desk news filter (+ the v9 empty-desk guard) ────────────── */
    const filterNews = (btn: HTMLElement): void => {
      const f = btn.dataset.newsFilter ?? "all";
      for (const b of all<HTMLElement>(root, "[data-news-filter]")) b.setAttribute("aria-pressed", String(b === btn));
      for (const col of all<HTMLElement>(root, "[data-home-news-col]")) col.hidden = !(f === "all" || col.dataset.homeNewsCol === f);
      // v9: a filter that matches nothing must never silently blank the
      // column — the honest empty note replaces the void.
      const cols = all<HTMLElement>(root, "[data-home-news-col]");
      const anyVisible = cols.some((c) => !c.hidden);
      let guard = root.querySelector<HTMLElement>("[data-news-empty-guard]");
      if (!anyVisible) {
        if (!guard) {
          guard = document.createElement("p");
          guard.className = "news-empty-note mute";
          guard.setAttribute("data-news-empty-guard", "");
          guard.textContent = "No items for this desk in the current snapshot.";
          cols[0]?.parentElement?.appendChild(guard);
        }
        guard.hidden = false;
      } else if (guard) {
        guard.hidden = true;
      }
    };

    /* ── stories worth your time: follow + "to be continued" ─────────── */
    const stories = all<HTMLElement>(root, "[data-story]");
    const drawThreads = (follows: string[]): void => {
      const list = root.querySelector<HTMLElement>("[data-today-threads]");
      if (!list) return;
      list.replaceChildren();
      const rows = stories.filter((s) => follows.includes(s.dataset.story ?? ""));
      if (rows.length === 0) {
        const li = document.createElement("li");
        li.className = "mute";
        li.textContent = "Nothing followed yet.";
        list.append(li);
        return;
      }
      for (const s of rows) {
        const li = document.createElement("li");
        const title = s.querySelector("h3")?.textContent ?? "Saved story";
        li.textContent = `${title} — ${s.dataset.watch ?? "Follow for the next update."}`;
        list.append(li);
      }
    };
    let follows = readFollows(get(FOLLOW_STORAGE_NAME));
    for (const box of all<HTMLInputElement>(root, "[data-f]")) {
      const key = box.dataset.f ?? "";
      box.checked = follows.includes(key);
      box.addEventListener("change", () => {
        follows = toggleFollow(follows, key);
        set(FOLLOW_STORAGE_NAME, writeFollows(follows));
        drawThreads(follows);
        syncContinuity();
      });
    }
    drawThreads(follows);

    /* ── the stake-impact column ─────────────────────────────────────── */
    const amt = root.querySelector<HTMLInputElement>("[data-stake-input]");
    const paintStake = (): void => {
      const a = amt ? Math.max(0, Number(amt.value) || 0) : 0;
      for (const span of all<HTMLElement>(root, "[data-m]")) {
        span.textContent = stakeImpact(a, Number(span.dataset.m)) ?? "—";
        span.classList.toggle("up", Number(span.dataset.m) > 0);
        span.classList.toggle("down", Number(span.dataset.m) < 0);
      }
    };
    amt?.addEventListener("input", paintStake);
    paintStake();

    /* ── the oil-shock scenario ──────────────────────────────────────── */
    const oil = root.querySelector<HTMLInputElement>("[data-oil-shock]");
    const paintOil = (): void => {
      if (!oil) return;
      const shock = Number(oil.value);
      const base = Number(oil.dataset.base);
      const price = scenarioPrice(Number.isFinite(base) ? base : null, shock);
      const out = root.querySelector<HTMLElement>("[data-oil-price]");
      const move = root.querySelector<HTMLElement>("[data-oil-move]");
      if (out) out.textContent = price === null ? "—" : `$${price.toFixed(2)}`;
      if (move) move.textContent = `${shock > 0 ? "+" : ""}${shock.toFixed(1)}% from base`;
    };
    oil?.addEventListener("input", paintOil);
    paintOil();

    /* ── the decision journal (browser-local) ────────────────────────── */
    const prob = root.querySelector<HTMLInputElement>("[data-view-probability]");
    const paintProb = (): void => {
      const out = root.querySelector<HTMLElement>("[data-view-probability-value]");
      if (out && prob) out.textContent = `${prob.value}%`;
    };
    prob?.addEventListener("input", paintProb);
    paintProb();

    const text = (sel: string): string => (root.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel)?.value ?? "").trim();
    const clearForm = (): void => {
      for (const sel of ["[data-view-thesis]", "[data-view-falsifier]", "[data-view-review]"]) {
        const node = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel);
        if (node) node.value = "";
      }
      if (prob) prob.value = "50";
      paintProb();
    };
    const viewsOut = root.querySelector<HTMLElement>("[data-saved-views]");
    const drawViews = (rows: DecisionView[]): void => {
      if (!viewsOut) return;
      viewsOut.replaceChildren();
      if (rows.length === 0) {
        const p = document.createElement("p");
        p.className = "mute";
        p.style.fontSize = "11px";
        p.textContent = "No saved views in this browser yet.";
        viewsOut.append(p);
        return;
      }
      for (const row of [...rows].reverse()) {
        const wrap = document.createElement("div");
        wrap.className = "saved-view";
        const left = document.createElement("div");
        const p = document.createElement("p");
        p.textContent = row.thesis;
        const small = document.createElement("small");
        small.textContent = `Saved ${row.saved}${row.review ? ` · review ${row.review}` : ""}${row.falsifier ? ` · revise if: ${row.falsifier}` : ""}`;
        left.append(p, small);
        const right = document.createElement("b");
        right.textContent = `${row.probability}%`;
        wrap.append(left, right);
        viewsOut.append(wrap);
      }
    };
    // the v8 key contract: canonical key first, the interim key adopted once
    let views = readViews(viewsRawWithFallback(get(VIEWS_STORAGE_NAME), get(LEGACY_VIEWS_STORAGE_NAME)));
    if (views.length > 0 && get(VIEWS_STORAGE_NAME) === null) set(VIEWS_STORAGE_NAME, writeViews(views));
    drawViews(views);

    /* ── v9 (follow-up): the copy-brief buttons (computed lines, clipboard + fallback) */
    const copyBrief = (btn: HTMLElement): void => {
      const raw = document.getElementById("todayBriefLines")?.textContent ?? "";
      let lines: string[] = [];
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) lines = parsed as string[];
      } catch {
        lines = [];
      }
      if (lines.length === 0) {
        setStatus("todayNoteStatus", "The morning brief is unavailable until the page observes its inputs.");
        return;
      }
      const text = lines.join("\n");
      const orig = btn.textContent;
      const finish = (ok: boolean): void => {
        btn.textContent = ok ? "Copied ✓" : "Copy unavailable";
        window.setTimeout(() => {
          btn.textContent = orig;
        }, 1800);
      };
      const clip = navigator.clipboard;
      if (clip?.writeText) {
        clip.writeText(text).then(
          () => finish(true),
          () => {
            // the pre-clipboard fallback: a hidden textarea + execCommand
            try {
              const ta = document.createElement("textarea");
              ta.value = text;
              ta.style.position = "fixed";
              ta.style.opacity = "0";
              document.body.appendChild(ta);
              ta.select();
              finish(document.execCommand("copy"));
              document.body.removeChild(ta);
            } catch {
              finish(false);
            }
          },
        );
      } else {
        finish(false);
      }
    };

    /* ── v9: the hairline reading-progress bar (decorative pacing) ─────── */
    const progress = document.getElementById("readingProgress");
    const paintProgress = (): void => {
      if (!progress) return;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = h > 0 ? `${Math.min(100, Math.max(0, (window.scrollY / h) * 100)).toFixed(1)}%` : "0%";
    };
    window.addEventListener("scroll", paintProgress, { passive: true });
    paintProgress();

    /* v9 (follow-up): the You-Call-It verdict count — which cards the
       reader called correctly this session (session-only, no streaks). */
    const yciRightCards = new Set<string>();

    /* ── one delegated listener for every control ────────────────────── */
    const handlers: ReadonlyArray<readonly [string, (node: HTMLElement) => void]> = [
      ["[data-depth-btn]", (n) => setDepth(n.dataset.depthBtn === "skim" ? "skim" : "deep")],
      /* today-v9 · You Call It: guess first, then the print reveals at its
         own clock. Session-only count — no streaks, no persistence. The
         follow-up lane adds the verdict paint (is-correct/is-wrong) and
         the "· N right" half of the score. */
      [
        "[data-yci-choice]",
        (n) => {
          const card = n.closest<HTMLElement>("[data-yci]");
          if (!card) return;
          const id = card.dataset.yci ?? "";
          const reveal = card.querySelector<HTMLElement>("[data-yci-reveal]");
          if (reveal) reveal.hidden = false;
          const guessCorrect = n.dataset.yciChoice === "correct";
          for (const b of all<HTMLButtonElement>(card, "[data-yci-choice]")) {
            b.disabled = true;
            if (b === n) b.setAttribute("aria-pressed", "true");
            if (b.dataset.yciChoice === "correct") b.classList.add("is-correct");
          }
          if (guessCorrect) yciRightCards.add(id);
          else n.classList.add("is-wrong");
          const checked = all<HTMLElement>(root, "[data-yci]").map((c) => {
            const r = c.querySelector<HTMLElement>("[data-yci-reveal]");
            return Boolean(r && !r.hidden);
          });
          const score = root.querySelector<HTMLElement>("[data-yci-score]");
          if (score) score.textContent = yciScore(checked, yciRightCards.size);
        },
      ],
      /* today-v9 · Continuity strip's My Brief action opens the shared drawer. */
      [
        "[data-continuity-brief]",
        () => {
          root.querySelector<HTMLElement>("[data-today-brief-toggle]")?.click();
        },
      ],
      [
        "[data-pin]",
        (n) => {
          pins = togglePin(pins, n.dataset.pin ?? "");
          set(PINS_STORAGE_NAME, writePins(pins));
          paintPins();
        },
      ],
      [
        "[data-unpin]",
        (n) => {
          pins = pins.filter((x) => x !== n.dataset.unpin);
          set(PINS_STORAGE_NAME, writePins(pins));
          paintPins();
        },
      ],
      [
        "[data-today-clear-pins]",
        () => {
          pins = clearPins();
          set(PINS_STORAGE_NAME, writePins(pins));
          paintPins();
        },
      ],
      [
        "[data-today-copy-note]",
        () => {
          const clip = navigator.clipboard;
          if (!clip) return setStatus("todayNoteStatus", "Copy is unavailable in this browser.");
          clip.writeText(deskNoteClipboard(pins, note?.value ?? "")).then(
            () => setStatus("todayNoteStatus", "Copied desk note."),
            () => setStatus("todayNoteStatus", "Copy is unavailable in this browser."),
          );
        },
      ],
      ["[data-today-brief-toggle]", () => setDrawer(!drawer?.classList.contains("open"))],
      ["[data-today-sixty]", () => scrollTo(root.querySelector("[data-opening-spread]"), "start")],
      [
        "[data-today-jump-desks]",
        () => {
          const desks = root.querySelector<HTMLElement>("[data-pulse-desks]");
          scrollTo(desks, "center");
          desks?.focus({ preventScroll: true });
        },
      ],
      ["[data-seq]", selectFrame],
      ["[data-path]", selectPath],
      ["[data-news-filter]", filterNews],
      ["[data-copy-brief]", copyBrief],
      [
        "[data-view-save]",
        () => {
          const thesis = text("[data-view-thesis]");
          if (!thesis) {
            setStatus("viewStatus", "Write a thesis before saving.");
            root.querySelector<HTMLTextAreaElement>("[data-view-thesis]")?.focus();
            return;
          }
          views = appendView(views, {
            thesis,
            falsifier: text("[data-view-falsifier]"),
            probability: Number(prob?.value ?? 50),
            review: text("[data-view-review]"),
            saved: new Date().toLocaleString(),
          });
          const ok = set(VIEWS_STORAGE_NAME, writeViews(views));
          setStatus("viewStatus", ok ? "Saved locally. Revisit it when the next evidence arrives." : "This browser did not allow local storage.");
          drawViews(views);
          syncContinuity();
        },
      ],
      [
        "[data-view-clear]",
        () => {
          clearForm();
          setStatus("viewStatus", "Fields cleared. Nothing was deleted from saved views.");
        },
      ],

    ];
    const onClick = (e: Event): void => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      for (const [sel, run] of handlers) {
        const node = target.closest<HTMLElement>(sel);
        if (node) return run(node);
      }
    };
    root.addEventListener("click", onClick);

    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const typing = Boolean(target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)));
      if (!typing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        const desks = root.querySelector<HTMLElement>("[data-pulse-desks]");
        scrollTo(desks, "center");
        desks?.focus({ preventScroll: true });
      }
      if (e.key === "Escape") setDrawer(false);
      // the frames tablist is keyboard-reachable: left / right move the selection
      const tab = target?.closest<HTMLElement>("[data-seq]");
      if (tab && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        const tabs = all<HTMLElement>(root, "[data-seq]");
        const i = tabs.indexOf(tab);
        const next = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
        next?.focus();
        if (next) selectFrame(next);
        e.preventDefault();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", paintProgress);
    };
  });

  return null;
}
