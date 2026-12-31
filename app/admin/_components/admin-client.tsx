"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { assignmentInputSchema, handlingInputSchema, verificationInputSchema } from "@/features/admin-workflows/workflow.schemas";
import { moderateCommentSchema } from "@/features/comments/comment.schemas";
import { MAX_IMAGE_BYTES } from "@/features/public-reporting/public-limits";

type LinkItem = { href: string; label: string };
const feedbackEvent = "admin:feedback";

export function AdminNavigation({ items }: { items: LinkItem[] }) {
  const pathname = usePathname();
  const mobile = useRef<HTMLDetailsElement>(null);
  const links = (onClick?: () => void) => items.map(({ href, label }) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return <Link key={href} className={active ? "admin-nav-active" : undefined} href={href}
      aria-current={active ? "page" : undefined} onClick={onClick}>{label}</Link>;
  });
  return <aside className="admin-sidebar">
    <a className="admin-skip" href="#admin-main">Lewati ke konten</a>
    <Link href="/admin/dashboard" className="admin-brand">
      <span aria-hidden="true">JR</span><span>Jalan Rusak<small>Panel administrator</small></span>
    </Link>
    <nav className="admin-desktop-nav" aria-label="Menu administrator">{links()}</nav>
    <details ref={mobile} className="admin-mobile-nav">
      <summary>Menu administrator</summary>
      <nav aria-label="Menu administrator seluler">{links(() => { if (mobile.current) mobile.current.open = false; })}</nav>
    </details>
    <Link href="/reports" className="admin-public-link">Lihat laporan publik <span aria-hidden="true">↗</span></Link>
  </aside>;
}

export function AdminFeedback() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    const listener = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    window.addEventListener(feedbackEvent, listener);
    return () => window.removeEventListener(feedbackEvent, listener);
  }, []);
  return <div aria-live="polite">{message && <div className="admin-feedback">
    <span>{message}</span><button type="button" className="admin-text-button" onClick={() => setMessage("")}>Tutup</button>
  </div>}</div>;
}

export function FilterForm({ path, children, label = "Terapkan filter", clearPath = path }: {
  path: string; children: ReactNode; label?: string; clearPath?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) query.set(key, value.trim());
    }
    start(() => router.push(query.size ? `${path}?${query}` : path));
  }
  return <form action={path} method="get" className="admin-filters" onSubmit={submit} aria-busy={pending}>
    {children}
    <div className="admin-form-actions">
      <button className="admin-button" disabled={pending}>{pending ? "Memuat…" : label}</button>
      <Link className="admin-button admin-secondary" href={clearPath}>Reset</Link>
    </div>
  </form>;
}

const schemas = {
  verification: verificationInputSchema, handling: handlingInputSchema,
  assignment: assignmentInputSchema, comment: moderateCommentSchema,
};

export function AdminMutationForm({
  endpoint, kind, method = "PATCH", values = {}, children, label, confirmation, success, danger = false,
}: {
  endpoint: string;
  kind?: keyof typeof schemas | "image";
  method?: "PATCH" | "POST";
  values?: Record<string, string>;
  children?: ReactNode;
  label: string;
  confirmation: string;
  success: string;
  danger?: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; conflict?: boolean }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const prepared = useRef<{ body: BodyInit; type: string } | null>(null);
  const submitting = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const pending = busy || refreshing;

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || pending) return;
    setFeedback(undefined);
    const fields = new FormData(event.currentTarget);
    if (kind === "image") {
      const file = fields.get("image");
      if (!(file instanceof File) || !file.size || file.size > MAX_IMAGE_BYTES ||
          !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        setFeedback({ message: "Pilih foto JPEG, PNG, atau WebP dalam batas ukuran unggah." });
        return;
      }
      prepared.current = { body: file, type: file.type };
    } else {
      const payload = { ...values };
      for (const [name, value] of fields) {
        if (typeof value === "string" && value.trim()) payload[name] = value;
      }
      if (kind && !schemas[kind].safeParse(payload).success) {
        setFeedback({ message: "Periksa kembali pilihan dan isian yang diwajibkan." });
        return;
      }
      prepared.current = { body: JSON.stringify(payload), type: "application/json" };
    }
    dialog.current?.showModal();
  }

  async function submit() {
    const request = prepared.current;
    if (!request || submitting.current) return;
    submitting.current = true;
    prepared.current = null;
    setBusy(true);
    dialog.current?.close();
    try {
      const response = await fetch(endpoint, { method, headers: { "Content-Type": request.type }, body: request.body });
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) {
        const data: { error?: string } | null = await response.json().catch(() => null);
        setFeedback({
          message: data?.error ?? "Perubahan belum tersimpan. Coba lagi.",
          conflict: response.status === 409,
        });
        return;
      }
      form.current?.reset();
      window.dispatchEvent(new CustomEvent(feedbackEvent, { detail: success }));
      startRefresh(() => router.refresh());
    } catch {
      setFeedback({ message: "Koneksi terputus. Periksa data sebelum mencoba lagi.", conflict: true });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <form ref={form} className="admin-mutation" onSubmit={prepare} aria-busy={pending}>
    <fieldset disabled={pending}>{children}
      <button className={`admin-button${danger ? " admin-danger" : ""}`}>{pending ? "Memproses…" : label}</button>
    </fieldset>
    {feedback && <div className="admin-error-message" role="alert">{feedback.message} {feedback.conflict &&
      <button type="button" className="admin-text-button" disabled={pending} onClick={() => {
        setFeedback(undefined);
        startRefresh(() => router.refresh());
      }}>Muat ulang data</button>}</div>}
    <dialog ref={dialog} className="admin-dialog" aria-label="Konfirmasi tindakan" onClose={() => { prepared.current = null; }}>
      <h2>Konfirmasi tindakan</h2><p>{confirmation}</p>
      <div className="admin-form-actions">
        <button type="button" className="admin-button admin-secondary" onClick={() => dialog.current?.close()}>Kembali</button>
        <button type="button" className={`admin-button${danger ? " admin-danger" : ""}`} onClick={submit}>Konfirmasi</button>
      </div>
    </dialog>
  </form>;
}
