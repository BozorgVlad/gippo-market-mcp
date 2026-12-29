import assert from "node:assert/strict";
import { test } from "node:test";
import { Api } from "../src/api.js";
import { LoginRequired, type ShopError } from "../src/errors.js";
import { Gippo } from "../src/gippo.js";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

const product = (id: string, offer: object | null = {}, extra: object = {}) => ({
  id,
  title: `Товар ${id} `,
  slug: `tovar-${id}`,
  breadcrumbs: [{ slug: "eda" }, { slug: "raznoe" }],
  short_name_uom: "ШТ",
  pass_scales_step: null,
  properties: { brandText: { value: "-" }, proteins: { value: 5 } },
  offer,
  ...extra,
});

/** The public endpoints answer as the live site did on 2026-12-24; the signed-in ones follow the site's own code. */
interface Options {
  signedIn?: boolean;
  market?: boolean;
  address?: boolean;
  cart?: Record<string, number>;
  setAside?: string[];
  /** Return a response, or throw, to replace the normal answer. */
  intercept?: (request: string) => Response | undefined;
}
function fakeSite({ signedIn = true, market = true, address = true, cart = { a: 1 }, setAside = [], intercept }: Options = {}) {
  const catalog: Record<string, any> = {
    a: product("a", { price: 2.5, max_qty: 35 }),
    banana: product("banana", { price: 4.79, scale_step_price: 5.27, max_qty: 406.68, ignore_max_qty: 1 }, { short_name_uom: "КГ", pass_scales_step: "1.10" }),
    few: product("few", { price: 3, max_qty: 5 }),
    cheese: product("cheese", { price: 20, scale_step_price: 7, max_qty: 1.05 }, { short_name_uom: "КГ", pass_scales_step: "0.35" }),
    card: product("card", { price: 4, max_qty: 9, is_loyalty_promo: true, promo_price_before: "5.00" }),
    sale: product("sale", { price: 4, max_qty: 9, is_loyalty_promo: false, promo_price_before: "5.00" }),
    gone: product("gone", null, { breadcrumbs: [], properties: { grossWeight: { value: 0.52 } } }),
    bag: product("bag", { price: 0.5, max_qty: 9 }, { is_package: true }),
  };
  const state = { cart: { ...cart }, setAside: [...setAside], marketId: 22 };
  const seen: { request: string; query: URLSearchParams; auth?: string; body: any }[] = [];
  // Prices exist only for the store that was asked for.
  const inStore = (id: string, marketId: number) => {
    const { offer, ...p } = catalog[id];
    return { ...p, markets: offer ? [{ id: marketId, proposal: offer }] : [] };
  };
  const basket = () => {
    const products = Object.entries(state.cart).map(([id, qty]) => ({ ...inStore(id, state.marketId), basket: { qty, total_price: Math.round(qty * (catalog[id].offer?.price ?? 0) * 100) / 100 } }));
    return {
      data: {
        market: market ? { id: state.marketId, title: "ГИППО Горецкого", address: "ул. Горецкого, 2" } : null,
        address: market && address ? { id: "home", formatted: "Минск, улица, 1", flat: "5", code: "СЕКРЕТ", phone_number: "СЕКРЕТ" } : null,
        products,
        unavailable_products: state.setAside.map((id) => inStore(id, state.marketId)),
        products_total: 10, total_discount: 0, delivery_cost: 5, package_cost: 0, gross_weight: 2, total: 15,
      },
      current_free_delivery_min_total: 60,
    };
  };

  const fetchFn = (async (url: URL, init: RequestInit) => {
    const u = new URL(url);
    const path = u.pathname.replace("/api/", "");
    const request = `${init.method} ${path}`;
    const auth = (init.headers as Record<string, string>).Authorization;
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    seen.push({ request, query: u.searchParams, ...(auth ? { auth } : {}), body });
    if (!path.startsWith("guest/") && auth !== "Bearer good") return json({ message: "Unauthenticated." }, 401);
    const replaced = intercept?.(request);
    if (replaced) return replaced;
    const marketId = Number(u.searchParams.get("market_id"));
    switch (request) {
      case "GET guest/initial-data": return json({ market_id: 73 });
      case "GET guest/markets/73": return json({ id: 73, title: "ГИППО  Рокоссовского", address: "пр-т Рокоссовского, 2" });
      case "GET guest/shop/products": return json({ data: ["banana", "card", "sale", "gone"].map((id) => inStore(id, marketId)), meta: { total: 9 } });
      case "GET shop/basket": return json(basket());
      case "POST shop/basket/products":
        state.cart[body.id] = Number(catalog[body.id].pass_scales_step) || 1;
        return json(basket());
      case "GET addresses":
        return json([{ id: "home", formatted: "Минск, улица, 1", flat: "5", code: "СЕКРЕТ", entrance: "СЕКРЕТ", phone_number: "СЕКРЕТ", addressee: "СЕКРЕТ", market_id: "22" }, { id: "work", locality: "Минск", street: "другая", house: "3", market_id: 25 }, { id: "bad", formatted: "Минск", market_id: null }]);
      case "PATCH shop/v2/basket":
        state.marketId = body.market_id;
        return json(basket());
      case "GET shop/v2/orders": return json({ data: [{ id: "o1", is_delivery: true }, { id: "o2", is_delivery: false }] });
      case "GET shop/orders/o1":
        return json({ id: "o1", number: "77", status: "ready", created_at: "2026-11-08T22:30:00Z", basket: { address: { phone_number: "СЕКРЕТ" }, products_total: 12, products: [
          { ...inStore("banana", 22), basket: { qty: 2.13 } }, { ...inStore("a", 22), basket: { qty: 3 } }, { ...inStore("bag", 22), basket: { qty: 1 } }] } });
    }
    const [, method, id] = /^(GET|POST|DELETE) .*\/([^/]+)$/.exec(request) ?? [];
    if (path.startsWith("guest/shop/products/") && id && catalog[id]) return json(inStore(id, marketId));
    if (path.startsWith("shop/basket/products/") && id) {
      if (method === "DELETE") delete state.cart[id];
      else if (!(id in state.cart)) return json({ message: "Нет в корзине" }, 404);
      else state.cart[id] = body.qty;
      return json(basket());
    }
    if (path.startsWith("shop/basket/unavailable-products/")) {
      state.setAside = state.setAside.filter((x) => x !== id);
      return json(basket());
    }
    return json({ message: "No query results for model" }, 404);
  }) as unknown as typeof fetch;

  const shop = new Gippo(new Api(() => (signedIn ? "good" : undefined), fetchFn));
  return { shop, seen, state, writes: () => seen.filter((s) => !s.request.startsWith("GET")).map((s) => s.request) };
}
const once = { limit: 4, page: 1 };

