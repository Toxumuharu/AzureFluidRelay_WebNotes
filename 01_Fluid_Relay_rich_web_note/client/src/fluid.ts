import {
  AzureClient,
  type AzureClientProps,
  type AzureContainerServices,
  type ITokenProvider,
  type ITokenResponse,
} from "@fluidframework/azure-client";
import type { ContainerSchema, IFluidContainer } from "fluid-framework";
import { SharedMap } from "@fluidframework/map/legacy";
import { SharedString } from "@fluidframework/sequence/legacy";

export const noteSchema = {
  initialObjects: {
    text: SharedString,
    presence: SharedMap,
  },
} as unknown as ContainerSchema;

export const indexSchema = {
  initialObjects: {
    notes: SharedMap,
  },
} as unknown as ContainerSchema;

export type NoteContainer = IFluidContainer<typeof noteSchema>;
export type IndexContainer = IFluidContainer<typeof indexSchema>;

class BackendTokenProvider implements ITokenProvider {
  constructor(private readonly userId: string, private readonly userName: string) {}

  private async fetchToken(documentId: string | undefined): Promise<ITokenResponse> {
    const url = new URL("/api/getFluidToken", window.location.origin);
    if (documentId) url.searchParams.set("documentId", documentId);
    url.searchParams.set("userId", this.userId);
    url.searchParams.set("userName", this.userName);
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`token fetch failed: ${res.status}`);
    const { token } = await res.json();
    return { jwt: token };
  }

  fetchOrdererToken(_tenantId: string, documentId?: string): Promise<ITokenResponse> {
    return this.fetchToken(documentId);
  }

  fetchStorageToken(_tenantId: string, documentId: string): Promise<ITokenResponse> {
    return this.fetchToken(documentId);
  }
}

let cached: { client: AzureClient; userId: string } | undefined;

async function loadConfig(): Promise<{ tenantId: string; endpoint: string }> {
  const res = await fetch("/api/config");
  if (!res.ok) throw new Error("config fetch failed");
  return res.json();
}

export async function getClient(userId: string, userName: string): Promise<AzureClient> {
  if (cached && cached.userId === userId) return cached.client;
  const cfg = await loadConfig();
  const props: AzureClientProps = {
    connection: {
      type: "remote",
      tenantId: cfg.tenantId,
      tokenProvider: new BackendTokenProvider(userId, userName),
      endpoint: cfg.endpoint,
    },
  };
  const client = new AzureClient(props);
  cached = { client, userId };
  return client;
}

export async function openNoteContainer(
  client: AzureClient,
  containerId: string
): Promise<{ container: NoteContainer; services: AzureContainerServices }> {
  const result = await client.getContainer(containerId, noteSchema, "2");
  return result as unknown as {
    container: NoteContainer;
    services: AzureContainerServices;
  };
}

export async function createNoteContainer(client: AzureClient): Promise<string> {
  const created = await client.createContainer(noteSchema, "2");
  const id = await created.container.attach();
  return id;
}

export async function getOrCreateIndexContainer(
  client: AzureClient
): Promise<{ container: IndexContainer; services: AzureContainerServices }> {
  const r = await fetch("/api/indexContainerId");
  if (r.ok) {
    const { id } = await r.json();
    const result = await client.getContainer(id, indexSchema, "2");
    return result as unknown as {
      container: IndexContainer;
      services: AzureContainerServices;
    };
  }
  const created = await client.createContainer(indexSchema, "2");
  const myId = await created.container.attach();
  const saveR = await fetch("/api/indexContainerId", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: myId }),
  });
  if (!saveR.ok) throw new Error("failed to register index container");
  const { id: actualId } = await saveR.json();
  if (actualId === myId) {
    return created as unknown as {
      container: IndexContainer;
      services: AzureContainerServices;
    };
  }
  try { (created.container as unknown as { dispose: () => void }).dispose(); } catch {}
  const result = await client.getContainer(actualId, indexSchema, "2");
  return result as unknown as {
    container: IndexContainer;
    services: AzureContainerServices;
  };
}
