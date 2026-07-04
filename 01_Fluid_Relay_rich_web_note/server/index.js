const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { generateToken } = require("@fluidframework/azure-service-utils");

const PORT = process.env.PORT || 8080;
const TENANT_ID = process.env.FLUID_TENANT_ID;
const TENANT_KEY = process.env.FLUID_TENANT_KEY;
const ENDPOINT = process.env.FLUID_ENDPOINT;

if (!TENANT_ID || !TENANT_KEY || !ENDPOINT) {
  console.warn(
    "[warn] FLUID_TENANT_ID / FLUID_TENANT_KEY / FLUID_ENDPOINT が未設定です。"
  );
}

const app = express();
app.use(express.json());

// 全ユーザーで共有するノートインデックス用 Fluid コンテナ ID。
// プロセスメモリにのみ保持（App Service 再起動でリセット）。
let indexContainerId = null;

app.get("/api/config", (_req, res) => {
  res.json({
    tenantId: TENANT_ID,
    endpoint: ENDPOINT,
  });
});

app.get("/api/indexContainerId", (_req, res) => {
  if (indexContainerId) {
    res.json({ id: indexContainerId });
  } else {
    res.status(404).json({ error: "not_initialized" });
  }
});

app.post("/api/indexContainerId", (req, res) => {
  const id = req.body && req.body.id;
  if (!indexContainerId && typeof id === "string" && id.length > 0) {
    indexContainerId = id;
    console.log("[server] index container registered:", id);
  }
  if (indexContainerId) {
    res.json({ id: indexContainerId });
  } else {
    res.status(400).json({ error: "missing_id" });
  }
});

app.get("/api/getFluidToken", (req, res) => {
  try {
    const documentId = req.query.documentId || undefined;
    const userId = req.query.userId || crypto.randomUUID();
    const userName = req.query.userName || "anonymous";

    const token = generateToken(
      TENANT_ID,
      TENANT_KEY,
      ["doc:read", "doc:write", "summary:write"],
      documentId,
      { id: userId, name: userName }
    );
    res.json({ token });
  } catch (err) {
    console.error("token error:", err);
    res.status(500).json({ error: String(err) });
  }
});

const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));
app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, () => {
  console.log(`[server] listening on :${PORT}`);
});
