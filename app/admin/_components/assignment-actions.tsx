import type { AssignmentStatus } from "@/generated/prisma/enums";
import { permittedAssignmentStatuses } from "@/features/admin-workflows/report-assignment.service";
import { AdminMutationForm } from "./admin-client";
import { enumOptions } from "./admin-ui";

export function AssignmentStatusForm({ reportId, assignmentId, status }: {
  reportId: string; assignmentId: string; status: AssignmentStatus;
}) {
  const options = enumOptions(permittedAssignmentStatuses(status));
  if (!options.length) return null;
  return <AdminMutationForm endpoint={`/api/admin/reports/${reportId}/assignment`} kind="assignment"
    values={{ action: "update_status", assignmentId, expectedStatus: status }} label="Simpan status"
    confirmation="Perbarui status penugasan ini?" success="Status penugasan diperbarui.">
    <label>Status penugasan<select name="status" required defaultValue="">
      <option value="">Pilih status</option>
      {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>
  </AdminMutationForm>;
}

export function AssignOperatorForm({ reportId, active, operators }: {
  reportId: string;
  active?: { id: string; admin: { id: string } };
  operators: { id: string; user: { name: string } }[];
}) {
  const available = operators.filter(({ id }) => id !== active?.admin.id);
  if (!available.length) return <p className="admin-muted">Tidak ada operator aktif yang dapat dipilih.</p>;
  return <AdminMutationForm endpoint={`/api/admin/reports/${reportId}/assignment`} kind="assignment"
    values={active ? { action: "reassign", assignmentId: active.id } : { action: "assign" }}
    label={active ? "Ganti operator" : "Tugaskan operator"}
    confirmation={active ? "Batalkan penugasan aktif dan tugaskan laporan kepada operator baru?" : "Tugaskan laporan ini kepada operator yang dipilih?"}
    success="Penugasan operator tersimpan.">
    <label>Operator aktif<select name="operatorId" required defaultValue="">
      <option value="">Pilih operator</option>
      {available.map(({ id, user }) => <option key={id} value={id}>{user.name}</option>)}
    </select></label>
  </AdminMutationForm>;
}
