import { describe, expect, it, vi, beforeEach } from "vitest";
import { hashActionToken } from "../vigila-subscription";

vi.mock("../db", () => {
  const fn = vi.fn();
  return { sql: Object.assign(fn, { query: vi.fn(), unsafe: vi.fn(), transaction: vi.fn() }) };
});

import { sql } from "../db";
import {
  upsertPendingSubscription,
  confirmSubscriptionByToken,
  unsubscribeByToken,
  unsubscribeAllByToken,
  getSubscriptionForConfirm,
} from "../vigila-subscription-db";

const q = sql as unknown as ReturnType<typeof vi.fn>;
const tx = (sql as unknown as { transaction: ReturnType<typeof vi.fn> }).transaction;

describe("vigila-subscription-db", () => {
  beforeEach(() => {
    q.mockReset();
    tx.mockReset();
  });

  it("upsertPendingSubscription: nueva suscripción usa CTE atómico y devuelve tokens", async () => {
    q
      .mockResolvedValueOnce([{ id: "subr-1" }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "sub-1" }]);

    const res = await upsertPendingSubscription({
      emailNormalized: "a@b.com",
      cn: "712729",
      nregistro: "51347",
      medName: "Med",
      presentationName: "Pres",
      labName: "Lab",
      now: new Date("2026-01-01T00:00:00Z"),
      cooldownActive: () => false,
    });

    expect(res.kind).toBe("pending_created");
    if (res.kind === "pending_created") {
      expect(res.subscriptionId).toBe("sub-1");
      expect(res.confirmToken).toBeTruthy();
      expect(res.unsubscribeToken).toBeTruthy();
      expect(res.confirmToken).not.toBe(res.unsubscribeToken);
    }
    expect(q).toHaveBeenCalledTimes(3);
    const sqlText = String((q.mock.calls[2] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("WITH ins_sub AS");
    expect(sqlText).toContain("ins_confirm");
    expect(sqlText).toContain("ins_unsub");
    expect(tx).not.toHaveBeenCalled();
  });

  it("pending + cooldown activo: no crea token nuevo", async () => {
    q
      .mockResolvedValueOnce([{ id: "subr-1" }])
      .mockResolvedValueOnce([{ id: "sub-1", status: "pending_confirmation", last_confirm_created_at: "2026-01-01T00:00:30Z" }])
      .mockResolvedValueOnce([]);

    const res = await upsertPendingSubscription({
      emailNormalized: "a@b.com",
      cn: "712729",
      nregistro: "51347",
      medName: "Med",
      presentationName: "Pres",
      labName: "Lab",
      cooldownActive: () => true,
    });

    expect(res).toEqual({ kind: "pending_cooldown", subscriptionId: "sub-1" });
    expect(q).toHaveBeenCalledTimes(3);
    expect(tx).not.toHaveBeenCalled();
  });

  it("pending reenviado tras cooldown: invalida confirm y unsubscribe anteriores y crea ambos nuevos", async () => {
    q
      .mockResolvedValueOnce([{ id: "subr-1" }])
      .mockResolvedValueOnce([{ id: "sub-1", status: "pending_confirmation", last_confirm_created_at: "2026-01-01T00:00:00Z" }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "sub-1" }]);

    const res = await upsertPendingSubscription({
      emailNormalized: "a@b.com",
      cn: "712729",
      nregistro: "51347",
      medName: "Med",
      presentationName: "Pres",
      labName: "Lab",
      now: new Date("2026-01-01T00:10:00Z"),
      cooldownActive: () => false,
    });

    expect(res.kind).toBe("pending_resent");
    if (res.kind === "pending_resent") {
      expect(res.confirmToken).toBeTruthy();
      expect(res.unsubscribeToken).toBeTruthy();
      expect(res.confirmToken).not.toBe(res.unsubscribeToken);
      const call = q.mock.calls[3] as unknown[];
      const allValues = call.slice(1).map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString("hex") : String(v)));
      expect(allValues).toContain(Buffer.from(hashActionToken(res.unsubscribeToken)).toString("hex"));
      expect(allValues).toContain(Buffer.from(hashActionToken(res.confirmToken)).toString("hex"));
    }
    const sqlText = String((q.mock.calls[3] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("inv_confirm");
    expect(sqlText).toContain("inv_unsub");
    expect(sqlText).toContain("ins_confirm");
    expect(sqlText).toContain("ins_unsub");
    expect(sqlText).toContain("purpose = 'unsubscribe' AND used_at IS NULL AND invalidated_at IS NULL");
  });

  it("active: no reenvío ni cambio", async () => {
    q
      .mockResolvedValueOnce([{ id: "subr-1" }])
      .mockResolvedValueOnce([{ id: "sub-1", status: "active", last_confirm_created_at: null }])
      .mockResolvedValueOnce([]);

    const res = await upsertPendingSubscription({
      emailNormalized: "a@b.com",
      cn: "712729",
      nregistro: "51347",
      medName: "Med",
      presentationName: "Pres",
      labName: "Lab",
      cooldownActive: () => false,
    });

    expect(res).toEqual({ kind: "active", subscriptionId: "sub-1" });
    expect(q).toHaveBeenCalledTimes(3);
  });

  it("confirmSubscriptionByToken: confirma pending con update condicional atomico y guarda baseline signature/payload", async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    q
      .mockResolvedValueOnce([{ token_id: "t1", subscription_id: "s1", expires_at: future, used_at: null, invalidated_at: null, sub_status: "pending_confirmation" }])
      .mockResolvedValueOnce([{ id: "s1" }]);

    const res = await confirmSubscriptionByToken("token", {
      status: "problem_active",
      checkedAt: new Date("2026-01-01T00:00:00Z"),
      syncedAt: "2026-01-01T00:00:00Z",
      stale: false,
      signature: "sig123",
      problemPayload: { kind: "problem_active", count: 1, items: [{ t: 1, ini: 1, fin: 2, obs: "x" }] },
    });

    expect(res).toEqual({ ok: true, status: "active", idempotent: false });
    const sqlText = String((q.mock.calls[1] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("WITH target_token AS");
    expect(sqlText).toContain("baseline_signature");
    expect(sqlText).toContain("last_known_signature");
    expect(sqlText).toContain("email_confirmed_at");
    expect(tx).not.toHaveBeenCalled();
  });

  it("confirmSubscriptionByToken: token usado en suscripción activa es idempotente", async () => {
    q.mockResolvedValueOnce([{ token_id: "t1", subscription_id: "s1", expires_at: "2026-01-01T00:00:00Z", used_at: "2026-01-01T00:00:00Z", invalidated_at: null, sub_status: "active" }]);
    const res = await confirmSubscriptionByToken("token", { status: "no_problem_known", checkedAt: new Date(), syncedAt: null, stale: false });
    expect(res).toEqual({ ok: true, status: "active", idempotent: true });
    expect(q).toHaveBeenCalledTimes(1);
  });

  it("unsubscribeByToken: token inválido/no encontrado => found false", async () => {
    q.mockResolvedValueOnce([]);
    const res = await unsubscribeByToken("token");
    expect(res).toEqual({ ok: true, found: false, transitioned: false });
    expect(q).toHaveBeenCalledTimes(1);
  });

    it("unsubscribeByToken: v?lido => aplica update at?mico idempotente", async () => {
    q
      .mockResolvedValueOnce([{ subscription_id: "s1", invalidated_at: null }])
      .mockResolvedValueOnce([{ subscription_id: "s1", email_normalized: "a@b.com", med_name: "Med", presentation_name: "Pres", cn: "712729", lab_name: "Lab", unsubscribed_at: "2026-01-01T00:00:00Z", origin_code: "directo" }]);
    const res = await unsubscribeByToken("token");
    expect(res).toEqual({ ok: true, found: true, transitioned: true, originCode: "directo", subscription: { subscriptionId: "s1", emailNormalized: "a@b.com", medName: "Med", presentationName: "Pres", cn: "712729", labName: "Lab", unsubscribedAt: "2026-01-01T00:00:00Z" } });
    const sqlText = String((q.mock.calls[1] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("status = 'unsubscribed'");
    expect(sqlText).toContain("unsubscribed_at = COALESCE(unsubscribed_at, now())");
    expect(tx).not.toHaveBeenCalled();
  });

  it("unsubscribeByToken: ya unsubscribed (sin transición) no devuelve transitioned", async () => {
    q
      .mockResolvedValueOnce([{ subscription_id: "s1", invalidated_at: null }])
      .mockResolvedValueOnce([]);
    const res = await unsubscribeByToken("token");
    expect(res).toEqual({ ok: true, found: true, transitioned: false });
  });

  it("getSubscriptionForConfirm devuelve fila o null", async () => {
    q.mockResolvedValueOnce([]);
    expect(await getSubscriptionForConfirm("token")).toBeNull();
  });
});

describe("vigila-unsubscribe-all", () => {
  it("token válido con varias suscripciones: actualiza pending/active y devuelve transitionedCount", async () => {
    q.mockResolvedValueOnce([{
      subscriber_id: "subr-1",
      email_normalized: "a@b.com",
      transitioned_count: 2,
      max_unsubscribed_at: "2026-01-01T00:00:00Z",
    }]);
    const res = await unsubscribeAllByToken("token");
    expect(res).toEqual({
      ok: true,
      found: true,
      transitionedCount: 2,
      originCounts: [],
      subscriberId: "subr-1",
      emailNormalized: "a@b.com",
      maxUnsubscribedAt: "2026-01-01T00:00:00Z",
    });
    const sqlText = String((q.mock.calls[0] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("status IN ('pending_confirmation', 'active')");
    expect(sqlText).toContain("SET status = 'unsubscribed'");
    expect(sqlText).toContain("purpose = 'confirm'");
    expect(sqlText).toContain("vigila_alert_notifications");
    expect(sqlText).toContain("reason = 'unsubscribed_all'");
  });

  it("token válido pero sin suscripciones activas/pending: no transición y no correo", async () => {
    q.mockResolvedValueOnce([{ subscriber_id: "subr-1", email_normalized: "a@b.com", transitioned_count: 0, max_unsubscribed_at: null }]);
    const res = await unsubscribeAllByToken("token");
    expect(res).toEqual({ ok: true, found: true, transitionedCount: 0, subscriberId: "subr-1" });
  });

  it("token inválido/invalidado/no encontrado: found false", async () => {
    q.mockResolvedValueOnce([]);
    const res = await unsubscribeAllByToken("token");
    expect(res).toEqual({ ok: true, found: false, transitionedCount: 0 });
  });
});

describe("vigila-alert 4B", () => {
  it("crea token unsubscribe por intento sin invalidar anteriores y devuelve plaintext+id", async () => {
    q.mockResolvedValueOnce([{ id: "tok-new" }]);
    const { createUnsubscribeTokenForSubscription } = await import("../vigila-subscription-db");
    const res = await createUnsubscribeTokenForSubscription("sub-1");
    expect(res.tokenId).toBe("tok-new");
    expect(typeof res.token).toBe("string");
    expect(res.token.length).toBeGreaterThan(20);
    const sqlText = String((q.mock.calls[q.mock.calls.length - 1] as unknown[] | undefined)?.[0]);
    expect(sqlText).toContain("INSERT INTO vigila_action_tokens");
    expect(sqlText).toContain("'unsubscribe'");
  });

  it("falla si no puede insertar token", async () => {
    q.mockResolvedValueOnce([]);
    const { createUnsubscribeTokenForSubscription } = await import("../vigila-subscription-db");
    await expect(createUnsubscribeTokenForSubscription("sub-1")).rejects.toThrow("unsubscribe_token_insert_failed");
  });
});
