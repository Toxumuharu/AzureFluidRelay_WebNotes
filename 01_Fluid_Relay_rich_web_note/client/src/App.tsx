import { useEffect, useMemo, useState } from "react";
import type { AzureClient } from "@fluidframework/azure-client";
import { Editor } from "./Editor";
import { Sidebar } from "./Sidebar";
import { getClient } from "./fluid";
import { useNoteIndex } from "./useNoteIndex";

const STORAGE_KEY = "fluid-note-username";

function getNoteIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("note");
}

function setNoteIdInUrl(id: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("note", id);
  window.history.replaceState({}, "", url.toString());
}

export function App() {
  const [name, setName] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY) || ""
  );
  const [draft, setDraft] = useState("");
  const [activeId, setActiveId] = useState<string | null>(getNoteIdFromUrl());
  const [client, setClient] = useState<AzureClient | null>(null);
  const index = useNoteIndex(client);

  useEffect(() => {
    if (name) localStorage.setItem(STORAGE_KEY, name);
  }, [name]);

  useEffect(() => {
    if (!name) return;
    let cancelled = false;
    (async () => {
      const stored = sessionStorage.getItem("fluid-user-id");
      const userId =
        stored ||
        (() => {
          const id = `${name}-${Math.random().toString(36).slice(2, 8)}`;
          sessionStorage.setItem("fluid-user-id", id);
          return id;
        })();
      const c = await getClient(userId, name);
      if (!cancelled) setClient(c);
    })();
    return () => {
      cancelled = true;
    };
  }, [name]);

  useEffect(() => {
    const onPop = () => setActiveId(getNoteIdFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // 初期ノートを自動作成（一覧が空で activeId 未指定なら）
  useEffect(() => {
    if (!index.ready) return;
    if (activeId) return;
    if (index.notes.length === 0) {
      void index.createNote("はじめてのノート").then((id) => handleSelect(id));
    } else {
      handleSelect(index.notes[0].id);
    }
  }, [index.ready, index.notes.length, activeId]);

  const handleSelect = (id: string) => {
    setActiveId(id);
    setNoteIdInUrl(id);
  };

  const handleCreate = async () => {
    const id = await index.createNote(`ノート ${index.notes.length + 1}`);
    handleSelect(id);
  };

  const handleDelete = (id: string) => {
    index.deleteNote(id);
    if (activeId === id) {
      const remaining = index.notes.filter((n) => n.id !== id);
      if (remaining.length > 0) handleSelect(remaining[0].id);
      else setActiveId(null);
    }
  };

  const activeNote = useMemo(
    () => index.notes.find((n) => n.id === activeId) || null,
    [index.notes, activeId]
  );

  if (!name) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="login-brand">
            <span className="logo-dot big" />
            <span className="login-brand-text">Fluid Notes</span>
          </div>
          <p className="login-sub">表示名を入力して参加してください。</p>
          <input
            autoFocus
            className="login-input"
            placeholder="例: たろう"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && draft.trim()) setName(draft.trim());
            }}
          />
          <button
            className="primary-btn"
            disabled={!draft.trim()}
            onClick={() => setName(draft.trim())}
          >
            参加する
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="logo-dot" />
          <span className="brand-text">Fluid Notes</span>
        </div>
        <div className="who">
          <span className="who-avatar" style={{ background: avatarColor(name) }}>
            {name.slice(0, 1)}
          </span>
          <span>{name}</span>
        </div>
      </header>
      <div className="main">
        <Sidebar
          notes={index.notes}
          ready={index.ready}
          activeId={activeId}
          onSelect={handleSelect}
          onCreate={handleCreate}
          onRename={index.renameNote}
          onDelete={handleDelete}
        />
        <section className="content">
          {client && activeId && activeNote ? (
            <Editor
              key={activeId}
              containerId={activeId}
              userName={name}
              noteName={activeNote.name}
              onRename={(newName) => index.renameNote(activeId, newName)}
            />
          ) : (
            <div className="empty-state">
              <div className="empty-icon">📝</div>
              <div className="empty-title">ノートを選択してください</div>
              <div className="empty-sub">左のリストから選ぶか、新しいノートを作成しましょう。</div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return `hsl(${Math.abs(h) % 360} 65% 55%)`;
}
