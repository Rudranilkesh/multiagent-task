# Agentra

One workspace. Many agents.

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
