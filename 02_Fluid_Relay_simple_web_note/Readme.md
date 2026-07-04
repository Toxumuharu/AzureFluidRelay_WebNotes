# Fluid Relay シンプル Web ノート

Azure Fluid Relay の最小学習サンプル。**ノートは 1 つだけ**で、ページを開いた全員が同じノートを共同編集します。

![動作サンプル](data/sample_gif.gif)

## ローカル実行

**前提:**

- **Azure Fluid Relay サーバー** が作成済みであること (Basic SKU で OK)
  - 作成例: `az fluid-relay server create -g <your-resource-group> -n <your-fluid-relay-server> -l <your-region> --sku basic`

```pwsh
cd 02_Fluid_Relay_simple_web_note
npm install
npm run build   # client.js → public/bundle.js

$env:FLUID_TENANT_ID  = "<tenantId>"
$env:FLUID_TENANT_KEY = "<primaryKey>"
$env:FLUID_ENDPOINT   = "https://<your-region>.fluidrelay.azure.com"

npm start
# http://localhost:8080
```

`client.js` を編集したら `npm run build` を再実行してください。ノートをリセットしたいときは `note-id.json` を削除します。

### 3 つの環境変数の取得方法

`<your-resource-group>` / `<your-fluid-relay-server>` / `<your-region>` をご自身の Fluid Relay リソースに合わせて置き換えてください。

```pwsh
# FLUID_TENANT_ID  ... Fluid Relay サーバーの frsTenantId
az fluid-relay server show `
    -g <your-resource-group> --name <your-fluid-relay-server> `
    --query frsTenantId -o tsv

# FLUID_TENANT_KEY ... Fluid Relay サーバーの primary key (key1)
az fluid-relay server list-key `
    -g <your-resource-group> --server-name <your-fluid-relay-server> `
    --query key1 -o tsv

# FLUID_ENDPOINT   ... 固定書式: https://<your-region>.fluidrelay.azure.com
#                     (Portal の「概要 > Orderer エンドポイント」と同じ値)
# リージョンが不明な場合は下記で確認:
az fluid-relay server show `
    -g <your-resource-group> --name <your-fluid-relay-server> `
    --query location -o tsv
```

## Azure へのデプロイ (App Service + ACR)

**前提:**

- **Azure Fluid Relay サーバー** が作成済みであること (Basic SKU で OK)
  - 作成例: `az fluid-relay server create -g <your-resource-group> -n <your-fluid-relay-server> -l <your-region> --sku basic`
  - 上記「ローカル実行」で使用したものをそのまま流用しても構いません
- **Azure Container Registry (ACR)** が作成済み / admin 有効
  - 作成例: `az acr create -g <your-resource-group> -n <your-acr-name> --sku Basic --admin-enabled true`
- **App Service プラン + Linux Web App** が作成済み (コンテナ対応)
  - 例: `az appservice plan create -g <your-resource-group> -n <your-app-service-plan> --is-linux --sku F1`
  - `az webapp create -g <your-resource-group> -p <your-app-service-plan> -n <your-webapp-name> -i mcr.microsoft.com/appsvc/staticsite:latest`  
    (イメージは下記手順で上書きされるので代わりのプレースホルダー)

