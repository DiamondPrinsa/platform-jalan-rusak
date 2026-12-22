import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";
import { listCommentsForModeration } from "@/features/comments/comment.service";
import { ModerationQueue } from "@/features/comments/moderation-queue";
import { requirePermission } from "@/lib/authorization/guards";

export default async function AdminCommentsPage() {
  const admin = await requirePermission("comments.moderate");
  const pending = await listCommentsForModeration(admin, undefined, 20);
  return (
    <AdminProtectedShell
      title="Moderasi Komentar"
      permission="comments.moderate"
      description="Tinjau komentar warga sebelum diterbitkan. Setiap keputusan dicatat dalam audit log."
    ><ModerationQueue initialItems={pending.items} /></AdminProtectedShell>
  );
}