test("search asks for the store of the cart and never sends the token to the catalog", async () => {
  const { shop, seen } = fakeSite();
  const r = await shop.search(["банан"], { limit: 4, page: 3 });
  const search = seen.find((s) => s.request === "GET guest/shop/products")!;
  assert.equal(search.auth, undefined);
  assert.deepEqual(["market_id", "search", "per_page", "page"].map((k) => search.query.get(k)), ["22", "банан", "4", "3"]);
  assert.equal(r.store.id, 22);
  assert.equal(r.note, undefined);
  const [banana, card, sale, gone] = (r.results[0] as { products: any[] }).products;
  assert.deepEqual([banana.name, banana.price, banana.priceUnit, banana.packKg, banana.packPrice, banana.available], ["Товар banana", 4.79, "кг", 1.1, 5.27, true]);
  assert.equal(banana.brand, undefined);
  assert.equal(banana.url, "https://gippo-market.by/eda/raznoe/tovar-banana");
  assert.deepEqual([card.price, card.priceWithoutCard, card.oldPrice], [4, 5, undefined]);
  assert.deepEqual([sale.price, sale.priceWithoutCard, sale.oldPrice], [4, undefined, 5]);
  assert.deepEqual([gone.available, gone.price, gone.grossKg], [false, undefined, 0.52]);
  assert.equal(gone.url, "https://gippo-market.by/(modal:product/gone)", "a product without a category still has a page");
});

test("without a login or an address, search says the prices are not for the user's address", async () => {
  const guest = await fakeSite({ signedIn: false }).shop.search(["хлеб"], once);
  assert.equal(guest.store.id, 73);
  assert.match(guest.note!, /Вход не выполнен/);
  const noAddress = await fakeSite({ market: false }).shop.search(["хлеб"], once);
  assert.equal(noAddress.store.id, 73);
  assert.match(noAddress.note!, /set_delivery_address/);
});

test("a failed cart read is an error, not a quiet switch to the default store", async () => {
  const { shop } = fakeSite({ intercept: (r) => (r === "GET shop/basket" ? json({ message: "x" }, 500) : undefined) });
  await assert.rejects(shop.search(["хлеб"], once));
});

test("one failed query does not hide the others", async () => {
  let calls = 0;
  const { shop } = fakeSite({ intercept: (r) => (r === "GET guest/shop/products" && ++calls === 1 ? json({ message: "x" }, 500) : undefined) });
  const r = await shop.search(["хлеб", "сыр"], once);
  assert.deepEqual(r.results.map((x) => "error" in x), [true, false]);
});

