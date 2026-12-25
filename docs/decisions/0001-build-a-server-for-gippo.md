# 1. Build a server for Gippo, not for another store

Date: 2026-12-23 · Status: accepted

## Context

There were already servers for Edostavka and Green. The question was which other Belarusian grocery stores still deliver, and whether a server for one of them makes sense. The sites were looked at on that day, without test orders.

## Decision

Build a separate server for Gippo, with the same set of tools as the Green one and with its code as the starting point.

## Why

Gippo has its own online store, a full catalogue, and the widest delivery area found after Evroopt. Its catalogue opens without a login, and its cart is kept on the server, so a cart filled by an agent is there when the user opens the site.

Passed over:

- **Sosedi.** The cart lives only in the browser (`localStorage`). A server could make a list, but the cart on the site would stay empty. Writing into the browser is fragile and does not reach the phone. Ordering through the API would break [decision 3](0003-never-place-or-pay-for-an-order.md). Search and prices alone were possible, but that is not a cart.
- **Santa and Belmarket.** No retail delivery of their own was found, only through an aggregator. Its login and bot protection were expected to be harder. This was not tested.
- **Emall.** A marketplace, not a usual supermarket.
- **Vitalur, Almi, Korona, Dobronom, Kopeechka, Martin.** No working online order was found. ProStore could not be checked.
- **An existing open-source price bot.** It collects prices from several stores, but has no search, login, cart or orders for Gippo, and those are what a cart server needs.

## Consequences

- Three servers repeated much of the same code. This is one of the things that later led to [decision 11](0011-keep-this-server-after-beldostavki-mcp.md).
- The list of stores is a snapshot of one day and will become outdated.
