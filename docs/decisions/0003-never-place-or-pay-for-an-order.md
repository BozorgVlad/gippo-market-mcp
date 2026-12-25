# 3. Never place or pay for an order

Date: 2026-12-23 · Status: accepted

## Context

The rule came from the two earlier servers and was confirmed when new stores were compared: ordering through the API was one way to support Sosedi, and it was rejected.

## Decision

The server fills the cart and gives a link to it. There is no tool and no code for checkout or payment. The user does both on the site.

## Why

The user confirms the order and pays personally. Placing the order through the API was rejected because it breaks exactly this rule. No further reason was recorded.

## Consequences

- A mistake of the agent costs a wrong cart, not money.
- The user has to open the site, sign in with the same phone number, choose the time and pay.
- A store whose cart is not kept on the server cannot be supported in a useful way, see [decision 1](0001-build-a-server-for-gippo.md).
