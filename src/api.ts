import { LoginRequired, ShopError, SiteChanged, Unreachable } from "./errors.js";
import { readToken } from "./token.js";

export const SITE = "https://gippo-market.by";
/** The site itself talks to this host. */
export const API = "https://app.willesden.by/api";
export const HEADERS = { Accept: "application/json", "X-Platform": "web", "User-Agent": "gippo-market-mcp/0.1 (unofficial)" };

interface CallOptions {
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Stops before the next request; a request already sent is never cut off. */
  signal?: AbortSignal | undefined;
}

/** HTTP access to the site: token, errors. Knows nothing about products. */
export class Api {
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly getToken: () => string | undefined = readToken,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** One request at a time, to stay gentle with the site. */
  call<T>(method: string, path: string, options: CallOptions = {}): Promise<T> {
    const run = this.#queue.then(() => this.#send(method, path, options));
    this.#queue = run.catch(() => {});
    return run as Promise<T>;
  }

  async #send(method: string, path: string, { query = {}, body, signal }: CallOptions): Promise<unknown> {
    if (signal?.aborted) throw new ShopError("Запрос отменён.");
    // The public catalog is asked without the token, so a stale login cannot break it.
    const guest = path.startsWith("guest/");
    const token = guest ? undefined : this.getToken();
    if (!guest && !token) throw new LoginRequired();
    const url = new URL(`${API}/${path}`);
    for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));

    let res: Response;
    let text: string;
    try {
      res = await this.fetchFn(url, {
        method,
        headers: {
          ...HEADERS,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        // A redirect elsewhere would carry the token with it.
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
      text = await res.text();
    } catch {
      throw new Unreachable();
    }
    if (res.status === 401 && !guest) throw new LoginRequired();
    // Some writes answer with an empty body.
    if (res.ok && !text) return undefined;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new SiteChanged(`HTTP ${res.status}`);
    }
    if (res.ok) return data;
    throw new ShopError(siteError(data, res.status), res.status);
  }
}

/** The site's own words, marked and cut: this text is not written by this server. */
export function siteError(data: unknown, status: number): string {
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? `ГИППО, сообщение сайта: ${message.slice(0, 300)}` : `ГИППО: ошибка HTTP ${status}.`;
}
