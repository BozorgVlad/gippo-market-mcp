# 7. Ask the catalogue without the login

Date: 2026-12-24 · Status: accepted

## Context

The API of Gippo has public addresses that begin with `guest/` (search, product card, stores) and private ones (cart, orders, addresses). The token opens the whole account. Prices and stock depend on the store.

## Decision

- Requests to `guest/…` never carry the token.
- The token goes only to `app.willesden.by`, and redirects are refused.
- For a signed-in user the server first reads the cart to learn the store, then asks the public catalogue for that store. Without a login it takes the default store of the site and says so in `note`.
- If reading the cart fails for any reason other than a missing login, the search fails too.

## Why

An expired login must not break a search that needs no login. A redirect could carry the token to another address. A quiet switch to the default store would show prices of the wrong store as if they were the user's.

## Consequences

- Search works right after installation, before any login.
- A search by a signed-in user takes one more request.
- Personal offers, if the site has any for the account, are not visible in search.
- When the private part of the site is down, a signed-in user cannot search either, although the catalogue may work.
