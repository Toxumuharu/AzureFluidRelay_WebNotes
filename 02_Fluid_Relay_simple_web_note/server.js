// シンプル版 Fluid Relay Web ノート — バックエンド
// ノートは 1 つだけ。コンテナ ID をファイルに永続化して全員に同じものを返す。

const express = require("express");
const path = require("path");
const fs = require("fs");
const { generateToken } = require("@fluidframework/azure-service-utils");

const app = express();
app.use(express.json());
const port = process.env.PORT || 8080;

const TENANT_ID = process.env.FLUID_TENANT_ID;
const TENANT_KEY = process.env.FLUID_TENANT_KEY;
const ENDPOINT = process.env.FLUID_ENDPOINT;

const ID_FILE = path.join(__dirname, "note-id.json");
const readNoteId = () => {
    try { return JSON.parse(fs.readFileSync(ID_FILE, "utf8")).id || null; }
    catch { return null; }
};
const writeNoteId = (id) => fs.writeFileSync(ID_FILE, JSON.stringify({ id }));

app.get("/api/config", (_req, res) => {
    res.json({ tenantId: TENANT_ID, endpoint: ENDPOINT });
});

// ノート ID 取得 (無ければ null)
app.get("/api/noteId", (_req, res) => {
    res.json({ id: readNoteId() });
});

// ノート ID 登録 (先勝ち)
app.post("/api/noteId", (req, res) => {
    const existing = readNoteId();
    if (existing) return res.json({ id: existing });
    const id = String(req.body?.id || "");
    if (!id) return res.status(400).json({ error: "id required" });
    writeNoteId(id);
    res.json({ id });
});

app.get("/api/getFluidToken", (req, res) => {
    const documentId = req.query.documentId || undefined;
    const token = generateToken(
        TENANT_ID,
        TENANT_KEY,
        ["doc:read", "doc:write", "summary:write"],
        documentId,
        { id: "anon", name: "Anonymous" }
    );
    res.json({ token });
});

app.use(express.static(path.join(__dirname, "public")));

app.listen(port, () => console.log(`Simple Fluid Note on ${port}`));
