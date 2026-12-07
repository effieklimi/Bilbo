import { useRef, useState } from "react";
import { Pin } from "lucide-react";

export default function PinnedNoteTitle({ title, onRename }: {
  title: string;
  onRename: (title: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(title);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function commit() {
    if (savingRef.current) return;
    const next = draft.trim();
    if (next === title) { setDraft(title); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      if (!(await onRename(next))) setDraft(title);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <div className="flex min-w-0 w-full items-center gap-2.5">
    <Pin aria-hidden="true" className="size-[1.53rem] shrink-0 self-center text-muted-foreground/[0.517]" strokeWidth={1.5} />
    <input aria-label="Note title" value={draft} disabled={saving} maxLength={240}
    onChange={(event) => setDraft(event.target.value)} onBlur={() => void commit()}
    onKeyDown={(event) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") { event.preventDefault(); setDraft(title); }
    }}
    className="diary-entry-date diary-page-title block min-w-0 w-full border-0 bg-transparent text-foreground/80 outline-none placeholder:text-muted-foreground focus:ring-0 disabled:opacity-60"
    placeholder="Note title" />
  </div>;
}
