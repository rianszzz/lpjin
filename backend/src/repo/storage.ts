export const BUCKET_BUKTI_TRANSAKSI = "bukti-transaksi";
export const BUCKET_DOKUMEN_LPJ = "dokumen-lpj";
export const SIGNED_URL_TTL_SECONDS = 900; // 15 menit (SEC-04)

export interface StorageClient {
  upload(bucket: string, objectPath: string, contentType: string, data: Uint8Array): Promise<void>;
  createSignedUrl(bucket: string, objectPath: string, expiresInSec?: number): Promise<string>;
  download(bucket: string, objectPath: string): Promise<Uint8Array>;
  delete(bucket: string, objectPath: string): Promise<void>;
}

export class SupabaseStorage implements StorageClient {
  private readonly baseUrl: string;
  private readonly serviceKey: string;

  constructor(supabaseUrl: string, serviceKey: string) {
    this.baseUrl = supabaseUrl.replace(/\/+$/, "");
    this.serviceKey = serviceKey.trim();
  }

  async upload(
    bucket: string,
    objectPath: string,
    contentType: string,
    data: Uint8Array,
  ): Promise<void> {
    const cleanPath = objectPath.replace(/^\/+/, "");
    const resp = await fetch(`${this.baseUrl}/storage/v1/object/${bucket}/${cleanPath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: Buffer.from(data),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.error(`[storage] upload failed (HTTP ${resp.status}):`, txt.slice(0, 300));
      throw new Error("Gagal mengunggah berkas ke penyimpanan.");
    }
  }

  async createSignedUrl(
    bucket: string,
    objectPath: string,
    expiresInSec = SIGNED_URL_TTL_SECONDS,
  ): Promise<string> {
    const cleanPath = objectPath.replace(/^\/+/, "");
    const resp = await fetch(`${this.baseUrl}/storage/v1/object/sign/${bucket}/${cleanPath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: expiresInSec > 0 ? expiresInSec : SIGNED_URL_TTL_SECONDS }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.error(`[storage] createSignedUrl failed (HTTP ${resp.status}):`, txt.slice(0, 300));
      throw new Error("Gagal membuat tautan berkas.");
    }
    const out = (await resp.json()) as { signedURL?: string };
    if (!out.signedURL) {
      console.error("[storage] createSignedUrl missing signedURL field");
      throw new Error("Gagal membuat tautan berkas.");
    }
    if (out.signedURL.startsWith("http")) return out.signedURL;
    return `${this.baseUrl}/storage/v1${out.signedURL}`;
  }

  async download(bucket: string, objectPath: string): Promise<Uint8Array> {
    const cleanPath = objectPath.replace(/^\/+/, "");
    const resp = await fetch(
      `${this.baseUrl}/storage/v1/object/authenticated/${bucket}/${cleanPath}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          apikey: this.serviceKey,
        },
      },
    );
    if (!resp.ok) {
      throw new Error(`storage download gagal (HTTP ${resp.status})`);
    }
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  }

  async delete(bucket: string, objectPath: string): Promise<void> {
    const cleanPath = objectPath.replace(/^\/+/, "");
    const resp = await fetch(`${this.baseUrl}/storage/v1/object/${bucket}/${cleanPath}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${this.serviceKey}`,
        apikey: this.serviceKey,
      },
    });
    if (!resp.ok && resp.status !== 404) {
      throw new Error(`storage delete gagal (HTTP ${resp.status})`);
    }
  }
}
