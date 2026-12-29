import { Api, SITE } from "./api.js";
import { LoginRequired, ShopError, SiteChanged, Unreachable } from "./errors.js";

const CART_URL = `${SITE}/basket`;

// Only the fields we use; the site returns many more.
interface Proposal {
  price: number;
  /** Price of one pack, for goods sold by weight. */
  scale_step_price?: number | null;
  max_qty?: number | null;
  ignore_max_qty?: number;
  /** The price holds only with the loyalty card; `promo_price_before` is the price without it. */
  is_loyalty_promo?: boolean;
  promo_price_before?: string | number | null;
  price_per_unit?: { value: number; unit: string } | null;
}
interface RawMarket {
  id: number;
  title?: string;
  address?: string | null;
  nearest_available_timeslot?: string | null;
  proposal?: Proposal | null;
}
interface RawProduct {
  id: string;
  title: string;
  slug?: string;
  breadcrumbs?: { slug: string }[] | null;
  description?: string | null;
  short_name_uom?: string;
  /** Kilograms in one pack. The site counts in these steps. */
  pass_scales_step?: string | number | null;
  is_package?: boolean;
  age_restrict?: { restrict?: boolean } | null;
  rate?: number | null;
  rate_count?: number | null;
  properties?: Record<string, { value?: unknown }>;
  markets?: RawMarket[];
  /** Only inside a cart or an order. `qty` is in pieces or kilograms. */
  basket?: { qty: number; total_price?: number };
}
interface RawAddress {
  id?: string;
  formatted?: string | null;
  locality?: string | null;
  street?: string | null;
  house?: string | null;
  flat?: string | null;
  market_id?: number | string | null;
}
interface RawBasket {
  market?: RawMarket | null;
  address?: RawAddress | null;
  products?: RawProduct[];
  /** Goods the site took out because the store ran out of them. */
  unavailable_products?: RawProduct[];
  products_total?: number;
  total_discount?: number;
  delivery_cost?: number;
  package_cost?: number;
  gross_weight?: number;
  total?: number;
}
interface BasketAnswer { data?: RawBasket; current_free_delivery_min_total?: number }
interface RawOrder { id: string; number?: string; status?: string; created_at?: string; is_delivery?: boolean; basket?: RawBasket }

export interface SearchOptions { limit: number; page: number }
export interface CartChange { id: string; quantity: number }

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Long texts only waste the model's context. */
const text = (s: unknown, max = 1_500) => {
  const t = typeof s === "string" || typeof s === "number" ? String(s).trim() : "";
  // The site writes "-" for an unknown value.
  return t && t !== "-" ? (t.length > max ? `${t.slice(0, max)}…` : t) : undefined;
};

/** A missing list means the site changed. Never show it as "nothing found". */
function list<T>(value: T[] | undefined, name: string): T[] {
  if (!Array.isArray(value)) throw new SiteChanged(`нет поля ${name}`);
  return value;
}

const minskDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Minsk" });
const day = (iso: string | undefined) => {
  const date = new Date(iso ?? NaN);
  return Number.isNaN(date.getTime()) ? undefined : minskDay.format(date);
};

const byWeight = (p: RawProduct) => p.short_name_uom === "КГ";
/** What one unit of our `quantity` means to the site: a piece, or this many kilograms. */
const stepOf = (p: RawProduct) => Number(p.pass_scales_step) || 1;
const packs = (p: RawProduct) => round3((p.basket?.qty ?? 0) / stepOf(p));

const proposalOf = (p: RawProduct, marketId: number) => p.markets?.find((m) => m.id === marketId)?.proposal ?? undefined;
/** The site allows 100 when it has no limit of its own. */
const maxQuantity = (p: RawProduct, offer: Proposal) =>
  Math.floor(round3((offer.ignore_max_qty ? 100 : (offer.max_qty ?? 100)) / stepOf(p)));

