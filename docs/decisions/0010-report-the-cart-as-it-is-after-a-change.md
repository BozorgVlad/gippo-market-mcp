# 10. Check before writing, then report the cart as it is

Date: 2026-12-24 · Status: accepted

## Context

The site changes the cart one product at a time, so a list of ten products can stop in the middle. It can also refuse one product or add paid bags by itself.

## Decision

1. `quantity` is the final amount, not an addition.
2. Stock and limits of all products to be added are checked before the first write.
3. A product that the site refuses does not stop the others. No answer, a server error or a lost login stops all further writing.
4. The cart is read again, and the answer gives for each product what was asked, what was there and what is there now: `ok`, `adjusted` or `failed`.

## Why

A repeated call with a final amount does not double the order. If a check fails, the cart is still untouched. After a broken connection nobody knows whether the site applied the request, so writing on blindly is worse than stopping, and the cart itself is the only reliable answer.

## Consequences

- A new product takes three requests: the card, adding, and the quantity. Fifty new products take about 150, and some clients do not wait that long.
- A later review found a gap: if the site applies a request only after the cart was read again, the answer says `failed` although the product appears later. The reason then says that Gippo does not answer. beldostavki-mcp has a separate status `unknown` for this.
- Changes are put in order only inside one process. Two agents with their own copies of the server can still get in each other's way. beldostavki-mcp has a lock for this.
