// Saved files are encrypted with a password only their owner knows. The app
// keeps neither, so a forgotten password can't be recovered.
const FORMAT = "timebox-planner-encrypted";
const ITERATIONS = 600_000;
export const MIN_PASSWORD = 8;

type Envelope = { format: string; version: 1; iterations: number; salt: string; iv: string; data: string };

const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptFile(plain: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
  const envelope: Envelope = {
    format: FORMAT, version: 1, iterations: ITERATIONS,
    salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)),
  };
  return JSON.stringify(envelope);
}

function readEnvelope(text: string): Envelope | undefined {
  try {
    const value = JSON.parse(text);
    return value?.format === FORMAT ? value : undefined;
  } catch {
    return undefined;
  }
}

// Files saved before encryption are plain and are still read.
export const isEncrypted = (text: string) => readEnvelope(text) !== undefined;

export async function decryptFile(text: string, password: string): Promise<string> {
  const e = readEnvelope(text);
  if (!e) return text;
  if (e.version !== 1) throw new Error("新しい版で作られたファイルです。このバージョンでは読み込めません");
  // A file can't make the browser spin for minutes.
  if (!Number.isInteger(e.iterations) || e.iterations < 1 || e.iterations > 5_000_000) {
    throw new Error("ファイルの形式が不正です");
  }
  try {
    const key = await keyFrom(password, fromBase64(e.salt), e.iterations);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(e.iv) }, key, fromBase64(e.data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("パスワードが違うか、ファイルが壊れています");
  }
}