function brief(p: RawProduct, marketId: number) {
  const offer = proposalOf(p, marketId);
  const max = offer && maxQuantity(p, offer);
  const before = Number(offer?.promo_price_before) || undefined;
  const higher = offer && before && before > offer.price ? before : undefined;
  return {
    id: p.id,
    name: p.title?.trim() || `Товар ${p.id}`,
    brand: text(p.properties?.brandText?.value, 100),
    price: offer?.price,
    priceUnit: byWeight(p) ? "кг" : "шт",
    oldPrice: offer?.is_loyalty_promo ? undefined : higher,
    priceWithoutCard: offer?.is_loyalty_promo ? higher : undefined,
    pricePerUnit: offer?.price_per_unit ? `${offer.price_per_unit.value} BYN/${offer.price_per_unit.unit}` : undefined,
    packKg: byWeight(p) ? stepOf(p) : undefined,
    packPrice: byWeight(p) && offer ? offer.scale_step_price || round2(offer.price * stepOf(p)) : undefined,
    // Often the only hint of the pack size.
    grossKg: byWeight(p) ? undefined : Number(p.properties?.grossWeight?.value) || undefined,
    available: Boolean(max),
    maxQuantity: max,
    rating: p.rate_count ? { average: p.rate ?? undefined, count: p.rate_count } : undefined,
    adultsOnly: p.age_restrict?.restrict || undefined,
    url: p.slug && p.breadcrumbs?.length ? `${SITE}/${[...p.breadcrumbs.map((b) => b.slug), p.slug].join("/")}` : `${SITE}/(modal:product/${p.id})`,
  };
}

/** No entrance, intercom code, phone or receiver: no tool needs them. */
const addressText = (a: RawAddress) =>
  [a.formatted || [a.locality, a.street, a.house].filter(Boolean).join(", "), a.flat && `кв. ${a.flat}`].filter(Boolean).join(", ");
const addressView = (a: RawAddress) => ({ id: a.id, address: addressText(a) });
const storeView = (m: RawMarket) => ({ id: m.id, name: m.title?.trim(), address: m.address ?? undefined });

/** `basket` is missing without a login. */
interface Context { basket?: BasketAnswer & { data: RawBasket }; market: RawMarket; chosen: boolean }

const NO_ADDRESS =
  "В аккаунте ГИППО не выбран адрес доставки. Если в get_delivery_address есть сохранённые адреса, спроси пользователя, какой выбрать, " +
  "и вызови set_delivery_address. Иначе попроси пользователя указать адрес на сайте gippo-market.by. Потом повтори запрос.";

/** The site gives a new account a pickup store by itself, so this may not be the user's choice. */
const PICKUP =
  "Сейчас самовывоз из магазина store, цены и наличие тоже его. Сайт ставит самовывоз и сам, пока не выбран адрес. Если пользователю нужна доставка, " +
  "выбери с ним сохранённый адрес (get_delivery_address, set_delivery_address), а если их нет, попроси добавить адрес на сайте gippo-market.by.";

export class Gippo {
  #cartQueue: Promise<unknown> = Promise.resolve();
  #defaultMarket: Promise<RawMarket> | undefined;

  constructor(private readonly api = new Api()) {}

  async signedIn(): Promise<boolean> {
    try {
      await this.api.call("GET", "self");
      return true;
    } catch (e) {
      if (e instanceof LoginRequired) return false;
      throw e;
    }
  }

