import { useState } from "react";
import type { NoteEntry } from "./useNoteIndex";

type Props = {
  notes: NoteEntry[];
  ready: boolean;
  activeId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
};

export function Sidebar({ notes, ready, activeId, onSelect, onCreate, onRename, onDelete }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  function startRename(n: NoteEntry) {
    setEditingId(n.id);
    setDraft(n.name);
  }
  function commitRename() {
    if (editingId) onRename(editingId, draft);
    setEditingId(null);
  }

  return (
    <nav className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-title">
          <span className="logo-dot" />
          <span>ノート</span>
        </div>
        <button className="icon-btn primary" onClick={onCreate} disabled={!ready} title="新規ノート">
          <svg width="14" height="14" viewBox="0 0 16 16"><path fill="currentColor" d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
      </div>
      {!ready && <div className="sidebar-status">読み込み中…</div>}
      <ul className="note-list">
        {notes.map((n) => (
          <li
            key={n.id}
            className={"note-item" + (n.id === activeId ? " active" : "")}
            onClick={() => onSelect(n.id)}
          >
            <span className="note-icon" aria-hidden>
              <svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 2h7l3 3v9H3z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M10 2v3h3" fill="none" stroke="currentColor" strokeWidth="1.3"/></svg>
            </span>
            {editingId === n.id ? (
              <input
                className="note-rename"
                autoFocus
                value={draft}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") setEditingId(null);
                }}
              />
            ) : (
              <span className="note-name">{n.name}</span>
            )}
            <div className="note-actions" onClick={(e) => e.stopPropagation()}>
              <button className="icon-btn ghost" onClick={() => startRename(n)} title="名前変更">
                <svg width="13" height="13" viewBox="0 0 16 16"><path d="M11.5 1.5l3 3L5 14H2v-3z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>
              </button>
              <button
                className="icon-btn ghost danger"
                onClick={() => {
                  if (window.confirm(`「${n.name}」を一覧から削除しますか？`)) onDelete(n.id);
                }}
                title="削除"
              >
                <svg width="13" height="13" viewBox="0 0 16 16"><path d="M3 4h10M6 4V2h4v2M5 4l1 10h4l1-10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>
          </li>
        ))}
        {ready && notes.length === 0 && (
          <li className="note-empty">ノートがありません。<br />「＋」で作成してください。</li>
        )}
      </ul>
    </nav>
  );
}