test("an update sets final amounts, counts weighed goods in packs and leaves other lines alone", async () => {
  const { shop, state, seen } = fakeSite({ cart: { a: 1, card: 2, sale: 4 } });
  const r: any = await shop.updateCart([
    { id: "a", quantity: 0 },
    { id: "banana", quantity: 2 },
    { id: "few", quantity: 9 },
    { id: "sale", quantity: 3 },
    { id: "gone", quantity: 1 },
    { id: "nope", quantity: 1 },
  ]);
  assert.deepEqual(state.cart, { a: 1, card: 2, sale: 3, banana: 2.2, few: 5 });
  assert.deepEqual(r.changes.map((c: any) => [c.id, c.status, c.inCart]), [["a", "failed", 1], ["banana", "ok", 2], ["few", "adjusted", 5], ["sale", "ok", 3], ["gone", "failed", 0], ["nope", "failed", 0]]);
  assert.match(r.changes[2].reason, /не больше 5/);
  assert.match(r.changes[4].reason, /нет в этом магазине/);
  assert.equal(seen.find((s) => s.request === "GET guest/shop/products/few")!.query.get("market_id"), "22");
});

test("the limit of weighed goods is counted in packs, without float errors", async () => {
  const { shop, state } = fakeSite();
  const r: any = await shop.updateCart([{ id: "cheese", quantity: 4 }]);
  assert.equal(state.cart.cheese, 1.05);
  assert.deepEqual([r.changes[0].status, r.changes[0].inCart], ["adjusted", 3]);
});

test("an update that changes nothing writes nothing", async () => {
  const site = fakeSite({ cart: { a: 1, banana: 2.2 } });
  const r: any = await site.shop.updateCart([{ id: "a", quantity: 1 }, { id: "banana", quantity: 2 }, { id: "few", quantity: 0 }]);
  assert.deepEqual(site.writes(), []);
  assert.deepEqual(r.changes.map((c: any) => c.status), ["ok", "ok", "ok"]);
});

test("goods that went out of stock can be reduced, not increased; bags are left to the site", async () => {
  const site = fakeSite({ cart: { gone: 5, bag: 1 } });
  const status = async (id: string, quantity: number) => ((await site.shop.updateCart([{ id, quantity }])) as any).changes[0].status;
  assert.equal(await status("gone", 9), "failed");
  assert.equal(await status("gone", 2), "ok");
  assert.equal(await status("bag", 3), "failed");
  assert.deepEqual(site.state.cart, { gone: 2, bag: 1 });
});

test("goods the site set aside are shown and can be removed", async () => {
  const { shop, state } = fakeSite({ setAside: ["gone"] });
  assert.deepEqual((await shop.cart()).unavailable, [{ id: "gone", name: "Товар gone" }]);
  const r: any = await shop.updateCart([{ id: "gone", quantity: 0 }]);
  assert.equal(r.changes[0].status, "ok");
  assert.deepEqual(state.setAside, []);
});

test("the cart is not touched without a store or a login", async () => {
  const site = fakeSite({ market: false });
  await assert.rejects(site.shop.updateCart([{ id: "a", quantity: 2 }]), (e: ShopError) => /set_delivery_address/.test(e.message));
  assert.deepEqual(site.writes(), []);
  await assert.rejects(fakeSite({ signedIn: false }).shop.cart(), LoginRequired);
});

test("a failed product check leaves the whole cart as it was", async () => {
  const site = fakeSite({ intercept: (r) => (r === "GET guest/shop/products/few" ? json({ message: "x" }, 500) : undefined) });
  await assert.rejects(site.shop.updateCart([{ id: "a", quantity: 0 }, { id: "few", quantity: 1 }]));
  assert.deepEqual(site.writes(), []);
});

test("a refused product does not stop the others", async () => {
  const { shop, state } = fakeSite({ intercept: (r) => (r === "POST shop/basket/products/few" ? json({ message: "Нельзя" }, 422) : undefined) });
  const r: any = await shop.updateCart([{ id: "few", quantity: 3 }, { id: "banana", quantity: 1 }]);
  // It was added, but its amount was refused.
  assert.deepEqual([r.changes[0].status, r.changes[0].inCart, r.changes[1].status], ["adjusted", 1, "ok"]);
  assert.match(r.changes[0].reason, /сообщение сайта: Нельзя/);
  assert.equal(state.cart.banana, 1.1);
});

test("after a write without an answer nothing more is written, and the real cart is reported", async () => {
  for (const answer of [() => new Response("<html>", { status: 504 }), () => json({ message: "x" }, 500), () => { throw new Error("reset"); }]) {
    const site = fakeSite({ intercept: (r) => (r === "POST shop/basket/products" ? answer() : undefined) });
    const r: any = await site.shop.updateCart([{ id: "few", quantity: 1 }, { id: "a", quantity: 0 }]);
    assert.deepEqual(site.writes(), ["POST shop/basket/products"]);
    assert.deepEqual(r.changes.map((c: any) => [c.status, c.inCart]), [["failed", 0], ["failed", 1]]);
    assert.ok(r.changes[1].reason);
  }
});