  async search(queries: string[], { limit, page }: SearchOptions, signal?: AbortSignal) {
    const ctx = await this.#context(signal);
    const results = [];
    let failure: unknown;
    for (const query of queries) {
      try {
        // After a network failure the rest would only wait for more timeouts.
        if (failure instanceof Unreachable) throw failure;
        const r = await this.api.call<{ data?: RawProduct[]; meta?: { total?: number } }>("GET", "guest/shop/products", {
          query: { market_id: ctx.market.id, search: query, per_page: limit, page },
          signal,
        });
        results.push({ query, total: r?.meta?.total, page, products: list(r?.data, "data").map((p) => brief(p, ctx.market.id)) });
      } catch (e) {
        if (!(e instanceof ShopError)) throw e;
        failure = e;
        results.push({ query, error: e.message });
      }
    }
    if (failure && results.every((r) => "error" in r)) throw failure;
    return { ...this.#where(ctx), results };
  }

  async product(id: string, signal?: AbortSignal) {
    const ctx = await this.#context(signal);
    const p = await this.#product(id, ctx.market.id, signal);
    if (!p) throw new ShopError("Такого товара нет. Возьми id из search_products.");
    const property = (code: string, max = 300) => text(p.properties?.[code]?.value, max);
    return {
      ...brief(p, ctx.market.id),
      description: text(p.description),
      // Per 100 g.
      nutrition: { kcal: property("energy"), proteins: property("proteins"), fats: property("fats"), carbohydrates: property("carbohydrates") },
      storage: property("conditionsText", 600),
      shelfLife: property("expiryText"),
      manufacturer: property("nameManufacturer"),
      country: property("nameCountry"),
      ...this.#where(ctx),
    };
  }

  async #product(id: string, marketId: number, signal?: AbortSignal): Promise<RawProduct | undefined> {
    try {
      const p = await this.api.call<RawProduct>("GET", `guest/shop/products/${id}`, { query: { market_id: marketId }, signal });
      if (typeof p?.title !== "string") throw new SiteChanged("нет поля title");
      return p;
    } catch (e) {
      if (e instanceof ShopError && e.status === 404) return undefined;
      throw e;
    }
  }

  /** Products only: the address, phone and receiver in the raw order are never returned. */
  async orders(last: number, signal?: AbortSignal) {
    const r = await this.api.call<{ data?: RawOrder[] }>("GET", "shop/v2/orders", { query: { page: 1 }, signal });
    const orders = [];
    for (const { id, is_delivery } of list(r?.data, "data").slice(0, last)) {
      // The list has no products.
      const o = await this.api.call<RawOrder>("GET", `shop/orders/${id}`, { signal });
      orders.push({
        number: o.number,
        date: day(o.created_at),
        kind: is_delivery ? "доставка" : "самовывоз",
        // A cancelled order is not a purchase.
        status: o.status,
        goodsTotal: o.basket?.products_total,
        products: list(o.basket?.products, "basket.products")
          .filter((p) => !p.is_package)
          .map((p) => ({
            id: p.id,
            name: p.title?.trim(),
            // The store weighs the goods, so the kilograms are not a whole number of packs.
            quantity: byWeight(p) ? Math.max(1, Math.round(packs(p))) : p.basket?.qty,
            unit: byWeight(p) ? `фасовка ~${stepOf(p)} кг` : "шт",
          })),
      });
    }
    return orders;
  }

  async cart(signal?: AbortSignal) {
    return this.#cartView(await this.#basket(signal));
  }

  /**
   * `quantity` is the final amount in the cart, 0 removes the product.
   * Whole updates run one after another, otherwise their reports would mix.
   */
  updateCart(changes: CartChange[], signal?: AbortSignal) {
    return this.#inTurn(() => this.#updateCart(changes, signal));
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#cartQueue.then(work);
    this.#cartQueue = run.catch(() => {});
    return run;
  }

  async #updateCart(changes: CartChange[], signal?: AbortSignal) {
    const { data: before } = await this.#basket(signal);
    if (!before.market) throw new ShopError(NO_ADDRESS);
    const marketId = before.market.id;
    const line = (basket: RawBasket, id: string) => basket.products?.find((p) => p.id === id);
    const isSetAside = (basket: RawBasket, id: string) => Boolean(basket.unavailable_products?.some((p) => p.id === id));
    const quantityIn = (basket: RawBasket, id: string) => {
      const p = line(basket, id);
      return p ? packs(p) : 0;
    };

    // Everything is checked before the first write, so a failure here leaves the cart as it was.
    const reasons = new Map<string, string>();
    const plan: { id: string; quantity: number; step: number }[] = [];
    for (const { id, quantity } of changes) {
      const current = line(before, id);
      if (quantity === 0) {
        if (current || isSetAside(before, id)) plan.push({ id, quantity, step: 1 });
        continue;
      }
      if (current?.is_package) {
        reasons.set(id, "пакеты считает сам сайт");
        continue;
      }
      const p = await this.#product(id, marketId, signal);
      const offer = p && proposalOf(p, marketId);
      const max = offer ? maxQuantity(p, offer) : 0;
      let target = quantity;
      if (!max) {
        reasons.set(id, "товара нет в этом магазине");
        // Taking some of it out is still fine.
        if (quantity >= quantityIn(before, id)) continue;
      } else if (quantity > max) {
        reasons.set(id, `в один заказ можно не больше ${max}`);
        target = max;
      }
      if (target !== quantityIn(before, id)) plan.push({ id, quantity: target, step: stepOf(p ?? current!) });
    }

