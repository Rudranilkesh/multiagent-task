# multiagent-task

## Registration

Configure `JWT_SECRET` and a mail relay using `AUTH_EMAIL_RELAY_URL` and `AUTH_EMAIL_RELAY_TOKEN`. The server sends a bearer-authenticated POST with JSON fields `email` and `verificationToken`. The relay must deliver the token only to that email address and return a 2xx status when it accepts the message. Use an HTTPS relay URL in production.

1. POST `name`, `email`, and `password` to `/api/auth/register`. HTTP 202 prompts the caller to check their email.
2. Repeat the POST with the `verificationToken` from the email within 15 minutes. Successful registration returns the user and session token and sets the auth cookie. A duplicate email returns HTTP 409 after verification.
