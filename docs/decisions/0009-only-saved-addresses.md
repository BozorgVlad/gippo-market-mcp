# 9. Choose only among saved addresses, with the site's own request

Date: 2026-12-24 · Status: accepted

## Context

The address decides the store, and with it prices and stock. The site gives a new account pickup from a default store by itself. The first live check showed that the server said nothing about this.

## Decision

- `set_delivery_address` takes only the id of an address that the user has saved on the site. New addresses are added there.
- The server sends the same request as the site: address, store and `payment_method: "online"`.
- While pickup is active, the cart, the search and the address answer with a warning.

## Why

The server does what the site does, and the user picks the payment method at checkout anyway. Why adding addresses was left out was not recorded.

The warning was added because the pickup store may not be the user's choice, and the prices and stock are of that store.

## Consequences

- Choosing an address resets the payment method to online, and pickup becomes delivery. The README says so, but the description of the tool does not mention the payment method.
- Goods that the new store does not have are set aside by the site. The server lists them in `unavailableInCart`.
- An address without a store is refused: the user has to save it again on the site.
- The entrance, intercom code, phone and receiver are never returned, but the address with the flat number is.
- Switching between two addresses was not checked on the live site.