```pwsh
$RG       = "<your-resource-group>"          # Web App / ACR を置くリソースグループ
$ACR      = "<your-acr-name>"                # Azure Container Registry 名 (グローバル一意)
$APP      = "<your-webapp-name>"             # App Service の Web App 名 (グローバル一意)
$PLAN     = "<your-app-service-plan>"        # 既存 Web App 利用時は不要
$FRS_NAME = "<your-fluid-relay-server>"      # Fluid Relay サーバー名
$FRS_RG   = "<your-fluid-relay-rg>"          # Fluid Relay のリソースグループ ($RG と同じでも可)
$REGION   = "<your-region>"                  # Fluid Relay のリージョン (例: eastasia, westus2)

# 1) Docker ビルド & ACR プッシュ (Dockerfile 内で esbuild も走る)
az acr build -r $ACR -t fluid-note-simple:v3 .

# 2) Fluid Relay 認証情報
$TENANT_ID  = (az fluid-relay server show -g $FRS_RG --name $FRS_NAME -o json | ConvertFrom-Json).frsTenantId
$TENANT_KEY = (az fluid-relay server list-key -g $FRS_RG --server-name $FRS_NAME -o json | ConvertFrom-Json).key1
$acrCreds   = az acr credential show -n $ACR -o json | ConvertFrom-Json

# 3) Web App を新規作成する場合 (既存ならスキップ可)
# az webapp create -g $RG -p $PLAN -n $APP -i "$ACR.azurecr.io/fluid-note-simple:v3"

# 4) Web App にコンテナ設定
az webapp config container set -g $RG -n $APP `
    --container-image-name "$ACR.azurecr.io/fluid-note-simple:v3" `
    --container-registry-url "https://$ACR.azurecr.io" `
    --container-registry-user $acrCreds.username `
    --container-registry-password $acrCreds.passwords[0].value

# 5) アプリ設定 (環境変数)
az webapp config appsettings set -g $RG -n $APP --settings `
    WEBSITES_PORT=8080 `
    FLUID_TENANT_ID=$TENANT_ID `
    FLUID_TENANT_KEY=$TENANT_KEY `
    FLUID_ENDPOINT="https://$REGION.fluidrelay.azure.com"

az webapp restart -g $RG -n $APP
```

> App Service のファイルシステムは永続化されるため `note-id.json` も保持されます。コンテナを作り直しても同じノートに戻ります。

### コード更新時の再デプロイ

上記「Azure へのデプロイ」で定義した `$RG` / `$ACR` / `$APP` をそのまま使います。タグ (`v4` 部分) はリリースごとにインクリメントしてください。

```pwsh
$TAG = "v4"

az acr build -r $ACR -t "fluid-note-simple:$TAG" .
az webapp config container set -g $RG -n $APP `
    --container-image-name "$ACR.azurecr.io/fluid-note-simple:$TAG"
az webapp restart -g $RG -n $APP
```

### トラブルシュート

- 画面上部に赤字でエラーが出る → `client.js` の例外。Ctrl+Shift+I (DevTools) の Console と併せて確認
- ページが真っ白 → `az webapp log tail -g $RG -n $APP` でサーバログ確認

## 構成

本体ソースは **`server.js` と `client.js` の 2 ファイル**だけ。Docker ビルド時に esbuild が `client.js` を 1 個の `bundle.js` に固めます。

| ファイル | 役割 |
| --- | --- |
| `server.js` | Express。設定/トークン発行 + 唯一のノート ID を `note-id.json` に永続化 |
| `client.js` | Fluid SDK を使うクライアントロジック (textarea ↔ SharedString) |
| `public/index.html` | 空の textarea と `<script src="/bundle.js">` のみ (極小) |
| `Dockerfile` | 2 段ビルド: esbuild でバンドル → ランタイムイメージ |
| `package.json` | `express`、`@fluidframework/*`、`esbuild` (dev) |

> **なぜビルドが必要？** Fluid Framework v2 は内部で複雑な相互参照を持ち、esm.sh などの CDN では `SyntaxError: Detected cycle while resolving name 'TreeStatus'` を起こします。1 度バンドルしてしまえば解決します。

## 動作の流れ

1. ブラウザがロード → `/api/config` で接続情報を取得
2. `/api/noteId` で唯一のノート ID を取得
   - 無ければクライアントが `createContainer` → `attach()` → `POST /api/noteId` で登録
   - 競合 (先に他人が登録していた) 時はそちらの ID に切り替え
3. `SharedString` を textarea に双方向バインド
4. 同じ URL を別ブラウザで開けば即同期

サーバが保持するのは「ノート ID 1 件」だけです。