    let stopped: unknown;
    // Never delete the original until the replacement is visible in the basket.
    const wanted = changes.filter((c) => c.quantity > 0);
    let checked = !wanted.length;
    for (const { id, quantity, step } of plan.sort((a, b) => Number(!a.quantity) - Number(!b.quantity))) {
      try {
        if (quantity === 0) {
          if (!checked) {
            const { data } = await this.#basket(signal);
            const edited = plan.some(({ id, quantity }) => !quantity &&
              (quantityIn(data, id) !== quantityIn(before, id) || isSetAside(data, id) !== isSetAside(before, id)));
            const missing = wanted.some((c) => reasons.has(c.id) || quantityIn(data, c.id) !== c.quantity || isSetAside(data, c.id));
            if (edited || data.market?.id !== marketId || missing) {
              for (const c of plan) if (!c.quantity) reasons.set(c.id, "Сохранён: замена не подтверждена или корзина изменилась.");
              break;
            }
            checked = true;
          }
          if (line(before, id)) await this.api.call("DELETE", `shop/basket/products/${id}`, { signal });
          if (isSetAside(before, id)) await this.api.call("DELETE", `shop/basket/unavailable-products/${id}`, { signal });
          continue;
        }
        // As on the site: a new product is added first, then gets its quantity.
        if (!line(before, id)) await this.api.call("POST", "shop/basket/products", { body: { id }, signal });
        await this.api.call("POST", `shop/basket/products/${id}`, { body: { qty: round3(quantity * step) }, signal });
      } catch (e) {
        if (!(e instanceof ShopError)) throw e;
        // The site refused this product only; the others may still be fine.
        if (e.status && e.status < 500) reasons.set(id, e.message);
        else {
          // No answer, a broken one, a lost login or a cancelled call: write nothing more.
          stopped = e;
          break;
        }
      }
    }

