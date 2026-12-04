"use client";
// Minimal Phantom provider wrapper. Open Candle never sees private keys: Phantom signs and sends.

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string } | null;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toString(): string } }>;
  disconnect(): Promise<void>;
  signAndSendTransaction(tx: unknown): Promise<{ signature: string }>;
  signAllTransactions?(txs: unknown[]): Promise<{ serialize(): Uint8Array }[]>;
  signTransaction?(tx: unknown): Promise<{ serialize(): Uint8Array }>;
  on?(event: string, cb: (arg: unknown) => void): void;
};

export function phantom(): PhantomProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solana?: PhantomProvider };
  const p = w.phantom?.solana ?? w.solana;
  return p?.isPhantom ? p : null;
}

export function isMobile() {
  return typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** On a phone browser without Phantom, reopen this page inside Phantom's in-app browser. */
export function openInPhantom() {
  const url = encodeURIComponent(location.href);
  const ref = encodeURIComponent(location.origin);
  location.href = `https://phantom.app/ul/browse/${url}?ref=${ref}`;
}

export async function connectPhantom(onlyIfTrusted = false): Promise<string | null> {
  const p = phantom();
  if (!p) {
    if (!onlyIfTrusted && isMobile()) openInPhantom();
    return null;
  }
  try {
    const r = await p.connect(onlyIfTrusted ? { onlyIfTrusted: true } : undefined);
    return r.publicKey.toString();
  } catch {
    return null;
  }
}

export async function disconnectPhantom() {
  try {
    await phantom()?.disconnect();
  } catch {}
}

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Deserialize Jupiter's unsigned v0 transaction and have Phantom sign + send it. */
export async function signAndSend(swapTransactionB64: string): Promise<string> {
  const p = phantom();
  if (!p) throw new Error("no_phantom");
  const { VersionedTransaction } = await import("@solana/web3.js");
  const tx = VersionedTransaction.deserialize(b64ToBytes(swapTransactionB64));
  const { signature } = await p.signAndSendTransaction(tx);
  return signature;
}

function bytesToB64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}

/** Phantom signs (without sending) one or more transactions in a single approval. Returns signed base64 txs. */
export async function signAll(txsB64: string[]): Promise<string[]> {
  const p = phantom();
  if (!p) throw new Error("no_phantom");
  const { VersionedTransaction } = await import("@solana/web3.js");
  const txs = txsB64.map((b) => VersionedTransaction.deserialize(b64ToBytes(b)));
  if (txs.length === 1 && p.signTransaction) return [bytesToB64((await p.signTransaction(txs[0])).serialize())];
  if (!p.signAllTransactions) throw new Error("unsupported_wallet");
  const signed = await p.signAllTransactions(txs);
  return signed.map((t) => bytesToB64(t.serialize()));
}
