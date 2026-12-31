import { AdminRole } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { listAdminsForSuperAdmin } from "@/lib/auth/admin-provisioning";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminMutationForm } from "../_components/admin-client";
import { AdminTime, StatusBadge, Table } from "../_components/admin-ui";

async function Admins({ admin }: { admin: CurrentAdmin }) {
  const accounts = await listAdminsForSuperAdmin(admin);
  const activeSuperAdmins = accounts.filter((account) => account.role === "SUPER_ADMIN" && account.isActive).length;
  return <div className="admin-columns">
    <Table label="Akun administrator" columns={["Nama dan email", "Peran", "Status", "Dibuat", "Tindakan"]}>
      {accounts.map((account) => {
        const canDeactivate = account.isActive && account.id !== admin.id &&
          (account.role !== "SUPER_ADMIN" || activeSuperAdmins > 1);
        return <tr key={account.id}>
          <td><strong>{account.name}</strong><div className="admin-muted">{account.email}</div></td>
          <td>{account.role.replaceAll("_", " ")}</td>
          <td><StatusBadge status={account.isActive ? "APPROVED" : "HIDDEN"} label={account.isActive ? "Aktif" : "Nonaktif"} /></td>
          <td><AdminTime value={account.createdAt} /></td>
          <td>{canDeactivate ? <AdminMutationForm endpoint={`/api/admin/admins/${account.id}/deactivate`} method="POST"
            label="Nonaktifkan" confirmation={`Nonaktifkan akun ${account.name} dan akhiri semua sesinya?`}
            success="Akun dinonaktifkan dan sesinya dicabut." danger /> : account.id === admin.id ? "Akun Anda" : "—"}</td>
        </tr>;
      })}
    </Table>
    <section className="admin-panel">
      <h2>Buat akun administrator</h2>
      <AdminMutationForm endpoint="/api/admin/admins" method="POST" label="Buat akun"
        confirmation="Buat akun administrator dengan peran yang dipilih?" success="Akun administrator dibuat.">
        <label>Nama<input type="text" name="name" required minLength={2} maxLength={120} /></label>
        <label>Email<input type="email" name="email" required maxLength={255} autoComplete="off" /></label>
        <label>Kata sandi awal<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
        <label>Peran<select name="role" required defaultValue="">
          <option value="">Pilih peran</option>
          {Object.values(AdminRole).map((role) => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}
        </select></label>
      </AdminMutationForm>
    </section>
  </div>;
}

export default function AdminManagementPage() {
  return <AdminProtectedShell title="Administrator" description="Kelola akun, peran awal, dan akses administrator."
    permission="admins.read" render={(admin) => <Admins admin={admin} />} />;
}
