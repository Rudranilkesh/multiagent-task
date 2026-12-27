# Agentra

One workspace. Many agents.

## Watch Agentra in 30 seconds

See how to create a research bot, choose its tools, assign a task, and trace the answer back to its source.

<a href="docs/demo/Agentra-Launch.mp4">
  <img src="docs/demo/poster.webp" width="360" alt="Open the Agentra launch video (30 seconds)">
</a>

[Open the MP4](docs/demo/Agentra-Launch.mp4) · [Watch on LinkedIn](https://www.linkedin.com/feed/update/urn:li:ugcPost:7542959694827429888) · [Try Agentra](https://agentra-rosy.vercel.app)

## Clerk authentication

Run npm ci in this directory and in client. Set MONGO_URI, CLIENT_URL (normally http://localhost:5173), CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY in the server .env. Set VITE_CLERK_PUBLISHABLE_KEY from the same Clerk instance and VITE_API_BASE_URL in client/.env. Keep the secret on the server.

Start Express with npm start and Vite with npm run dev in client. Use /login or /signup. Clerk manages verification, active sessions, profile changes and sign-out. The Axios client requests a current session token for API calls. GET /api/auth/me refreshes the local profile.

Legacy JWT cookies no longer work. Existing users should register or sign in through Clerk with their original email. A verified primary email can claim an unlinked record once, preserving its MongoDB ID and related resources. Later lookups use the Clerk ID. Existing hashes are retained privately and never used to sign in. Sign out before changing accounts.

## Local performance and access controls

Run `docker compose up -d --wait redis` in the server directory and set `REDIS_URL=redis://127.0.0.1:6389` in the server environment. Without Redis the API queries MongoDB directly. Only account-scoped bot names, IDs and avatars are cached, for 30 seconds. Bot creation and deletion invalidate the cache. Keep Redis private and use an authenticated TLS endpoint in production.

Bot, task and file lists accept page, limit (1?50, default 12), and q (up to 80 characters). Tasks also support status and files support format. The response includes pagination metadata. The bot picker uses /api/bots/options for the lightweight list. The dashboard batches related bot lookups. Compression negotiates Brotli or gzip for compressible API responses from 1 KB. Configure static file compression at the frontend host.

Members can work with their own data. Viewers can read their own data and download files. An operator with database access can run `npm run role -- user_EXAMPLE viewer` or use member to restore access. Sign in once before assigning a role. Refresh the browser after changing roles. The API checks the current role on every write.

Limits are 240 requests per IP and 30 writes per user per minute, per server process. Configure the trusted proxy boundary for the actual deployment before enabling forwarded client addresses. Clerk owns passwords and cookies. Use live Clerk credentials and an HTTPS client origin in production. Only publishable configuration belongs in Vite. The server requires Clerk bearer tokens on writes.

Run `npm test` for API regression tests. In client, run `npm run avatars` after editing source PNGs and `npm run build` for production.

## Deployment and rollback

Use a MongoDB replica set for atomic task file publication and chat writes. Redis keys include the bots collection UUID. Without collection metadata access the API bypasses Redis. Use separate Redis instances for cloned databases that preserve collection UUIDs.

1. Pause writes and task submissions at ingress. Drain active runs, then stop all old API instances and workers, including background processes with database access. Verify none remain before enabling retries or cancellation on the new version.
2. Upgrade every API instance before releasing the client. Test viewer writes for HTTP 403 on each instance and verify cancellation survives a late completion. Only then reopen writes and assign viewer roles. Refresh cached clients.
3. For rollback, pause writes again and drain workers. Restore the compatible client first. Keep writes blocked on any version lacking role checks or run fencing until equivalent enforcement is restored. Stored viewer roles alone cannot protect writes through an old API.
