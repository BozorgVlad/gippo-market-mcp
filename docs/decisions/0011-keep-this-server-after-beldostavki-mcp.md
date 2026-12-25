# 11. Keep this server after beldostavki-mcp

Date: 2026-12-24 · Status: accepted

## Context

Three servers had 22 tools with the same names but different units and formats, and comparing stores was left to the agent. It was decided to make one server for all three stores, [beldostavki-mcp](https://github.com/BozorgVlad/beldostavki-mcp). The first plan was to archive the separate ones after that.

## Decision

The new server lives in its own repository. The separate servers are not archived and can still be connected. New work and fixes go to beldostavki-mcp. On 2026-12-25, after it had passed a live check of writing carts, the separate servers were disconnected from the author's own client.

## Why

Someone may want to connect one store only. The wish was voiced about Edostavka, and the same was applied to all three.

Rejected:

- archiving the separate servers;
- fixing the problems found in review here as well: the notes chose to fix them once, in the new server.

## Consequences

- This server still works, but known gaps stay in it: see the consequences of [6](0006-limit-sms-and-code-attempts.md) and [10](0010-report-the-cart-as-it-is-after-a-change.md).
- If Gippo changes its API, the repair goes to beldostavki-mcp, and this server may stay broken.
- Both servers use `~/.gippo-market-mcp/token`, so moving from one to the other needs no new login.
- They must not be connected to Gippo at the same time: this one does not know about the lock of the other.
- The new server can also run with one store (`--stores gippo`), so the need for this one is small.
