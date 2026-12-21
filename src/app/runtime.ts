export type ToolState = {
  model: boolean;
  adding: boolean;
  preview: boolean;
  contour: string;
  paint: boolean;
  measure: boolean;
  draw: boolean;
  draft: boolean;
  slice: boolean;
  crop: boolean;
};
export function modeLabel(s: ToolState) {
  return s.model
    ? s.adding
      ? "MODEL · ADD"
      : "MODEL · SELECT"
    : s.preview
      ? "PREVIEW"
      : s.contour ||
        (s.paint
          ? "PAINT"
          : s.measure
            ? "MEASURE"
            : s.draw
              ? "ROI · DRAW"
              : s.draft
                ? "ROI · DRAFT"
                : s.slice
                  ? "SLICER"
                  : s.crop
                    ? "VIRTUAL CROP"
                    : "NAVIGATE");
}
export class ToolManager {
  private groups = new Map<boolean, Map<string, (e: KeyboardEvent) => void>>();
  constructor(private host: Window) {
    for (const capture of [true, false]) {
      const handlers = new Map<string, (e: KeyboardEvent) => void>();
      this.groups.set(capture, handlers);
      host.addEventListener(
        "keydown",
        (e) => {
          if (
            e.isComposing ||
            host.document?.getElementById("workspaceWelcome") ||
            host.document?.getElementById("annDialog")?.hasAttribute("open") ||
            host.document?.getElementById("library")?.hasAttribute("open")
          )
            return;
          for (const callback of handlers.values()) {
            callback(e);
            if (e.cancelBubble) break;
          }
        },
        capture,
      );
    }
  }
  shortcut(
    name: string,
    callback: (e: KeyboardEvent) => void,
    capture = false,
  ) {
    const handlers = this.groups.get(capture)!;
    if (handlers.has(name)) throw Error("Duplicate shortcut group " + name);
    handlers.set(name, callback);
    return () => handlers.delete(name);
  }
  panel(root: Document, id: string) {
    for (const p of root.querySelectorAll<HTMLDetailsElement>(
      "aside > details:not(#adjust)",
    ))
      p.open = p.id === id;
    root.querySelector<HTMLDetailsElement>("#adjust")!.open =
      root.querySelector<HTMLInputElement>("#pinImage")!.checked || !id;
  }
}
export class Workspace {
  readonly project = new ProjectState();
  readonly tomos: object[] = [];
  readonly tools: ToolManager;
  readonly previews: PreviewTasks;
  constructor(host: Window, memory: number) {
    this.tools = new ToolManager(host);
    this.previews = new PreviewTasks(
      Math.min(1024, (memory || 4) * 128) * 2 ** 20,
    );
  }
}
export class PreviewTasks {
  private controller?: AbortController;
  constructor(readonly budget: number) {}
  begin() {
    this.controller?.abort();
    return (this.controller = new AbortController());
  }
  share(count: number) {
    return Math.floor(this.budget / Math.max(1, count));
  }
  retain(tile: { stack?: { bytes: number } | null }, limit: number) {
    if (tile.stack && tile.stack.bytes > limit) tile.stack = null;
  }
  queue<T>(
    signal: AbortSignal,
    cost: (t: T) => number,
    load: (t: T) => Promise<void>,
  ) {
    const pending: T[] = [],
      running = new Map<Promise<void>, number>();
    function pump() {
      while (!signal.aborted && pending.length && running.size < 2) {
        const task = pending[0],
          size = cost(task);
        if (running.size && size + [...running.values()][0] > 400 * 1024 ** 2)
          return;
        pending.shift();
        const job = Promise.resolve()
          .then(() => (signal.aborted ? undefined : load(task)))
          .finally(() => {
            running.delete(job);
            pump();
          });
        running.set(job, size);
      }
    }
    signal.addEventListener(
      "abort",
      () => {
        pending.length = 0;
      },
      { once: true },
    );
    return {
      add(task: T) {
        if (!signal.aborted) {
          pending.push(task);
          pump();
        }
      },
      async drain() {
        while (running.size) await Promise.race(running.keys());
      },
    };
  }
}

// Save completion belongs to the revision that was actually serialized.
export class ProjectState {
  id = "";
  name = "";
  revision = 0;
  recoveryRevision = -1;
  dirty = false;
  pending: object | null = null;
  touch() {
    this.revision++;
    this.dirty = true;
  }
  saved(id: string, name: string, revision: number) {
    this.id = id;
    this.name = name;
    this.dirty = revision !== this.revision;
  }
}
