# 苏报墨宝 · 全栈 MVP 运行与国内云服务器部署指南

本仓库现已包含完整前后端（React 19 + Node.js Hono + PostgreSQL / PGlite + DeepSeek + AI 生图 + 中文 TTS 有声合成 + ZIP 成果打包）。

---

## 一、本机立刻启动体验（无需安装 Docker 或 PostgreSQL）

本机未设置 `DATABASE_URL` 时，后端会自动启用嵌入式 PostgreSQL（PGlite），数据持久保存在 `server/data/` 中。

1. 复制环境变量模板并填入你的 Key（不填也能完整体验本地持久化和免费中文 TTS）：
   ```bash
   cp .env.example .env
   ```
   在 `.env` 中填入：
   - `LLM_API_KEY`：你的 DeepSeek API Key（在 https://platform.deepseek.com 获取）
   - `IMAGE_API_KEY`：可选，阿里云百炼通义万相 Key（或把 `IMAGE_PROVIDER=openai` 配硅基流动 Flux Key）
   - `TTS_PROVIDER=edge`：默认免 Key，直接合成高质量中文神经语音 MP3

2. 构建并启动单端口全栈服务：
   ```bash
   npm run build:all
   npm start
   ```
   打开浏览器访问 `http://127.0.0.1:3001` 即可完整试用（也可开发态分两个终端跑 `npm run dev:server` 和 `npm run dev`）。

---

## 二、国内云服务器一键部署（阿里云 / 腾讯云 / 华为云）

推荐配置：任意 2核 2G 以上 Ubuntu / Debian 服务器（已安装 Docker 与 Docker Compose）。

### 1. 拉取代码并配置环境变量
```bash
git clone https://github.com/haining3140706-hue/subao-mobao-demo.git
cd subao-mobao-demo
cp .env.example .env
nano .env   # 填入 SESSION_SECRET、LLM_API_KEY、IMAGE_API_KEY 等
```

### 2. 一键拉起 PostgreSQL 16 + 全栈应用
```bash
docker compose up -d --build
```
查看状态与日志：
```bash
docker compose ps
docker compose logs -f app
```
确认健康检查返回正常：
```bash
curl http://127.0.0.1:3001/api/health
```

### 3. 绑定域名与 HTTPS（推荐 Caddy，自动申请免费证书）
在服务器安装 Caddy 后，写入 `/etc/caddy/Caddyfile`：
```caddyfile
your-domain.com {
    reverse_proxy 127.0.0.1:3001 {
        flush_interval -1
    }
}
```
> 注意：`flush_interval -1` 确保 DeepSeek 大纲流式 SSE 不被代理缓冲。启用 HTTPS 后把 `.env` 中的 `COOKIE_SECURE=true` 并执行 `docker compose restart app`。

---

## 三、数据备份说明

- 数据库卷：`pgdata`（PostgreSQL 16 全部用户、作品、稿件、章节、版本、审校记录）
- 媒体文件卷：`uploads`（上传原稿、生成的封面/插画、合成的章节 MP3）
- 导出 PostgreSQL 备份命令：
  ```bash
  docker compose exec postgres pg_dump -U subao subao_mobao > backup_$(date +%F).sql
  ```
