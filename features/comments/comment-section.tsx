"use client";

import { useState } from "react";

interface PublicComment {
  displayName: string;
  content: string;
  createdAt: string | Date;
}

interface Props {
  publicCode: string;
  initialComments: PublicComment[];
  initialCursor: string | null;
}

export function CommentSection({ publicCode, initialComments, initialCursor }: Props) {
  const [comments, setComments] = useState(initialComments);
  const [cursor, setCursor] = useState(initialCursor);
  const [displayName, setDisplayName] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/public/reports/${encodeURIComponent(publicCode)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, content, website: "" }),
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Komentar belum dapat dikirim. Silakan coba lagi.");
      setMessage(result.message ?? "Komentar berhasil dikirim dan sedang menunggu moderasi.");
      setDisplayName("");
      setContent("");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Komentar belum dapat dikirim. Silakan coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const response = await fetch(`/api/public/reports/${encodeURIComponent(publicCode)}/comments?cursor=${encodeURIComponent(cursor)}`);
      const result = await response.json() as { data?: { items: PublicComment[]; nextCursor: string | null } };
      if (!response.ok || !result.data) throw new Error("Komentar berikutnya belum dapat dimuat.");
      setComments((current) => [...current, ...result.data!.items]);
      setCursor(result.data.nextCursor);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Komentar berikutnya belum dapat dimuat.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="detail-card mt-5" aria-labelledby="comments-heading">
      <span className="eyebrow">Tanggapan warga</span>
      <h2 id="comments-heading">Komentar</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Komentar ditinjau sebelum ditampilkan kepada publik.</p>
      <form className="mt-5 grid gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-sm font-semibold" htmlFor="comment-name">
          Nama tampilan
          <input id="comment-name" required minLength={2} maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="rounded-md border border-[var(--line)] bg-white px-3 py-2 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold" htmlFor="comment-content">
          Komentar
          <textarea id="comment-content" required minLength={3} maxLength={2000} rows={4} value={content} onChange={(event) => setContent(event.target.value)} className="resize-y rounded-md border border-[var(--line)] bg-white px-3 py-2 font-normal" />
          <span className="text-right text-xs font-normal text-[var(--muted)]">{content.length}/2.000 karakter</span>
        </label>
        <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
          <label htmlFor="comment-website">Biarkan kolom ini kosong</label>
          <input id="comment-website" name="website" tabIndex={-1} autoComplete="off" value="" readOnly />
        </div>
        {message && <p role="status" className="text-sm text-green-800">{message}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="button button-primary w-fit disabled:cursor-wait disabled:opacity-60">{busy ? "Mengirim…" : "Kirim komentar"}</button>
      </form>
      <div className="mt-7 border-t border-[var(--line)] pt-5">
        {comments.length === 0 ? <p className="text-sm text-[var(--muted)]">Belum ada komentar. Jadilah yang pertama memberikan tanggapan.</p> : (
          <ol className="grid gap-4">
            {comments.map((comment, index) => <li key={`${comment.createdAt}-${index}`} className="rounded-lg bg-white p-4 ring-1 ring-[var(--line)]">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><strong>{comment.displayName}</strong><time className="text-xs text-[var(--muted)]" dateTime={new Date(comment.createdAt).toISOString()}>{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(comment.createdAt))}</time></div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{comment.content}</p>
            </li>)}
          </ol>
        )}
        {cursor && <button type="button" onClick={loadMore} disabled={loadingMore} className="button button-outline mt-4 disabled:opacity-60">{loadingMore ? "Memuat…" : "Muat komentar lainnya"}</button>}
      </div>
    </section>
  );
}
