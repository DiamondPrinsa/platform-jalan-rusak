import Link from "next/link";
import { z } from "zod";
import { CommentStatus } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { readCommentStatus, searchValue, type SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { listCommentsForModeration, permittedModerationActions } from "@/features/comments/comment.service";
import { InvalidCommentCursorError } from "@/features/comments/comment.types";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminMutationForm } from "../_components/admin-client";
import { AdminTime, EmptyState, ReportLink, StatusBadge, Table, adminLabel } from "../_components/admin-ui";

const path = "/admin/comments";
const actions = { approve: "Setujui", reject: "Tolak", hide: "Sembunyikan" };

async function Comments({ admin, params }: { admin: CurrentAdmin; params: SearchParams }) {
  const status = readCommentStatus(params);
  const cursor = searchValue(params, "cursor", z.string().max(300));
  let result;
  try {
    result = await listCommentsForModeration(admin, cursor, 15, status);
  } catch (error) {
    if (!(error instanceof InvalidCommentCursorError)) throw error;
    return <EmptyState>Tautan halaman komentar tidak valid. <Link className="admin-link" href={`${path}?status=${status}`}>Buka halaman awal</Link></EmptyState>;
  }
  return <>
    <nav className="admin-tabs" aria-label="Status moderasi">
      {Object.values(CommentStatus).map((value) => <Link className="admin-button admin-secondary" key={value}
        href={`${path}?status=${value}`} aria-current={status === value ? "page" : undefined}>
        {value === "PENDING" ? "Menunggu moderasi" : adminLabel(value)}
      </Link>)}
    </nav>
    {result.items.length ? <Table label="Antrean komentar" columns={["Komentar", "Laporan", "Waktu", "Status", "Tindakan"]}>
      {result.items.map((item) => <tr key={item.id}>
        <td className="admin-comment-body"><strong>{item.displayName}</strong><p className="admin-prose">{item.content}</p></td>
        <td><ReportLink report={item.report} /></td>
        <td><AdminTime value={item.createdAt} />
          {item.status !== "PENDING" && <div className="admin-muted">Diperbarui <AdminTime value={item.updatedAt} /></div>}</td>
        <td><StatusBadge status={item.status} label={item.status === "PENDING" ? "Menunggu moderasi" : undefined} /></td>
        <td><details className="admin-inline-details"><summary>Moderasi</summary>
          <AdminMutationForm endpoint={`/api/admin/comments/${item.id}/moderate`} kind="comment"
            values={{ expectedStatus: item.status }} label="Simpan keputusan" confirmation="Simpan keputusan moderasi komentar ini?"
            success="Keputusan moderasi tersimpan.">
            <label>Keputusan<select name="action" required defaultValue="">
              <option value="">Pilih tindakan</option>
              {permittedModerationActions(item.status).map((action) => <option key={action} value={action}>{actions[action]}</option>)}
            </select></label>
            <label>Alasan (opsional)<textarea name="reason" maxLength={500} /></label>
          </AdminMutationForm>
        </details></td>
      </tr>)}
    </Table> : <EmptyState>Tidak ada komentar dengan status ini.</EmptyState>}
    {(cursor || result.nextCursor) && <nav className="admin-pagination" aria-label="Halaman komentar">
      {cursor && <Link className="admin-button admin-secondary" href={`${path}?status=${status}`}>Halaman awal</Link>}
      {result.nextCursor && <Link className="admin-button admin-secondary"
        href={`${path}?status=${status}&cursor=${encodeURIComponent(result.nextCursor)}`}>Berikutnya</Link>}
    </nav>}
  </>;
}

export default function AdminCommentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Moderasi komentar" description="Tinjau komentar warga. Keputusan tersimpan di log audit."
    permission="comments.moderate" render={async (admin) => <Comments admin={admin} params={await searchParams} />} />;
}
