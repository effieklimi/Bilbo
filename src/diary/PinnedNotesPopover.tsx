import { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Pin, Plus, Search } from "lucide-react";
import { comparePinnedNotes, pinnedNoteTitle, type MarkdownFile } from "./files";

type Props = {
  files: readonly MarkdownFile[];
  error: string | null;
  selectedPath: string | null;
  disabled: boolean;
  onCreate: () => Promise<boolean>;
  onSelect: (file: MarkdownFile) => Promise<boolean>;
};

export default function PinnedNotesPopover({ files, error, selectedPath, disabled, onCreate, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const focusTitleRef = useRef(false);
  const busyRef = useRef(false);
  const navigatedRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const notes = useMemo(() => files.filter((file) => file.pinned).sort(comparePinnedNotes), [files]);
  const visible = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return notes.filter((file) => words.every((word) => pinnedNoteTitle(file).toLocaleLowerCase().includes(word)));
  }, [notes, query]);

  async function choose(action: () => Promise<boolean>, focusTitle = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionFailed(false);
    focusTitleRef.current = focusTitle;
    try {
      if (await action()) {
        navigatedRef.current = true;
        setOpen(false);
      } else { setActionFailed(true); }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      if (busyRef.current) return;
      setOpen(next);
      if (next) { setQuery(""); setActionFailed(false); navigatedRef.current = false; }
    }}>
      <Popover.Trigger asChild>
        <button type="button" aria-label="Pinned notes" title="Pinned notes" disabled={disabled}
          className={`grid size-7 place-items-center rounded-lg transition-colors disabled:opacity-40 ${open || notes.some((file) => file.path === selectedPath) ? "bg-primary/10 text-primary/75" : "text-primary/40 hover:bg-primary/5 hover:text-primary/65"}`}>
          <Pin aria-hidden="true" className="size-4" strokeWidth={1.6} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={9} collisionPadding={12} aria-label="Pinned notes"
          onWheel={(event) => event.stopPropagation()}
          onOpenAutoFocus={(event) => { event.preventDefault(); searchRef.current?.focus(); }}
          onCloseAutoFocus={(event) => {
            if (!navigatedRef.current) return;
            event.preventDefault();
            // The selected editor mounts after navigation has committed.
            requestAnimationFrame(() => {
              if (focusTitleRef.current) {
                const title = document.querySelector<HTMLInputElement>('[aria-label="Note title"]');
                title?.focus();
                title?.select();
              } else {
                document.querySelector<HTMLElement>('.diary-editor[contenteditable="true"], .diary-editor [contenteditable="true"]')?.focus();
              }
            });
          }}
          className="z-[80] flex max-h-[min(30rem,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl bg-background font-sans text-sm text-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2">
            <h2 className="font-medium text-foreground/80">Pinned notes</h2>
            <button type="button" aria-label="New pinned note" title="New note" disabled={busy} onClick={() => void choose(onCreate, true)}
              className="grid size-7 place-items-center rounded-md text-primary/65 hover:bg-primary/5 disabled:opacity-40">
              <Plus aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="relative mx-3 mb-2 shrink-0">
            <Search aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search pinned notes" placeholder="Find a note…" type="search" disabled={busy}
              className="h-9 w-full rounded-lg border border-border bg-transparent pr-3 pl-8 text-xs outline-none focus:border-primary/40" />
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-1.5 pb-1.5" aria-busy={busy}>
            {visible.length ? <ul>{visible.map((file) => (
              <li key={file.path}>
                <button type="button" disabled={busy} aria-current={file.path === selectedPath ? "page" : undefined} onClick={() => void choose(() => onSelect(file))}
                  className={`w-full truncate rounded-lg px-3 py-2.5 text-left text-[13px] outline-none hover:bg-primary/5 focus-visible:bg-primary/10 disabled:opacity-50 ${file.path === selectedPath ? "bg-primary/[0.07] text-foreground" : "text-foreground/75"}`} title={pinnedNoteTitle(file)}>
                  {pinnedNoteTitle(file)}
                </button>
              </li>
            ))}</ul> : <p className="px-3 py-7 text-center text-xs leading-5 text-muted-foreground">
              {notes.length ? "No matching notes." : "No pinned notes yet."}
            </p>}
          </div>
          {actionFailed && error ? <p role="alert" className="px-4 py-2 text-xs text-destructive">{error}</p> : null}
          {!notes.length ? <button type="button" disabled={busy} onClick={() => void choose(onCreate, true)} className="mx-3 mb-3 rounded-lg bg-primary/[0.07] px-3 py-2 text-xs text-primary/80 hover:bg-primary/10 disabled:opacity-40">Create your first note</button> : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
