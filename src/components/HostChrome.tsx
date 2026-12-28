import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export function HostMenu({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const items = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];

  useEffect(() => {
    if (!open) return undefined;
    const focus = window.setTimeout(() => {
      listRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    }, 0);
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.clearTimeout(focus);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, onOpenChange]);

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
      toggleRef.current?.focus();
      return;
    }
    if (event.key === "Tab") {
      onOpenChange(false);
      return;
    }
    const list = items();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const target =
      event.key === "ArrowDown" ? list[(index + 1) % list.length]
      : event.key === "ArrowUp" ? list[(index - 1 + list.length) % list.length]
      : event.key === "Home" ? list[0]
      : event.key === "End" ? list[list.length - 1]
      : null;
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  return (
    <div className="host-menu" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={toggleRef}
        type="button"
        className="secondary host-menu-toggle"
        data-testid="host-menu"
        aria-label="Host menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => onOpenChange(!open)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
          <circle cx="12" cy="5" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="19" r="2" />
        </svg>
      </button>
      {open ? (
        <div
          id={id}
          ref={listRef}
          className="host-menu-list"
          role="menu"
          aria-label="Host menu"
          data-testid="host-menu-list"
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest("button")) return;
            toggleRef.current?.focus();
            onOpenChange(false);
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function HostDialog({
  open,
  title,
  onClose,
  children,
  className = "",
  testId,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`name-dialog host-dialog ${className}`}
      aria-labelledby={id}
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) onClose();
      }}
    >
      {open ? (
        <>
          <div className="dialog-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="dialog-close" aria-label="Close" data-testid="host-dialog-close" onClick={onClose}>
              ×
            </button>
          </div>
          <div className="host-dialog-body">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

export type ConfirmPrompt = {
  title: string;
  detail: string;
  label: string;
  run: () => void | Promise<void>;
};

export function ConfirmDialog({
  prompt,
  onCancel,
  onConfirm,
}: {
  prompt: ConfirmPrompt | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const open = Boolean(prompt);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="name-dialog confirm-dialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-detail"
      data-testid="confirm-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      {prompt ? (
        <>
          <h2 id="confirm-title">{prompt.title}</h2>
          <p id="confirm-detail" className="muted">{prompt.detail}</p>
          <div className="dialog-actions">
            <button type="button" data-testid="confirm-yes" onClick={onConfirm}>{prompt.label}</button>
            <button ref={cancelRef} type="button" className="secondary" data-testid="confirm-no" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

type Fit = { cols: number; tile: number; cell: number; gap: number; lines: number; font: number };
type NameFit = { cols: number; gap: number; font: number };

let nameMeasure: CanvasRenderingContext2D | null | undefined;

function measureName(text: string, fontPx: number): number {
  if (nameMeasure === undefined) {
    nameMeasure = document.createElement("canvas").getContext("2d");
  }
  if (!nameMeasure) return text.length * fontPx * 0.62;
  nameMeasure.font = `650 ${fontPx}px "Golos Text Variable", "Segoe UI", sans-serif`;
  return nameMeasure.measureText(text).width;
}

function fitNames(width: number, height: number, names: string[]): NameFit {
  const count = names.length;
  const gap = count > 20 ? 8 : 12;
  const padX = 18;
  const longest = names.reduce((best, name) => (name.length > best.length ? name : best), "");
  let best: NameFit = { cols: 1, gap, font: 16 };
  if (count === 0 || width <= 0 || height <= 0) return best;

  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = (height - gap * (rows - 1)) / rows;
    if (cellW < 96 || cellH < 28) continue;

    let lo = 16;
    let hi = Math.min(64, Math.floor(cellH * 0.62));
    let font = 16;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const fits = measureName(longest, mid) + padX * 2 <= cellW && mid * 1.2 + 10 <= cellH;
      if (fits) {
        font = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (font > best.font || (font === best.font && cols < best.cols)) {
      best = { cols, gap, font };
    }
  }
  return best;
}

function fitTiles(width: number, height: number, count: number, max: number, fixedLines?: number): Fit {
  const fontCap = fixedLines ? 22 : 16;
  const fontFor = (tile: number) => Math.max(10, Math.min(fontCap, tile * 0.17));
  const linesFor = (tile: number) => fixedLines ?? (tile < 32 ? 1 : 2);
  const labelFor = (tile: number) => Math.ceil(fontFor(tile) * 1.2 * linesFor(tile)) + 4;
  const gap = count > 16 ? 6 : 10;
  let best: Fit = { cols: 1, tile: 0, cell: 0, gap, lines: 2, font: 10 };
  let bestScore = 0;
  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = Math.floor((width - gap * (cols - 1)) / cols);
    const cellH = (height - gap * (rows - 1)) / rows;
    let tile = Math.floor(Math.min(max, cellW, cellH));
    while (tile > 0 && tile + labelFor(tile) > cellH) tile -= 1;
    if (tile <= 0) continue;
    const cell = Math.min(cellW, Math.max(84, Math.round(tile * (fixedLines ? 1.6 : 1.25))));
    // Penalize cells too narrow to read a name.
    const score = tile * Math.min(1, cell / 72);
    const flatter = tile === max && score === bestScore && rows < Math.ceil(count / best.cols);
    if (score > bestScore || flatter) {
      bestScore = score;
      best = { cols, tile, cell, gap, lines: linesFor(tile), font: fontFor(tile) };
    }
  }
  return best;
}

/** Lays out square photo tiles so every one fits inside the available box. */
export function useTileFit(count: number, max: number, lines?: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<Fit | null>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || count === 0) return undefined;
    const measure = () => {
      const next = fitTiles(box.clientWidth, box.clientHeight, count, max, lines);
      setFit((prev) => (prev && prev.cols === next.cols && prev.tile === next.tile && prev.cell === next.cell ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [count, max, lines]);

  const style = fit
    ? ({
        "--cols": fit.cols,
        "--tile": `${fit.tile}px`,
        "--cell": `${fit.cell}px`,
        "--gap": `${fit.gap}px`,
        "--lines": fit.lines,
        "--font": `${fit.font}px`,
      } as CSSProperties)
    : undefined;
  return { ref, style };
}

/** Sizes unused spy names so every one stays on screen and as large as it can. */
export function useNameFit(names: string[]) {
  const ref = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState<NameFit | null>(null);
  const key = names.join("\n");

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || names.length === 0) return undefined;
    const measure = () => {
      const next = fitNames(box.clientWidth, box.clientHeight, names);
      setFit((prev) => (prev && prev.cols === next.cols && prev.gap === next.gap && prev.font === next.font ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [key]);

  const style = fit
    ? ({
        "--cols": fit.cols,
        "--gap": `${fit.gap}px`,
        "--font": `${fit.font}px`,
      } as CSSProperties)
    : undefined;
  return { ref, style };
}
