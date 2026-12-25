# 4. Sign in on a one-time local page

Date: 2026-12-24 · Status: accepted

## Context

The cart, orders and addresses need a login by phone number and SMS code. These must not go through the chat. The Edostavka server opens a separate Chrome or Edge window with the store's site. The Green server began the same way and gave it up: the site has no sign-in page of its own, the form had to be opened by a button, and the window with an empty profile was awkward to use.

## Decision

Take the page from the Green server. `login` starts a small web server on `127.0.0.1` and opens its page in the user's usual browser. The user types the number and the code there. The server passes them to Gippo and keeps only the token, in `~/.gippo-market-mcp/token`.

## Why

- The model never sees the number, the code or the token.
- It works in any browser, with no separate profile and no browser to control.

Rejected: a separate browser window, for the reasons above, and asking for the code in the chat, because it would get into the context of the model.

The page is protected from other pages: it has a random address, accepts only its own `Host` and only JSON, and lives for 10 minutes. The token is saved only after the site accepts it.

## Consequences

- The user has to trust this project with the number and the code while they pass through it. The page says that it is unofficial and where the data goes.
- The page is our own code. If Gippo changes its login or adds a captcha, signing in breaks until it is rewritten.
- Only Belarusian mobile numbers are accepted.
- Anyone who can read the token file can use the account.
