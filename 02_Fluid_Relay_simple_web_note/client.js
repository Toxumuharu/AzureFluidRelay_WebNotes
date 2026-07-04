// ============================================================================
// クライアント本体 (esbuild で public/bundle.js にバンドル)
// ============================================================================

import { AzureClient } from "@fluidframework/azure-client";
import { SharedString } from "@fluidframework/sequence/legacy";

// ----------------------------------------------------------------------------
// エラー表示: 例外を画面下部の <pre id="err"> に追記する
// ----------------------------------------------------------------------------
const errorPanel = document.getElementById("err");
const showError = (e) => {
    errorPanel.textContent += (e?.stack || e?.message || e) + "\n";
    console.error(e);
};
window.addEventListener("error", (e) => showError(e.error || e.message));
window.addEventListener("unhandledrejection", (e) => showError(e.reason));

try {
    const textarea = document.getElementById("t");

    // ------------------------------------------------------------------------
    // 【初期化】 Fluid Relay に接続し、共有 SharedString を取得する
    // ------------------------------------------------------------------------
    const config = await (await fetch("/api/config")).json();

    const fetchToken = async (_tenantId, documentId) => {
        const url = "/api/getFluidToken" + (documentId ? "?documentId=" + documentId : "");
        const { token } = await (await fetch(url)).json();
        return { jwt: token };
    };

    const fluidClient = new AzureClient({
        connection: {
            type: "remote",
            tenantId: config.tenantId,
            endpoint: config.endpoint,
            tokenProvider: { fetchOrdererToken: fetchToken, fetchStorageToken: fetchToken },
        },
    });

    const containerSchema = { initialObjects: { text: SharedString } };

    // サーバから noteId を取得し、無ければ新規作成して登録する (First-Writer-Wins)
    let { id: noteId } = await (await fetch("/api/noteId")).json();
    let container;
    if (noteId) {
        ({ container } = await fluidClient.getContainer(noteId, containerSchema, "2"));
    } else {
        ({ container } = await fluidClient.createContainer(containerSchema, "2"));
        const newNoteId = await container.attach();
        const registered = await (await fetch("/api/noteId", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: newNoteId }),
        })).json();
        if (registered.id !== newNoteId) {
            container.dispose();
            ({ container } = await fluidClient.getContainer(registered.id, containerSchema, "2"));
        }
    }
    const sharedText = container.initialObjects.text;

    // ------------------------------------------------------------------------
    // 【IME 制御】 日本語変換中はローカル⇔リモート双方の反映を凍結する
    // ------------------------------------------------------------------------
    let isComposing = false;
    textarea.addEventListener("compositionstart", () => { isComposing = true; });
    textarea.addEventListener("compositionend", () => { isComposing = false; sendLocalChanges(); });

    // ------------------------------------------------------------------------
    // 【リモート→画面】 SharedString の変更を textarea に反映する
    // ------------------------------------------------------------------------
    const renderRemoteChanges = () => {
        if (isComposing) return;
        if (textarea.value !== sharedText.getText()) {
            const cursorPos = textarea.selectionStart;
            textarea.value = sharedText.getText();
            textarea.setSelectionRange(cursorPos, cursorPos);
        }
    };
    sharedText.on("sequenceDelta", renderRemoteChanges);
    renderRemoteChanges();

    // ------------------------------------------------------------------------
    // 【画面→リモート】 ユーザー入力を差分検出して SharedString に反映する
    // ------------------------------------------------------------------------
    const sendLocalChanges = () => {
        const oldText = sharedText.getText();
        const newText = textarea.value;
        if (oldText === newText) return;

        let start = 0;
        while (start < Math.min(oldText.length, newText.length) && oldText[start] === newText[start]) start++;

        let oldEnd = oldText.length;
        let newEnd = newText.length;
        while (oldEnd > start && newEnd > start && oldText[oldEnd - 1] === newText[newEnd - 1]) {
            oldEnd--;
            newEnd--;
        }

        const inserted = newText.slice(start, newEnd);
        const removedLength = oldEnd - start;
        if (removedLength > 0 && inserted) sharedText.replaceText(start, oldEnd, inserted);
        else if (removedLength > 0) sharedText.removeText(start, oldEnd);
        else if (inserted) sharedText.insertText(start, inserted);
    };
    textarea.addEventListener("input", () => { if (!isComposing) sendLocalChanges(); });

    textarea.disabled = false;
} catch (e) { showError(e); }
