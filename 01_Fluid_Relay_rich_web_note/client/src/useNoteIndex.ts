import { useEffect, useState } from "react";
import type { AzureClient } from "@fluidframework/azure-client";
import type { SharedMap } from "@fluidframework/map/legacy";
import { createNoteContainer, getOrCreateIndexContainer } from "./fluid";

export type NoteEntry = {
  id: string;
  name: string;
  createdAt: number;
};

export type NoteIndex = {
  notes: NoteEntry[];
  ready: boolean;
  createNote: (name?: string) => Promise<string>;
  renameNote: (id: string, name: string) => void;
  deleteNote: (id: string) => void;
};

export function useNoteIndex(client: AzureClient | null): NoteIndex {
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [map, setMap] = useState<SharedMap | null>(null);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    (async () => {
      const { container } = await getOrCreateIndexContainer(client);
      if (cancelled) return;
      const notesMap = container.initialObjects.notes as unknown as SharedMap;
      setMap(notesMap);

      const refresh = () => {
        const list: NoteEntry[] = [];
        notesMap.forEach((value: unknown, key: string) => {
          const v = value as { name?: string; createdAt?: number };
          list.push({
            id: key,
            name: v?.name || "無題のノート",
            createdAt: v?.createdAt || 0,
          });
        });
        list.sort((a, b) => a.createdAt - b.createdAt);
        setNotes(list);
      };
      notesMap.on("valueChanged", refresh);
      refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  const createNote = async (name?: string): Promise<string> => {
    if (!client || !map) throw new Error("not_ready");
    const id = await createNoteContainer(client);
    map.set(id, {
      name: name || `新しいノート`,
      createdAt: Date.now(),
    });
    return id;
  };

  const renameNote = (id: string, name: string) => {
    if (!map) return;
    const cur = map.get(id) as { name?: string; createdAt?: number } | undefined;
    map.set(id, { name: name.trim() || "無題のノート", createdAt: cur?.createdAt || Date.now() });
  };

  const deleteNote = (id: string) => {
    if (!map) return;
    map.delete(id);
  };

  return { notes, ready: !!map, createNote, renameNote, deleteNote };
}
