# gippo-market-mcp

[Русский](README.md) | **English**

An unofficial local MCP server for [gippo-market.by](https://gippo-market.by), the online store of the Belarusian grocery chain Gippo. MCP is a way to give an AI agent (Claude Code, Codex and others) new tools. With this server the agent searches Gippo products, fills the cart, reads past orders and chooses a saved delivery address. It does not place or pay for an order: you do that yourself on the site.

The project is not connected with Gippo. It uses the internal API of the site, that is, the same requests the page itself sends. The site can change them without warning.

> **There is a newer server.** [beldostavki-mcp](https://github.com/BozorgVlad/beldostavki-mcp) does the same for three stores at once (Edostavka, Gippo, Green), and new work goes there. This one may still suit you if you need only Gippo and want a small code base that is easy to read in full. The differences are listed [below](#this-server-or-beldostavki-mcp).

## Install

You need [Node.js](https://nodejs.org) 22 or newer and git.

```bash
git clone https://github.com/BozorgVlad/gippo-market-mcp.git
cd gippo-market-mcp
npm ci
npm run build
```

Then connect the server to your agent. Replace `<path>` with the full path to the folder that contains `gippo-market-mcp`.

```bash
# Claude Code
claude mcp add --scope user gippo-market -- node "<path>/gippo-market-mcp/dist/src/index.js"
# Codex
codex mcp add gippo-market -- node "<path>/gippo-market-mcp/dist/src/index.js"
```

In another client, set the command `node` with one argument: the full path to `dist/src/index.js`. Open a new agent session after connecting.

## First requests to try

Ask in your own words. Search works at once, and for the cart the agent will ask you to sign in.

- "Find 5% cottage cheese in Gippo and compare the price per kilogram"
- "Put together groceries for three people for a week, for about 150 roubles"
- "I want to cook borscht for four, find everything I need"
- "Look at what I usually order and put it in the cart"
- "Deliver to my second address"

When the cart is ready, open https://gippo-market.by/basket, sign in with the same phone number and place the order.

## Tools

| Tool | What it does | Login |
|---|---|---|
| `login` | opens a sign-in page in your browser and saves the login | |
| `search_products` | searches by a list of queries, up to 20 at once: price, price without the card, stock, pack size | not needed |
| `get_product` | product card: description, nutrition, storage, manufacturer | not needed |
| `get_orders` | products of the latest orders on the site, up to 10 orders; purchases in a shop are not there | needed |
| `get_cart` | cart, the site's sums, delivery, address | needed |
| `update_cart` | sets the final quantity, up to 50 products at once; 0 removes the product | needed, and an address or pickup must be chosen on the site |
| `get_delivery_address` | active and saved addresses, store | needed |
| `set_delivery_address` | makes one of the saved addresses active | needed |

If an addition fails or the quantity differs, the server keeps items marked for removal. Check the cart before requesting removal separately.

Only `update_cart`, `set_delivery_address` and `login` change anything. The others are marked as read-only.

The tool descriptions and messages are in Russian. The agent can still talk to you in any language.

## Signing in

When the cart is needed, the agent calls `login`. A page at `http://127.0.0.1:…` opens in your usual browser; the server itself shows it, on your computer. Enter your number, accept the terms of Gippo and enter the code from the SMS. Belarusian mobile numbers with the codes 25, 29, 33 and 44 work. The page lives for 10 minutes and takes at most five SMS requests and five attempts at the code. After that you start again.

The same without an agent: `npm run login`.

The number and the code go only to the Gippo server. The agent sees neither them nor the token. The token is a string by which the site knows your account. It is kept in the file `~/.gippo-market-mcp/token` (`~` is your home folder). Treat it as a password: do not paste it into a chat or add it to git.

- To remove the login from this computer, delete the token file.
- To use another account, run `npm run login`: the new login replaces the old one.

beldostavki-mcp reads the same file, so the two servers share the login.

## What to know

**Prices and the store**

- Prices and stock depend on the store that serves your address. Without a login the server shows the default store and says so.
- The site sets pickup for a new account by itself. Prices and stock are then those of the pickup store, and the answers say so too.
- `priceWithoutCard` appears on products whose price holds only with the Gippo loyalty card.
- The server does not create addresses: add a new one yourself on the site.
- Choosing an address also sets the payment method to online, as the site does. Check the payment method at checkout. Part of the cart may be unavailable in another store; such products are returned in `unavailableInCart`.

**Search**

- It is the same search as on the site, and it is imprecise: «огурцы» (cucumbers) gives pickled ones first, «яйца» (eggs) gives quail eggs. Names are abbreviated, so «яйца кур», «банан», «огурец свеж» work better.
- Sorting by price does not work in the API.
- Some products have no category, so their link opens a pop-up card: `/(modal:product/<id>)`.

**Cart**

- The cart is kept in the account on the Gippo server.
- The quantity is always a whole number. For goods sold by weight it is the number of packs of `packKg` kilograms. The goods are weighed when the order is packed, so the total may change a little.
- The site adds paid bags by itself. Their price (`packageCost`) is already included in `goodsTotal`.
- If the site does not answer during a write, the server writes nothing more, reads the cart again and reports what is in it. The site may still apply such a request later. If the reason says «ГИППО не отвечает» (Gippo does not answer), ask the agent to read the cart again before you repeat.
- Each new product takes three requests in a row, so 50 new products take about 150 requests. Some clients do not wait that long. Split a long list into parts.
- Do not change the cart from two agents at once: each has its own server process, and they do not know about each other.

**Personal data**

- The contents of the cart, the address with the flat number and past orders get into the context of the model.
- The phone, receiver, entrance and intercom code are not passed on.

## Limits

- The server does not place or pay for an order, does not choose a delivery time and does not show coupons or bonuses.
- It does not create new addresses, only switches between saved ones.
- At a time: up to 20 search queries with 30 products each, up to 50 products in a cart change, up to 10 past orders.
- Signing in: a Belarusian mobile number only, 10 minutes, five SMS and five attempts at the code.
- An earlier cart cannot be brought back: the server does not keep it.
- The server neither gets around a browser check nor recognises one: the agent sees an ordinary error.
- Two agents that change the cart at the same time do not know about each other.
- If the site changes, the server may stop working until it is updated.

## This server or beldostavki-mcp

beldostavki-mcp has these things and this server does not:

- Edostavka and Green, and a comparison of a shopping list between stores;
- bringing back an earlier cart, and saved rules such as "only roasted nuts";
- a lock that keeps several agents from changing the cart at once (between processes it works on Windows);
- a separate status `unknown` when it is not clear whether the site applied a change;
- recognising a browser check: the server understands that the site does not let it in, and sends no more requests in that call.

This one has only eight tools, described in Russian, and its `get_cart` also shows the weight of the order and the nearest delivery time. If you need only Gippo but with everything new, run beldostavki-mcp with `--stores gippo`.

Do not connect both servers to Gippo at the same time: this one does not know about the lock of the new one.

## How it works inside

The agent starts the server as a program and talks to it through standard input and output. `src/index.ts` checks the parameters of a call, `src/gippo.ts` decides what to ask the site, and `src/api.ts` sends the requests to `app.willesden.by/api`. The site itself works with the same address.

| File | What it is responsible for |
|---|---|
| `src/index.ts` | tools, their descriptions, startup |
| `src/gippo.ts` | products, cart, orders, addresses |
| `src/api.ts` | requests to the site, queue, errors |
| `src/login.ts` | sign-in page |
| `src/token.ts` | token file |
| `src/errors.ts` | errors that the model can understand |

Main safeguards:

- **Token.** The catalogue is open without a login (`guest/…`), and the token is not sent there. The server does not follow redirects, so the token cannot leave for another address.
- **Load.** Requests go one at a time.
- **Writing.** All products are checked before the first change. After writing, the server reads the cart again and answers for each product: `ok` (as many as asked), `adjusted` (another quantity) or `failed` (not changed).
- **Sign-in page.** It can be reached only from this computer, at a random one-time address.
- **Changes of the site.** If a needed field is missing in an answer, the agent gets an error, not an empty cart.

### What was checked on the live site

Checked on 24 December 2026:

- search and the product card;
- signing in by SMS;
- reading the cart, adding, changing the quantity and removing, including a product sold by weight and a quantity above the limit;
- the delivery address: reading it, and the store and prices that follow from it.

Not checked:

- switching between two addresses;
- reading past orders when there are any.

These two parts were written from the code of the site and checked only against a test fake.

## Development

```bash
npm run build   # builds dist
npm test        # builds dist and runs the tests
npm run login   # builds dist and opens the sign-in page
```

The tests use a fake site and never contact the real one.

Why the server is made this way is recorded in [docs/decisions](docs/decisions/README.md).

## License

[MIT](LICENSE)
