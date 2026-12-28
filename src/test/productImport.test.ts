import { describe, expect, it, vi } from "vitest";
import { handleProductImport, productImportUrl, type ProductImportDeps } from "../../supabase/functions/_shared/productImport";

function deps(overrides: Partial<ProductImportDeps> = {}): ProductImportDeps {
  return {
    userId: vi.fn(async () => "admin-id"),
    isAdmin: vi.fn(async () => true),
    reserve: vi.fn(async () => true),
    scrape: vi.fn(async () => ({
      ok: true,
      status: 200,
      data: { data: { metadata: { title: "Tomatfrö", "og:image": "https://shop.example/t.jpg" }, markdown: "Pris 49 kr" } },
    })),
    ...overrides,
  };
}
const post = (body: unknown, auth = "Bearer token") =>
  new Request("https://fn.example/scrape-product", {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("productImportUrl", () => {
  it("accepts public shop pages and adds https", () => {
    expect(productImportUrl("impecta.se/produkt/tomat")).toBe("https://impecta.se/produkt/tomat");
    expect(productImportUrl("http://www.example.se/a?b=1")).toBe("http://www.example.se/a?b=1");
  });

  it.each([
    "http://localhost/x", "http://127.0.0.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://10.1.2.3/",
    "http://172.20.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data", "http://100.64.0.1/",
    "http://[::1]/", "http://[fd00::1]/", "http://metadata.google.internal/", "http://printer.local/",
    "http://intranet/", "https://user:pass@example.se/", "https://example.se:8443/", "ftp://example.se/",
    "file:///etc/passwd", "javascript:alert(1)", "", 42, null,
  ])("refuses %s", (value) => {
    expect(productImportUrl(value)).toBeNull();
  });
});

describe("handleProductImport", () => {
  it("refuses requests without a valid login", async () => {
    expect((await handleProductImport(post({ url: "example.se" }, ""), deps())).status).toBe(401);
    const noUser = deps({ userId: vi.fn(async () => null) });
    expect((await handleProductImport(post({ url: "example.se" }), noUser)).status).toBe(401);
    expect(noUser.scrape).not.toHaveBeenCalled();
  });

  it("refuses signed-in users who are not admins, before spending anything", async () => {
    const d = deps({ isAdmin: vi.fn(async () => false) });
    expect((await handleProductImport(post({ url: "example.se" }), d)).status).toBe(403);
    expect(d.reserve).not.toHaveBeenCalled();
    expect(d.scrape).not.toHaveBeenCalled();
  });

  it("refuses blocked addresses without counting them", async () => {
    const d = deps();
    expect((await handleProductImport(post({ url: "http://169.254.169.254/" }), d)).status).toBe(400);
    expect(d.reserve).not.toHaveBeenCalled();
  });

  it("stops at the cap", async () => {
    const d = deps({ reserve: vi.fn(async () => false) });
    const response = await handleProductImport(post({ url: "example.se/p" }), d);
    expect(response.status).toBe(429);
    expect(d.scrape).not.toHaveBeenCalled();
  });

  it("returns title, image and price for an admin", async () => {
    const d = deps();
    const response = await handleProductImport(post({ url: "example.se/p" }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true, title: "Tomatfrö", description: "", image: "https://shop.example/t.jpg", price: "49 kr", url: "https://example.se/p",
    });
    expect(d.scrape).toHaveBeenCalledWith("https://example.se/p");
  });

  it("does not pass Firecrawl's error text on", async () => {
    const d = deps({ scrape: vi.fn(async () => ({ ok: false, status: 402, data: { error: "Payment required for key fc-123" } })) });
    const response = await handleProductImport(post({ url: "example.se/p" }), d);
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain("fc-123");
  });
});