test("when the cart cannot be read after a write, the result is unknown, not a success", async () => {
  let reads = 0;
  const { shop } = fakeSite({ intercept: (r) => (r === "GET shop/basket" && ++reads > 1 ? json({ message: "x" }, 500) : undefined) });
  assert.match(((await shop.updateCart([{ id: "few", quantity: 1 }])) as any).warning, /Сначала вызови get_cart/);
});

test("two updates at once keep each other's changes", async () => {
  const { shop, state } = fakeSite();
  await Promise.all([shop.updateCart([{ id: "banana", quantity: 1 }]), shop.updateCart([{ id: "few", quantity: 1 }])]);
  assert.deepEqual(state.cart, { a: 1, banana: 1.1, few: 1 });
});

test("the cart shows the site's sums and no private address details", async () => {
  const cart = await fakeSite({ cart: { banana: 2.2 } }).shop.cart();
  assert.deepEqual([cart.items[0]!.quantity, cart.total, cart.deliveryCost, cart.freeDeliveryFrom, cart.address], [2, 15, 5, 60, "Минск, улица, 1, кв. 5"]);
  assert.doesNotMatch(JSON.stringify(cart), /СЕКРЕТ/);
  const pickup = await fakeSite({ address: false }).shop.cart();
  assert.deepEqual([pickup.deliveryType, pickup.address, pickup.freeDeliveryFrom], ["самовывоз", undefined, undefined]);
  assert.match(pickup.note!, /самовывоз из магазина/);
  assert.match((await fakeSite({ address: false }).shop.search(["хлеб"], once)).note!, /самовывоз из магазина/);
});

test("orders keep products only, in packs, without bags and contacts", async () => {
  const orders = await fakeSite().shop.orders(1);
  assert.doesNotMatch(JSON.stringify(orders), /СЕКРЕТ/);
  assert.deepEqual(orders, [{
    number: "77", date: "2026-11-09", kind: "доставка", status: "ready", goodsTotal: 12,
    products: [{ id: "banana", name: "Товар banana", quantity: 2, unit: "фасовка ~1.1 кг" }, { id: "a", name: "Товар a", quantity: 3, unit: "шт" }],
  }]);
});

test("choosing an address sends its id and store, as the site does, and hides private details", async () => {
  const { shop, seen } = fakeSite();
  const r: any = await shop.setDeliveryAddress("work");
  const patch = seen.find((s) => s.request.startsWith("PATCH"))!;
  assert.deepEqual([patch.body, patch.query.get("market_id")], [{ market_id: 25, address_id: "work", payment_method: "online" }, "25"]);
  assert.equal(r.store.id, 25);
  assert.deepEqual(r.saved[1], { id: "work", address: "Минск, другая, 3" });
  assert.doesNotMatch(JSON.stringify(r), /СЕКРЕТ/);
  const other = fakeSite();
  await assert.rejects(other.shop.setDeliveryAddress("nope"), /сохранённого адреса нет/);
  await assert.rejects(other.shop.setDeliveryAddress("bad"), /не выбран магазин/);
  assert.deepEqual(other.writes(), []);
});

test("a changed answer is reported, never shown as an empty cart", async () => {
  const { shop } = fakeSite({ intercept: (r) => (r === "GET shop/basket" ? json({ data: {} }) : undefined) });
  await assert.rejects(shop.cart(), /сайт изменился/);
});

test("a missing or partly added replacement keeps the old line", async () => {
  for (const id of ["gone", "few"]) {
    const site = fakeSite({ intercept: (r) => r === "POST shop/basket/products/few" ? json({}, 422) : undefined });
    await site.shop.updateCart([{ id: "a", quantity: 0 }, { id, quantity: 3 }]);
    assert.equal(site.state.cart.a, 1);
  }
});

test("a successful swap checks the new line before deleting the original", async () => {
  const site = fakeSite();
  await site.shop.updateCart([{ id: "a", quantity: 0 }, { id: "few", quantity: 2 }]);
  assert.deepEqual(site.state.cart, { few: 2 });
  assert.equal(site.writes().at(-1), "DELETE shop/basket/products/a");
});

test("a swap preserves a concurrent edit to the original", async () => {
  const site = fakeSite({ intercept: (r) => {
    if (r === "POST shop/basket/products/few") site.state.cart.a = 4;
    return undefined;
  } });
  await site.shop.updateCart([{ id: "a", quantity: 0 }, { id: "few", quantity: 2 }]);
  assert.equal(site.state.cart.a, 4);
});
