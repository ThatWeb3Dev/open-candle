"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useApp } from "@/components/app";
import { phantom } from "@/components/wallet";

const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

// One-time setup: creates the fee wallet's USDC and wSOL token accounts so platform fees can be received.
// Anyone can pay the small account rent; the accounts are owned by FEE_WALLET.
export default function FeeSetup() {
  const { wallet, connect } = useApp();
  const [cfg, setCfg] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [sig, setSig] = useState("");
  const load = () => fetch("/api/real/config", { cache: "no-store" }).then((r) => r.json()).then(setCfg);
  useEffect(() => { load(); }, []);

  const run = async () => {
    try {
      setMsg("");
      const w = wallet ?? (await connect());
      if (!w || !cfg?.feeWallet) return setMsg("Connect Phantom first.");
      const web3 = await import("@solana/web3.js");
      const { PublicKey, Transaction, TransactionInstruction, SystemProgram, ComputeBudgetProgram } = web3;
      const payer = new PublicKey(w);
      const owner = new PublicKey(cfg.feeWallet);
      const tx = new Transaction();
      // priority fee so the transaction lands when the network is busy (~0.0001 SOL max)
      tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }));
      tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000_000 }));
      for (const [mint, info] of [[USDC, cfg.feeAccounts.usdc], [WSOL, cfg.feeAccounts.sol]] as const) {
        if (info.ready) continue;
        tx.add(
          new TransactionInstruction({
            programId: new PublicKey(ATA_PROGRAM),
            keys: [
              { pubkey: payer, isSigner: true, isWritable: true },
              { pubkey: new PublicKey(info.address), isSigner: false, isWritable: true },
              { pubkey: owner, isSigner: false, isWritable: false },
              { pubkey: new PublicKey(mint), isSigner: false, isWritable: false },
              { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
              { pubkey: new PublicKey(TOKEN_PROGRAM), isSigner: false, isWritable: false },
            ],
            data: new Uint8Array([1]) as any, // CreateIdempotent
          })
        );
      }
      if (tx.instructions.length <= 2) return setMsg("Both fee accounts already exist.");
      const bh = await fetch("/api/real/blockhash").then((r) => r.json());
      tx.recentBlockhash = bh.blockhash;
      tx.feePayer = payer;
      const { signature } = await phantom()!.signAndSendTransaction(tx);
      setSig(signature);
      setMsg("Sent. Waiting for confirmation…");
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await fetch(`/api/real/status?sig=${signature}`).then((r) => r.json());
        if (s.failed) return setMsg("Transaction failed. Check Solscan.");
        if (s.status === "confirmed" || s.status === "finalized") { setMsg("Done. Fee accounts created."); setTimeout(load, 15000); return; }
      }
      setMsg("Not confirmed (the network may have dropped it). Nothing was spent — tap the button again.");
    } catch (e: any) {
      setMsg(e?.message ?? "Error");
    }
  };

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <p className="eyebrow">Admin</p>
      <h1 style={{ fontSize: 32, marginBottom: 16 }}>Fee account setup</h1>
      {!cfg ? <p className="muted">Loading…</p> : !cfg.feeWallet ? <p className="muted">FEE_WALLET is not set.</p> : (
        <div className="card grid">
          <div className="small">Fee wallet: <span className="mono">{cfg.feeWallet}</span></div>
          <div className="summary mono">
            <div><span>USDC account</span><span>{cfg.feeAccounts.usdc.ready ? "✓ ready" : "missing"}</span></div>
            <div><span>wSOL account</span><span>{cfg.feeAccounts.sol.ready ? "✓ ready" : "missing"}</span></div>
          </div>
          <p className="tiny dim" style={{ margin: 0 }}>Creating each account costs about 0.002 SOL in refundable rent, paid by the connected wallet.</p>
          <button className="btn full" onClick={run}>{wallet ? "Create missing fee accounts" : "Connect Phantom"}</button>
          {msg && <p className="small" style={{ margin: 0 }}>{msg} {sig && <a className="link" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">Solscan ↗</a>}</p>}
        </div>
      )}
    </div>
  );
}
