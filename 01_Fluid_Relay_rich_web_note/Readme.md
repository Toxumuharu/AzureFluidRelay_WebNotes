# 共同編集 Web ノート（Rich 版）

Azure Fluid Relay を使った、OneNote / Microsoft Loop 風の共同編集 Web ノートアプリです。
複数ユーザーが同じノートをリアルタイムで編集でき、他人のカーソル位置も表示されます。

> 学習用サンプル。永続化なし（Fluid Relay 側のセッションは残りますが、ノート一覧のインデックスはサーバーメモリに保持しているため、App Service 再起動でリセットされます）。

---

## 目次

1. [機能](#機能)
2. [アーキテクチャ](#アーキテクチャ)
3. [前提となる Azure リソース](#前提となる-azure-リソース)
4. [プロジェクト構造](#プロジェクト構造)
5. [ローカル開発](#ローカル開発)
6. [Azure へのデプロイ](#azure-へのデプロイ)
7. [使い方](#使い方)
8. [トラブルシューティング](#トラブルシューティング)
9. [更新版をデプロイする](#更新版をデプロイする)

---

## 機能

- 複数ノートに対応（左サイドバーで切り替え、新規作成、リネーム、削除）
- 全ユーザーで共有されるノート一覧
- リアルタイムなテキスト同期（`SharedString`）
- 編集中ユーザーの presence 表示（アバタースタック）
- 他ユーザーのカーソル位置を色付きキャレットで可視化
- Loop 風のモダン UI（パープルアクセント、ソフトな影、丸み）

---

## アーキテクチャ

```
[Browser]
   │  (1) GET /          → React 静的ファイル
   │  (2) GET /api/getFluidToken → JWT
   │  (3) WebSocket → Azure Fluid Relay（直接通信）
   ▼
[App Service (Linux Container)]
   ├─ Express
   │   ├─ 静的ファイル配信 (Vite build 成果物 = client/dist)
   │   ├─ GET  /api/config            → tenantId / endpoint
   │   ├─ GET  /api/getFluidToken     → Fluid 用 JWT
   │   ├─ GET  /api/indexContainerId  → インデックスコンテナ ID
   │   └─ POST /api/indexContainerId  → 初回登録
   │
   └─ 環境変数:
       FLUID_TENANT_ID
       FLUID_TENANT_KEY  ← Secret
       FLUID_ENDPOINT    例: https://eastasia.fluidrelay.azure.com
       WEBSITES_PORT     8080

[Azure Container Registry] ←── az acr build がイメージを push
[Azure Fluid Relay] ────── WebSocket リレー（このアプリ自体は触らない）
```

---

## 前提となる Azure リソース

このアプリを動かすには、次の Azure リソースが必要です。

| リソース | 用途 |
|---|---|
| **Azure Fluid Relay** | 共同編集のリアルタイム同期サーバー |
| **Azure App Service** (Linux, カスタムコンテナ対応) | アプリのホスティング |
| **Azure Container Registry (ACR)** | コンテナイメージの保存先 |

> **重要**: App Service Plan が **F1 (Free)** の場合、Linux カスタムコンテナは正式サポートされていないため、起動に時間がかかったり失敗したりすることがあります。確実に動かしたい場合は **B1 以上** を推奨します。

### 既存環境の例（本プロジェクトで使ったもの）

| リソース | SKU |
|---|---|
| Azure Fluid Relay | Basic |
| App Service Plan (Linux) | F1 (Free) ※学習用。安定動作には B1 以上を推奨 |
| Azure Container Registry | Basic |

---

## プロジェクト構造

```
01_Fluid_Relay_rich_web_note/
├── Dockerfile              # マルチステージビルド（client→server→runtime）
├── .dockerignore
├── 1要件定義書.md
├── Readme.md               # このファイル
├── client/                 # フロントエンド (React + Vite + TypeScript)
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx          # 画面全体（サイドバー＋エディタの統括）
│       ├── Sidebar.tsx      # ノート一覧
│       ├── Editor.tsx       # SharedString と textarea のブリッジ
│       ├── fluid.ts         # AzureClient／コンテナ生成・取得
│       ├── useNoteIndex.ts  # ノート一覧用 Hook（SharedMap）
│       ├── colors.ts        # ユーザー名 → 色
│       └── styles.css
└── server/                 # バックエンド (Node.js + Express)
    ├── package.json
    └── index.js             # JWT 発行・インデックス ID 保管・静的配信
```

---

## ローカル開発

### 必要なもの
- Node.js 20 以上
- 既存の Azure Fluid Relay リソース（テナント ID とプライマリキー）

### 手順

```pwsh
# 1. クライアントとサーバーの依存をインストール
cd client
npm install
cd ..\server
npm install

# 2. サーバーに環境変数を設定して起動（PowerShell）
cd ..\server
$env:FLUID_TENANT_ID  = "<your-fluid-tenant-id>"
$env:FLUID_TENANT_KEY = "<your-fluid-primary-key>"
$env:FLUID_ENDPOINT   = "https://eastasia.fluidrelay.azure.com"
$env:PORT             = "8080"
node index.js

# 3. 別ターミナルでクライアントを開発モード起動
cd ..\client
npm run dev
# → http://localhost:5173 でアクセス
```

`vite.config.ts` で `/api` は `http://localhost:8080` にプロキシ設定されているため、開発時はサーバーとクライアントを別ポートで動かせます。

### Fluid Relay のテナント情報を取得する

```pwsh
# テナント ID とエンドポイントを取得
az resource show --ids "/subscriptions/<SUB_ID>/resourceGroups/<RG>/providers/Microsoft.FluidRelay/fluidRelayServers/<NAME>" --query "properties" -o json

# プライマリキーを取得
az rest --method post --url "https://management.azure.com/subscriptions/<SUB_ID>/resourceGroups/<RG>/providers/Microsoft.FluidRelay/fluidRelayServers/<NAME>/listKeys?api-version=2022-06-01"
```

---

## Azure へのデプロイ

初回デプロイのフルフローです。サブスクリプション・リソースグループ・各種リソース名は環境に合わせて読み替えてください。

```pwsh
# === 変数設定 ===
$SUB    = "8b918c4c-f0bc-4c42-97bb-6a514a6b2752"
$RG     = "rg-fluidrelay-note"
$ACR    = "tomkawatafluidrelaynoteacr"
$APP    = "tomkawata-app-fluid-relay-note"
$FRS    = "tomkawata-fluid-relay-basic-140293847"
$IMAGE_TAG = "v1"

az account set --subscription $SUB
```

### 1. ACR を用意（既にあればスキップ）

```pwsh
az acr create -g $RG -n $ACR --sku Basic --location japaneast --admin-enabled true
```

### 2. コンテナイメージをビルド & プッシュ

`Dockerfile` があるディレクトリで実行します。ローカル Docker は不要、ACR 側でビルドされます。

```pwsh
cd 01_Fluid_Relay_rich_web_note
az acr build --registry $ACR --image "fluid-note:$IMAGE_TAG" .
```

### 3. Fluid Relay のキー取得

```pwsh
$KEYS = az rest --method post --url "https://management.azure.com/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.FluidRelay/fluidRelayServers/$FRS/listKeys?api-version=2022-06-01" | ConvertFrom-Json
$FLUID_KEY = $KEYS.key1

$RES = az resource show --ids "/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.FluidRelay/fluidRelayServers/$FRS" | ConvertFrom-Json
$FLUID_TENANT = $RES.properties.frsTenantId
$FLUID_ENDPOINT = $RES.properties.fluidRelayEndpoints.serviceEndpoints[0]
```

### 4. ACR の認証情報を取得

```pwsh
$CRED = az acr credential show -n $ACR | ConvertFrom-Json
$ACR_USER = $CRED.username
$ACR_PASS = $CRED.passwords[0].value
```

### 5. App Service の環境変数を設定

```pwsh
az webapp config appsettings set -g $RG -n $APP --settings `
  FLUID_TENANT_ID=$FLUID_TENANT `
  FLUID_TENANT_KEY=$FLUID_KEY `
  FLUID_ENDPOINT=$FLUID_ENDPOINT `
  WEBSITES_PORT=8080 `
  DOCKER_REGISTRY_SERVER_URL="https://$ACR.azurecr.io" `
  DOCKER_REGISTRY_SERVER_USERNAME=$ACR_USER `
  DOCKER_REGISTRY_SERVER_PASSWORD=$ACR_PASS
```

### 6. コンテナイメージを App Service に設定

```pwsh
az webapp config container set -g $RG -n $APP `
  --container-image-name "$ACR.azurecr.io/fluid-note:$IMAGE_TAG" `
  --container-registry-url "https://$ACR.azurecr.io" `
  --container-registry-user $ACR_USER `
  --container-registry-password $ACR_PASS
```

### 7. 再起動

```pwsh
az webapp restart -g $RG -n $APP
```

### 8. アクセス

```pwsh
$URL = (az webapp show -g $RG -n $APP --query defaultHostName -o tsv)
Write-Host "https://$URL"
```

---

## 使い方

1. ブラウザで App Service の URL（`https://<app-name>.azurewebsites.net`）を開く
2. 表示名を入力して **参加する** をクリック
3. 自動で「はじめてのノート」が作成される
4. 左サイドバーの **＋** ボタンで新しいノートを追加
5. ノート名はクリックで編集可能（インラインリネーム）
6. URL に `?note=<containerId>` が付くので、URL をシェアすると同じノートに参加できる
7. **別のブラウザ／別シークレットウィンドウ** で同じ URL を開き、別の表示名で参加すると、リアルタイム同期とカーソル表示が確認できる

---

## トラブルシューティング

### ページが開かない / 503 が出る

```pwsh
# ログをストリーム
az webapp log tail -g $RG -n $APP
```

よくある原因：
- **F1 プラン**: 初回コンテナ pull が長い、または失敗する。B1 以上にアップグレード推奨
- **イメージ pull 失敗**: `DOCKER_REGISTRY_SERVER_USERNAME/PASSWORD` が正しいか確認
- **WEBSITES_PORT 不一致**: サーバーは 8080 で待受、App Service にも `WEBSITES_PORT=8080` を設定

### 「接続失敗」と画面に表示される

サーバー側の環境変数が未設定 or 誤り。次を確認：

```pwsh
az webapp config appsettings list -g $RG -n $APP -o table
```

`FLUID_TENANT_ID` / `FLUID_TENANT_KEY` / `FLUID_ENDPOINT` の 3 つが正しい値で設定されているか確認します。値を変更したら `az webapp restart` を忘れずに。

### ノート一覧が他ユーザーと共有されない

ノート一覧は **インデックスコンテナの ID** をサーバーメモリで持っており、App Service の再起動／スケールイン・アウトでリセットされます。学習目的のためこれは仕様です。
本格運用するなら、この ID を Azure Storage / Cosmos DB などに永続化してください。

### App Service Plan を B1 にアップグレードしたい

```pwsh
# 既存プラン名を取得
$PLAN_ID = az webapp show -g $RG -n $APP --query appServicePlanId -o tsv
# B1 にスケール
az appservice plan update --ids $PLAN_ID --sku B1
```

---

## 更新版をデプロイする

コードを変更した後の流れ：

```pwsh
cd 01_Fluid_Relay_rich_web_note

# 新しいタグでビルド
$NEW_TAG = "v2"
az acr build --registry $ACR --image "fluid-note:$NEW_TAG" .

# App Service の参照イメージを更新
az webapp config container set -g $RG -n $APP `
  --container-image-name "$ACR.azurecr.io/fluid-note:$NEW_TAG"

az webapp restart -g $RG -n $APP
```

ブラウザのキャッシュが残ることがあるので、確認時は `Ctrl + Shift + R` でハードリロードしてください。

---

## 参考リンク

- [Azure Fluid Relay ドキュメント](https://learn.microsoft.com/azure/azure-fluid-relay/)
- [Fluid Framework ドキュメント](https://fluidframework.com/docs/)
- [`@fluidframework/azure-client`](https://www.npmjs.com/package/@fluidframework/azure-client)
- [`SharedString` (Fluid Sequence)](https://fluidframework.com/docs/data-structures/string/)
