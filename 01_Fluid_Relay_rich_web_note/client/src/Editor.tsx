import { useEffect, useMemo, useRef, useState } from "react";
import type { SharedMap } from "@fluidframework/map/legacy";
import type { SharedString } from "@fluidframework/sequence/legacy";
import { getClient, openNoteContainer, type NoteContainer } from "./fluid";
import { colorForName } from "./colors";

type Props = {
  containerId: string;
  userName: string;
  noteName: string;
  onRename: (name: string) => void;
};

type PresenceEntry = {
  name: string;
  color: string;
  position: number;
  updatedAt: number;
};

const PRESENCE_TTL_MS = 15_000;
const PRESENCE_HEARTBEAT_MS = 4_000;

function useStableId(containerId: string, userName: string): string {
  return useMemo(() => {
    const key = `fluid-note-user-${containerId}`;
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `${userName}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  }, [containerId, userName]);
}

export function Editor({ containerId, userName, noteName, onRename }: Props) {
  const userId = useStableId(containerId, userName);
  const [status, setStatus] = useState("接続中…");
  const [text, setText] = useState("");
  const [others, setOthers] = useState<PresenceEntry[]>([]);

  const containerRef = useRef<NoteContainer | null>(null);
  const sharedStringRef = useRef<SharedString | null>(null);
  const presenceRef = useRef<SharedMap | null>(null);
  const applyingRemoteRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);

  // 接続初期化
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const client = await getClient(userId, userName);
        const { container } = await openNoteContainer(client, containerId);
        if (cancelled) return;
        containerRef.current = container;
        const sharedString = container.initialObjects.text as unknown as SharedString;
        const presence = container.initialObjects.presence as unknown as SharedMap;
        sharedStringRef.current = sharedString;
        presenceRef.current = presence;

        setText(sharedString.getText());

        sharedString.on("sequenceDelta", (event) => {
          if (event.isLocal) return;
          applyingRemoteRef.current = true;
          const newText = sharedString.getText();
          const ta = textareaRef.current;
          const selStart = ta?.selectionStart ?? 0;
          const selEnd = ta?.selectionEnd ?? 0;
          setText(newText);
          // カーソル位置をできるだけ保持
          requestAnimationFrame(() => {
            applyingRemoteRef.current = false;
            if (ta) {
              ta.selectionStart = Math.min(selStart, newText.length);
              ta.selectionEnd = Math.min(selEnd, newText.length);
            }
          });
        });

        const refreshOthers = () => {
          const now = Date.now();
          const list: PresenceEntry[] = [];
          presence.forEach((value: unknown, key: string) => {
            if (key === userId) return;
            const v = value as PresenceEntry;
            if (!v || typeof v.updatedAt !== "number") return;
            if (now - v.updatedAt > PRESENCE_TTL_MS) return;
            list.push(v);
          });
          setOthers(list);
        };
        presence.on("valueChanged", refreshOthers);
        refreshOthers();

        setStatus("接続済み");

        // ハートビート
        const heartbeat = setInterval(() => {
          const ta = textareaRef.current;
          const pos = ta ? ta.selectionStart : 0;
          presence.set(userId, {
            name: userName,
            color: colorForName(userName),
            position: pos,
            updatedAt: Date.now(),
          } satisfies PresenceEntry);
          refreshOthers();
        }, PRESENCE_HEARTBEAT_MS);

        // 初回 presence 登録
        presence.set(userId, {
          name: userName,
          color: colorForName(userName),
          position: 0,
          updatedAt: Date.now(),
        } satisfies PresenceEntry);

        return () => {
          clearInterval(heartbeat);
          presence.delete(userId);
        };
      } catch (err) {
        console.error(err);
        setStatus("接続失敗: " + (err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      const presence = presenceRef.current;
      if (presence) {
        try { presence.delete(userId); } catch {}
      }
    };
  }, [containerId, userId, userName]);

  // textarea 入力 → SharedString に差分適用
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (applyingRemoteRef.current) return;
    const newValue = e.target.value;
    setText(newValue);
    const ss = sharedStringRef.current;
    if (!ss) return;

    const oldValue = ss.getText();
    if (oldValue === newValue) return;

    // 共通の先頭・末尾を求めて、変更範囲を1ブロックに圧縮
    let start = 0;
    const minLen = Math.min(oldValue.length, newValue.length);
    while (start < minLen && oldValue.charCodeAt(start) === newValue.charCodeAt(start)) {
      start++;
    }
    let oldEnd = oldValue.length;
    let newEnd = newValue.length;
    while (
      oldEnd > start &&
      newEnd > start &&
      oldValue.charCodeAt(oldEnd - 1) === newValue.charCodeAt(newEnd - 1)
    ) {
      oldEnd--;
      newEnd--;
    }
    const inserted = newValue.slice(start, newEnd);
    const removedLen = oldEnd - start;

    if (removedLen > 0 && inserted.length > 0) {
      ss.replaceText(start, oldEnd, inserted);
    } else if (removedLen > 0) {
      ss.removeText(start, oldEnd);
    } else if (inserted.length > 0) {
      ss.insertText(start, inserted);
    }

    // 自分の presence も即更新
    const presence = presenceRef.current;
    if (presence) {
      presence.set(userId, {
        name: userName,
        color: colorForName(userName),
        position: e.target.selectionStart,
        updatedAt: Date.now(),
      } satisfies PresenceEntry);
    }
  };

  // カーソル位置のピクセル算出
  const cursorPositions = useOtherCursorPositions(text, others, textareaRef, mirrorRef);

  const myColor = colorForName(userName);
  const allUsers = [
    { name: userName, color: myColor, self: true },
    ...others.map((o) => ({ name: o.name, color: o.color, self: false })),
  ];

  return (
    <div className="note-page">
      <div className="note-page-head">
        <input
          className="note-title"
          value={noteName}
          onChange={(e) => onRename(e.target.value)}
          placeholder="無題のノート"
          spellCheck={false}
        />
        <div className="avatars">
          {allUsers.slice(0, 6).map((u, i) => (
            <span
              key={u.name + i}
              className={"avatar" + (u.self ? " self" : "")}
              style={{ background: u.color }}
              title={u.self ? `${u.name}（あなた）` : u.name}
            >
              {u.name.slice(0, 1)}
            </span>
          ))}
          {allUsers.length > 6 && (
            <span className="avatar more">+{allUsers.length - 6}</span>
          )}
          <span className="status-pill" data-state={statusState(status)}>
            <span className="status-dot" />
            {status}
          </span>
        </div>
      </div>
      <div className="editor-wrap">
        <div ref={mirrorRef} className="mirror" aria-hidden="true" />
        <textarea
          ref={textareaRef}
          value={text}
          onChange={handleChange}
          placeholder="ここに書いてください…"
          spellCheck={false}
        />
        <div className="cursors">
          {cursorPositions.map((c) => (
            <span key={c.id}>
              <span
                className="caret"
                style={{ left: c.left, top: c.top, background: c.color }}
              />
              <span
                className="caret-label"
                style={{ left: c.left, top: c.top, background: c.color }}
              >
                {c.name}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function statusState(status: string): string {
  if (status.startsWith("接続済み")) return "ok";
  if (status.startsWith("接続失敗")) return "err";
  return "loading";
}

/** mirror-div を使って textarea 内の指定文字位置のピクセル座標を求める */
function useOtherCursorPositions(
  text: string,
  others: PresenceEntry[],
  textareaRef: React.RefObject<HTMLTextAreaElement>,
  mirrorRef: React.RefObject<HTMLDivElement>
) {
  const [positions, setPositions] = useState<
    { id: string; name: string; color: string; left: number; top: number }[]
  >([]);

  useEffect(() => {
    const ta = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!ta || !mirror) return;

    // スタイルを textarea からコピー
    const cs = window.getComputedStyle(ta);
    mirror.style.font = cs.font;
    mirror.style.padding = cs.padding;
    mirror.style.width = ta.clientWidth + "px";
    mirror.style.lineHeight = cs.lineHeight;
    mirror.style.letterSpacing = cs.letterSpacing;
    mirror.style.tabSize = cs.tabSize;
    mirror.style.whiteSpace = "pre-wrap";
    mirror.style.wordWrap = "break-word";
    mirror.style.boxSizing = cs.boxSizing;

    const result: typeof positions = [];
    for (const u of others) {
      const pos = Math.max(0, Math.min(u.position, text.length));
      const before = text.slice(0, pos) || "";
      // 末尾改行の見落とし対策
      const beforeSafe = before.endsWith("\n") ? before + "\u200b" : before;
      mirror.textContent = "";
      const beforeNode = document.createTextNode(beforeSafe);
      const marker = document.createElement("span");
      marker.textContent = "\u200b";
      const after = document.createTextNode(text.slice(pos));
      mirror.appendChild(beforeNode);
      mirror.appendChild(marker);
      mirror.appendChild(after);

      const taRect = ta.getBoundingClientRect();
      const mRect = mirror.getBoundingClientRect();
      const sRect = marker.getBoundingClientRect();
      const left = sRect.left - mRect.left - ta.scrollLeft;
      const top = sRect.top - mRect.top - ta.scrollTop;
      if (
        top >= -10 &&
        top <= taRect.height &&
        left >= -10 &&
        left <= taRect.width
      ) {
        result.push({
          id: u.name + ":" + u.updatedAt,
          name: u.name,
          color: u.color,
          left,
          top,
        });
      }
    }
    mirror.textContent = "";
    setPositions(result);
  }, [text, others, textareaRef, mirrorRef]);

  return positions;
}
