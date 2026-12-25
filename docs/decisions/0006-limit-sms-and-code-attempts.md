# 6. Five SMS and five code attempts per page

Date: 2026-12-24 · Status: accepted

## Context

The local page can ask Gippo to send an SMS and to check a code. Without limits it could do so any number of times.

## Decision

One sign-in page asks for at most five SMS and passes on five codes. After five wrong codes the login ends, and the next call of `login` opens a fresh page. The limits came from the Green server.

## Why

Ending the login matters as much as the number: otherwise the next call would join a page that no longer accepts anything. Why the number is five was not recorded.

## Consequences

- The limits belong to a page, not to a phone number. A new page starts counting again.
- A later review found that code requests sent at the same moment can pass the limit of five, because it is checked after a request and not before. The risk was judged small: one needs the secret address of a page open on the user's own computer. It was fixed in beldostavki-mcp, not here.
- Codes that are not 3 to 8 digits are refused by the page itself and do not count.
