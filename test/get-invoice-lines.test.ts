import { describe, it, expect } from "vitest";
import { Client } from "@freshbooks/api";
import { runInProfile, type ProfileState } from "../src/profiles";
import { getInvoice } from "../src/tools/invoices";

/**
 * `freshbooks_get_invoice` promises line items. FreshBooks returns an
 * invoice's `lines` only when the request carries `include[]=lines`; without
 * it a single-invoice GET comes back header-only (seen live, 2026-12-06).
 *
 * This drives the REAL SDK `invoices.single()` — only its transport (`call`)
 * is stubbed — so it proves the include reaches the wire, not merely that the
 * handler built a builder.
 */

type HandlerTool = { handler: (a: any, e: any) => Promise<any> };

function wireCapturingProfile(urls: string[], payload: object): ProfileState {
  const client = new Client("test-client-id", { accessToken: "a" });
  (client as unknown as { call: unknown }).call = async (
    _method: string,
    url: string,
  ) => {
    urls.push(url);
    return { ok: true, data: payload };
  };
  return {
    name: "test",
    filePath: "/nonexistent/test.env",
    config: { accessToken: "a", refreshToken: "r", accountId: "ACC123", businessId: "" },
    client,
    refreshInFlight: null,
  };
}

describe("freshbooks_get_invoice returns line items", () => {
  it("requests include[]=lines for the single invoice", async () => {
    const urls: string[] = [];
    const res = await runInProfile(wireCapturingProfile(urls, {}), () =>
      (getInvoice as unknown as HandlerTool).handler({ invoice_id: "42" }, {}),
    );

    expect((res as { isError?: boolean }).isError, JSON.stringify(res)).toBeUndefined();
    expect(urls).toHaveLength(1);
    const url = new URL(`http://x${urls[0]}`);
    expect(url.pathname).toBe("/accounting/account/ACC123/invoices/invoices/42");
    expect(url.searchParams.getAll("include[]")).toContain("lines");
  });

  it("passes the returned lines through to the tool result", async () => {
    const urls: string[] = [];
    const invoice = { id: 42, lines: [{ name: "Consulting", qty: "2" }] };
    const res = await runInProfile(wireCapturingProfile(urls, invoice), () =>
      (getInvoice as unknown as HandlerTool).handler({ invoice_id: "42" }, {}),
    );

    const body = JSON.parse((res as { content: Array<{ text: string }> }).content[0].text);
    expect(body.lines).toHaveLength(1);
    expect(body.lines[0].name).toBe("Consulting");
  });
});