    let after: BasketAnswer & { data: RawBasket };
    try {
      after = await this.#basket();
    } catch (e) {
      return {
        warning: `Корзина могла измениться, но проверить это не удалось. Сначала вызови get_cart и только потом решай, повторять ли. Причина: ${message(e)}`,
        cartUrl: CART_URL,
      };
    }
    return {
      changes: changes.map(({ id, quantity }) => {
        const wasInCart = quantityIn(before, id);
        const inCart = quantityIn(after.data, id);
        const done = inCart === quantity && !(quantity === 0 && isSetAside(after.data, id));
        const status = done ? "ok" : inCart === wasInCart ? "failed" : "adjusted";
        const reason = done ? undefined : (reasons.get(id) ?? (stopped ? message(stopped) : "сайт не применил изменение"));
        return { id, requested: quantity, wasInCart, inCart, status, reason };
      }),
      cart: this.#cartView(after),
    };
  }

  async deliveryAddress(signal?: AbortSignal) {
    const ctx = await this.#context(signal);
    if (!ctx.basket) throw new LoginRequired();
    return this.#addressView(ctx, await this.#addresses(signal));
  }

  #addressView(ctx: Context, saved: RawAddress[]) {
    const address = ctx.basket?.data.address;
    return {
      deliveryType: !ctx.chosen ? "не выбран" : address ? "доставка" : "самовывоз",
      active: address ? addressView(address) : null,
      saved: saved.map(addressView),
      ...this.#where(ctx),
    };
  }

  async #addresses(signal?: AbortSignal) {
    return list(await this.api.call<RawAddress[]>("GET", "addresses", { signal }), "addresses");
  }

  /** Only addresses the user saved on the site: new ones are entered there by the user. */
  setDeliveryAddress(savedId: string, signal?: AbortSignal) {
    // In turn with cart updates: they check goods against the store of the address.
    return this.#inTurn(async () => {
      const saved = await this.#addresses(signal);
      const address = saved.find((a) => a.id === savedId);
      if (!address) throw new ShopError("Такого сохранённого адреса нет. Возьми id из get_delivery_address.");
      const marketId = Number(address.market_id);
      if (!marketId) throw new ShopError("У этого адреса не выбран магазин. Попроси пользователя открыть адрес на сайте gippo-market.by и сохранить его заново.");
      // The same request as on the site, which also resets the payment method; the user picks it at checkout.
      await this.api.call("PATCH", "shop/v2/basket", {
        query: { market_id: marketId },
        body: { market_id: marketId, address_id: savedId, payment_method: "online" },
        signal,
      });
      try {
        const ctx = await this.#context();
        if (!ctx.basket) throw new LoginRequired();
        return { ...this.#addressView(ctx, saved), unavailableInCart: this.#setAside(ctx.basket.data) };
      } catch (e) {
        return { warning: `Адрес, скорее всего, уже выбран, но проверить это не удалось. Вызови get_delivery_address. Причина: ${message(e)}` };
      }
    });
  }

  async #basket(signal?: AbortSignal) {
    const r = await this.api.call<BasketAnswer>("GET", "shop/basket", { signal });
    if (!r?.data) throw new SiteChanged("нет поля data");
    list(r.data.products, "data.products");
    return { ...r, data: r.data };
  }

  /** The cart on the server knows the address and the store, so prices and stock follow it. */
  async #context(signal?: AbortSignal): Promise<Context> {
    let basket: Context["basket"];
    try {
      basket = await this.#basket(signal);
    } catch (e) {
      if (!(e instanceof LoginRequired)) throw e;
    }
    const chosen = basket?.data.market ?? undefined;
    return { ...(basket ? { basket } : {}), market: chosen ?? (await this.#guestMarket()), chosen: Boolean(chosen) };
  }

  /** The store the site shows to guests. */
  #guestMarket(): Promise<RawMarket> {
    this.#defaultMarket ??= (async () => {
      const { market_id } = await this.api.call<{ market_id: number }>("GET", "guest/initial-data");
      if (!market_id) throw new SiteChanged("нет поля market_id");
      return this.api.call<RawMarket>("GET", `guest/markets/${market_id}`);
    })().catch((e) => {
      this.#defaultMarket = undefined;
      throw e;
    });
    return this.#defaultMarket;
  }

  /** Which store the prices come from, and why, so the model can tell the user. */
  #where({ basket, market, chosen }: Context) {
    const note = !basket
      ? "Вход не выполнен: цены и наличие магазина по умолчанию. Для корзины нужен login, затем адрес доставки."
      : chosen
        ? (basket.data.address ? undefined : PICKUP)
        : `Адрес доставки не указан: цены и наличие магазина по умолчанию. ${NO_ADDRESS}`;
    return { store: storeView(market), note };
  }

  #setAside(basket: RawBasket) {
    return basket.unavailable_products?.length ? basket.unavailable_products.map((p) => ({ id: p.id, name: p.title?.trim() })) : undefined;
  }

  #cartView({ data, current_free_delivery_min_total }: BasketAnswer & { data: RawBasket }) {
    const { market, address } = data;
    return {
      items: list(data.products, "data.products").map((p) => ({ ...brief(p, market?.id ?? 0), quantity: packs(p), sum: p.basket?.total_price })),
      unavailable: this.#setAside(data),
      // The site's own numbers. Goods by weight are weighed at the store, so the final sum may differ a little.
      goodsTotal: data.products_total,
      discount: data.total_discount || undefined,
      deliveryCost: data.delivery_cost,
      packageCost: data.package_cost || undefined,
      total: data.total,
      currency: "BYN",
      freeDeliveryFrom: address ? current_free_delivery_min_total : undefined,
      weightKg: data.gross_weight,
      deliveryType: !market ? undefined : address ? "доставка" : "самовывоз",
      address: address ? addressText(address) : undefined,
      store: market ? storeView(market) : undefined,
      nearestTimeslot: market?.nearest_available_timeslot ?? undefined,
      cartUrl: CART_URL,
      note: !market ? NO_ADDRESS : address ? undefined : PICKUP,
    };
  }
}
