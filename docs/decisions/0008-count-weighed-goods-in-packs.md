# 8. Count goods sold by weight in packs

Date: 2026-12-24 · Status: accepted

## Context

For goods sold by weight the site keeps kilograms and changes them in steps of one pack (`pass_scales_step`), for example 1.1 kg of bananas. The limits of the store are in kilograms too.

## Decision

`quantity` is always a whole number: pieces, or packs for goods sold by weight. The server multiplies it by the pack size before sending and divides it back when reading. Search shows the size and price of a pack in `packKg` and `packPrice`.

## Why

The site itself counts in these steps, so an amount between them is not something it offers. The Green server counts in packs as well. Kilograms, as in the Edostavka server, were not discussed for Gippo in the notes.

Checked on the live site: two packs of bananas became 2.2 kg.

## Consequences

- "A kilogram of bananas" has to be turned into packs by the agent, and the result is approximate.
- The store weighs the goods when it packs the order, so the final sum may differ a little.
- In past orders the weight is not a whole number of packs, so it is rounded, to at least one.
- The same field meant kilograms in the Edostavka server. An agent connected to both could mix them up. beldostavki-mcp uses packs for all three stores.
