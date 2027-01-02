import { describe, expect, test } from "bun:test";
import {
  callAndDecodeStrict,
  CircuitBreaker,
  decodeStrictJSON,
  validateBacaBukti,
  validateCocokkanRAB,
  type AIProvider,
  type ChatRequest,
  type ChatResponse,
} from "../src/ai/deepseek";

describe("DeepSeek AI Client, Circuit Breaker & Strict JSON Schema", () => {
  test("CircuitBreaker opens after 3 failures within 60s and recovers via half_open", () => {
    let now = 1_000_000;
    const cb = new CircuitBreaker(3, 60_000, 120_000, () => now);
    expect(cb.allow()).toBe(true);
    cb.recordFailure();
    cb.recordFailure();
    expect(cb.state).toBe("closed");
    cb.recordFailure();
    expect(cb.state).toBe("open");
    expect(cb.allow()).toBe(false);

    now += 120_001;
    expect(cb.allow()).toBe(true);
    expect(cb.state).toBe("half_open");
    cb.recordSuccess();
    expect(cb.state).toBe("closed");
  });

  test("decodeStrictJSON rejects unknown fields (SEC-07)", () => {
    const raw = JSON.stringify({
      pos_rab_id: null,
      status_cocok: "di_luar_pos",
      skor_keyakinan: 0.2,
      selisih_harga_satuan: 0,
      alasan: "Tidak cocok",
      injected_field: "evil",
    });
    expect(() => decodeStrictJSON(raw, validateCocokkanRAB)).toThrow();
  });

  test("callAndDecodeStrict retries once on invalid JSON schema and succeeds", async () => {
    let calls = 0;
    const mockProvider: AIProvider = {
      name: () => "mock-deepseek",
      async chatJSON(_req: ChatRequest): Promise<ChatResponse> {
        calls++;
        if (calls === 1) {
          return { content: '{"bad": true}', model: "mock", promptTokens: 10, outputTokens: 5, durationMs: 10 };
        }
        return {
          content: JSON.stringify({
            tanggal_transaksi: "2026-10-10",
            nama_merchant: "Toko Maju",
            metode_pembayaran: "tunai",
            daftar_item: [],
            pajak: 0,
            biaya_admin: 0,
            diskon: 0,
            total_nominal: 175000,
            kategori_saran: "perlengkapan",
            ada_stempel_atau_ttd: "ya",
            kelengkapan_rincian_item: "lengkap",
            confidence_per_field: {
              tanggal_transaksi: 0.95,
              nama_merchant: 0.95,
              total_nominal: 0.95,
              daftar_item: 0.95,
            },
          }),
          model: "mock",
          promptTokens: 10,
          outputTokens: 20,
          durationMs: 15,
        };
      },
    };

    const { value } = await callAndDecodeStrict(
      mockProvider,
      { userPrompt: "test", temperature: 0 },
      validateBacaBukti,
    );
    expect(calls).toBe(2);
    expect(value.total_nominal).toBe(175000);
  });
});
