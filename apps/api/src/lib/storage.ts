const DEFAULT_STORAGE_BUCKET = "item-images";

function storageBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_STORAGE_BUCKET;
}

function storageConfig() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase Storage environment variables are missing.");
  }

  return {
    baseUrl: supabaseUrl.replace(/\/$/, ""),
    apiKey: serviceRoleKey,
    bucket: storageBucket(),
  };
}

function encodeObjectPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export { encodeObjectPath };

export function isValidImageMimeType(mimeType: string): boolean {
  return ["image/jpeg", "image/png", "image/webp"].includes(mimeType);
}

export function isAllowedFileSize(bytes: number, maxBytes = 5 * 1024 * 1024): boolean {
  return bytes > 0 && bytes <= maxBytes;
}


export async function uploadItemImage(
  buffer: Buffer,
  contentType: string,
  extension: string,
): Promise<string> {
  const config = storageConfig();
  const objectPath = `items/${crypto.randomUUID()}.${extension}`;

  const response = await fetch(
    `${config.baseUrl}/storage/v1/object/${config.bucket}/${encodeObjectPath(objectPath)}`,
    {
      method: "POST",
      headers: {
        apikey: config.apiKey,
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": contentType,
        "x-upsert": "false",
        "cache-control": "3600",
      },
      body: new Uint8Array(buffer),
    },
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `Supabase image upload failed (${response.status}): ${detail}`,
    );
  }

  return objectPath;
}

export async function deleteItemImage(
  objectPath: string | null,
): Promise<void> {
  if (!objectPath || objectPath.startsWith("uploads/")) return;

  const config = storageConfig();

  const response = await fetch(
    `${config.baseUrl}/storage/v1/object/${config.bucket}`,
    {
      method: "DELETE",
      headers: {
        apikey: config.apiKey,
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [objectPath] }),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Supabase image deletion failed (${response.status}): ${await response.text()}`,
    );
  }
}

export function getItemImagePublicUrl(
  objectPath: string | null,
): string | null {
  if (!objectPath) return null;

  // Normalisasi path separator untuk Windows & compatibility upload lama
  const normalizedPath = objectPath.replaceAll("\\", "/");
  if (normalizedPath.startsWith("uploads/")) {
    return `/${normalizedPath}`;
  }

  // Jika sudah berupa URL lengkap, gunakan langsung.
  if (/^https?:\/\//i.test(normalizedPath)) return normalizedPath;

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  if (!supabaseUrl) return null;

  const baseUrl = supabaseUrl.replace(/\/$/, "");
  return `${baseUrl}/storage/v1/object/public/${storageBucket()}/${encodeObjectPath(normalizedPath)}`;
}
