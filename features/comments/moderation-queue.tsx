"use client";

import { useState } from "react";

interface PendingComment {
  id: string;
  displayName: string;
  content: string;
  createdAt: string | Date;
  report: { publicCode: string; title: string };
}

export function ModerationQueue({ initialItems }: { initialItems: PendingComment[] }) {
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function moderate(commentId: string, action: "approve" | "reject") {
    setBusyId(commentId);
    setError("");
    try {
      const response = await fetch(`/api/admin/comments/${commentId}/moderate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Komentar belum dapat dimoderasi.");
      setItems((current) => current.filter((item) => item.id !== commentId));
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Komentar belum dapat dimoderasi.");
    } finally {
      setBusyId(null);
    }
  }

  return <div className="mt-5 grid gap-4">
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {items.length === 0 ? <p className="text-sm text-zinc-600">Tidak ada komentar yang menunggu moderasi.</p> : items.map((item) => <article key={item.id} className="rounded-md border border-zinc-200 p-4">
      <p className="text-xs text-zinc-500">{item.report.publicCode} · {item.report.title}</p>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2"><strong>{item.displayName}</strong><time className="text-xs text-zinc-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}</time></div>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.content}</p>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={busyId !== null} onClick={() => moderate(item.id, "approve")} className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-60">Setujui</button>
        <button type="button" disabled={busyId !== null} onClick={() => moderate(item.id, "reject")} className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium disabled:opacity-60">Tolak</button>
      </div>
    </article>)}
  </div>;
}
