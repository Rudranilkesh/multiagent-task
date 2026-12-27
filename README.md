# Agentra

**One workspace. Many agents.**

Build an AI agent, give it a task, and see how it reached its answer. Agentra shows the searches, page visits, and tool calls behind each run so you can check sources and reuse the results.

[Try Agentra](https://agentra-rosy.vercel.app) · [Watch with sound](https://www.linkedin.com/feed/update/urn:li:ugcPost:7542959694827429888) · [Download MP4](https://raw.githubusercontent.com/Rudranilkesh/multiagent-task/main/docs/demo/Agentra-Launch.mp4) · [Run locally](#run-locally)

<p align="center">
  <a href="https://www.linkedin.com/feed/update/urn:li:ugcPost:7542959694827429888">
    <img src="docs/demo/preview.gif" width="400" height="500" alt="Agentra demo showing bot setup, task instructions, web search, and a completed answer with a source">
  </a>
</p>

<p align="center"><em>30-second silent loop · Select the preview to watch with sound on LinkedIn.</em></p>

## Try your first research task

1. [Sign in](https://agentra-rosy.vercel.app/login) and select **Create Bot** on the dashboard.
2. Pick **Research Bot**, review its instructions, and enable **Web Search** and **Report Generation**. Select **Create Bot** to save it.
3. In **Quick Task**, choose your new bot and enter a prompt like this one.

   > Compare three open-source project management tools. For each one, list its license, a standout feature, and an official source URL. Save the comparison as a CSV.

4. Select **Run Task**. Open the task in **Tasks** to follow the execution timeline and check the sources in the result.
5. Open **Files & Reports** to download the CSV if the bot generated one. You can also chat with a bot from **My Bots**.

## How it works

| Component | Responsibility |
| --- | --- |
| [React client](client/src/pages) | Vite and Tailwind CSS power the bot builder, chat, task dashboard, and file browser. |
| [Express API](server.js) | Verifies Clerk sessions and routes requests to the signed-in user's workspace. |
| [Agent engine](services/agentEngine.js) | Uses the AI SDK and OpenRouter to interpret instructions and select enabled tools. |
| [Browser service](services/browserService.js) | Uses Browserbase for search and Stagehand for cloud browser navigation and text extraction. |
| [Tools](services/toolRegistry.js) | Connects agents to web search, approved API requests, report creation, and image generation. |
| [Storage](models) | MongoDB stores bots, tasks, conversations, and files. Redis optionally caches bot summaries. |

## Run locally

Use Node.js 22.12+ or a newer compatible LTS release, npm, a MongoDB replica set (such as Atlas), and a Clerk development instance. AI tasks also need an OpenRouter key and a model that supports tool calls.

### 1. Install the API and client

```sh
git clone https://github.com/Rudranilkesh/multiagent-task.git
cd multiagent-task
npm ci
npm ci --prefix client
```

### 2. Configure the two environments

Create `.env` in the repository root. Replace the placeholders with your own values. Keep secret keys out of the client and version control.

```dotenv
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=<mongodb-connection-string>
CLERK_PUBLISHABLE_KEY=<clerk-publishable-key>
CLERK_SECRET_KEY=<clerk-secret-key>
OPENROUTER_API_KEY=<openrouter-api-key>
OPENROUTER_MODEL_NAME=<provider/model-id>
```

Create `client/.env` with the **same Clerk publishable key**. The browser can read every `VITE_` value.

```dotenv
VITE_API_BASE_URL=http://localhost:5000
VITE_CLERK_PUBLISHABLE_KEY=<clerk-publishable-key>
```

Add the following settings to the root `.env` for the features you plan to use.

| Feature | Settings |
| --- | --- |
| Web search | Set `BROWSERBASE_API_KEY` for the research example above. |
| Browser navigation | Set the Browserbase key, `BROWSERBASE_PROJECT_ID`, and `BROWSERBASE_PUBLIC_EGRESS_PROXY`. The proxy must restrict connections to public destinations. Navigation is disabled without it. |
| Image generation | Set `OPENROUTER_IMAGE_MODEL` to a supported image model. |
| Bot summary cache | Run `docker compose up -d --wait redis` and set `REDIS_URL=redis://127.0.0.1:6389`. Without Redis, the API reads from MongoDB. |

### 3. Start both processes

From the repository root, run `npm start` in one terminal and `npm run dev --prefix client` in another.

- Open [localhost:5173](http://localhost:5173) and sign up or sign in.
- Check [GET /api/health](http://localhost:5000/api/health). A running server returns `{"status":"ok","service":"agentra-api"}`. This probe does not test external providers.
- If sign-in succeeds but the dashboard fails to load, check that `CLIENT_URL` matches the browser origin exactly, including the port. Restart both processes after changing environment files.

## Development checks

| Command from the repository root | Purpose |
| --- | --- |
| `npm test` | Run API regression tests. |
| `npm run build --prefix client` | Build the production frontend. |
| `npm run avatars --prefix client` | Regenerate WebP avatars after changing source PNGs. |

<details>
<summary><strong>API access, caching, and account migration</strong></summary>

The client sends Clerk bearer tokens. `GET /api/auth/me` refreshes the local profile. Legacy JWT cookies no longer work. A verified email can claim an unlinked legacy record once, preserving its MongoDB ID and related data. Later lookups use the Clerk ID. Legacy password hashes remain private and are never used for sign-in. Sign out before changing accounts.

Members can modify their own data. Viewers can read their own data and download files. After the user signs in once, an operator with database access can run `npm run role -- user_EXAMPLE viewer` or use `member` to restore access. Refresh the browser to update the controls.

Bot, task, and file lists accept `page`, `limit` (1–50), and `q`. Tasks also accept `status` and files accept `format`. Filtered or paginated requests default to 12 items. Requests without query parameters retain the legacy full list. The task picker uses `/api/bots/options`.

The API limits requests to 240 per IP and writes to 30 per user each minute per process. Configure trusted proxies before enabling forwarded addresses. Responses of at least 1 KB can use Brotli or gzip. Configure static asset compression on the frontend host.

Redis caches account-scoped bot IDs, names, and avatars for 30 seconds. Creating or deleting a bot invalidates the cache. Keep Redis private and use TLS in production.

</details>

<details>
<summary><strong>Deployment and rollback</strong></summary>

Use HTTPS for the frontend origin and live Clerk credentials in production. Set the deployed API origin in the client before building it. Keep the client and API on compatible versions.

Use a MongoDB replica set for atomic task file publication and chat writes. Redis keys include the bots collection UUID. Without collection metadata access the API bypasses Redis. Use separate Redis instances for cloned databases that preserve collection UUIDs.

1. Pause writes and task submissions at ingress. Drain active runs, then stop all old API instances and workers, including background processes with database access. Verify none remain before enabling retries or cancellation on the new version.
2. Upgrade every API instance before releasing the client. Test viewer writes for HTTP 403 on each instance and verify cancellation survives a late completion. Only then reopen writes and assign viewer roles. Refresh cached clients.
3. For rollback, pause writes again and drain workers. Restore the compatible client first. Keep writes blocked on any version lacking role checks or run fencing until equivalent enforcement is restored. Stored viewer roles alone cannot protect writes through an old API.

</details>
