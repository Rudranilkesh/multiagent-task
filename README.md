# Orqestra

Many agents. One command.

## Clerk authentication

Run npm ci in this directory and in client. Set MONGO_URI, CLIENT_URL (normally http://localhost:5173), CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY in the server .env. Set VITE_CLERK_PUBLISHABLE_KEY from the same Clerk instance and VITE_API_BASE_URL in client/.env. Keep the secret on the server.

Start Express with npm start and Vite with npm run dev in client. Use /login or /signup. Clerk manages verification, active sessions, profile changes and sign-out. The Axios client requests a current session token for API calls. GET /api/auth/me refreshes the local profile.

Legacy JWT cookies no longer work. Existing users should register or sign in through Clerk with their original email. A verified primary email can claim an unlinked record once, preserving its MongoDB ID and related resources. Later lookups use the Clerk ID. Existing hashes are retained privately and never used to sign in. Sign out before changing accounts.
