# AccountInvitation

Shared `ACCOUNT_ONLY` invitation form for the login and OAuth callback pages. It submits a manually entered invitation and confirms acceptance without creating an enterprise session.

| Prop | Behavior |
| --- | --- |
| `initialToken` | Optionally prefills the password-style invitation field from an in-memory route handoff. It is not persisted in browser storage or included in a return URL. |
| `onAccept` | Accepts a trimmed invitation token with the current page's restricted account credential. If omitted, the form shows that invitation acceptance is unavailable. |
| `onAccepted` | Releases the page's restricted credential after the service returns `ACCEPTED`. |
| `onReturn` | Leaves the restricted flow and returns to login. |

Render the component only while the credential belongs to the current authentication flow. For example, a login page can return to its credential form via `onReturn`, while a callback page can replace its URL with `/login`. Page-level tests cover both uses.
