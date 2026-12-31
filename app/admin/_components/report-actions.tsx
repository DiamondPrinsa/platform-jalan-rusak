"use client";

import { useState } from "react";
import type { HandlingStatus } from "@/generated/prisma/enums";
import { AdminMutationForm } from "./admin-client";

interface PrimaryOption { id: string; publicCode: string; title: string }
interface HandlingOption { id: HandlingStatus; name: string }

export function VerificationForm({ endpoint, primaries }: { endpoint: string; primaries: PrimaryOption[] }) {
  const [action, setAction] = useState("verify");
  const confirmations: Record<string, string> = {
    verify: "Tandai laporan ini sebagai terverifikasi?",
    reject: "Tolak laporan ini dan simpan alasannya pada riwayat?",
    mark_duplicate: "Hubungkan laporan ini dengan laporan utama yang dipilih?",
  };
  return <AdminMutationForm endpoint={endpoint} kind="verification" label="Simpan keputusan"
    confirmation={confirmations[action]!} success="Keputusan verifikasi tersimpan." danger={action === "reject"}>
    <label>Keputusan<select name="action" value={action} onChange={(event) => setAction(event.target.value)}>
      <option value="verify">Verifikasi laporan</option>
      <option value="reject">Tolak laporan</option>
      <option value="mark_duplicate">Tandai duplikat</option>
    </select></label>
    {action === "reject" && <label>Alasan penolakan<textarea name="reason" required maxLength={2000} /></label>}
    {action === "mark_duplicate" && <label>Laporan utama<select name="primaryReportId" required defaultValue="">
      <option value="">Pilih laporan utama</option>
      {primaries.map((report) => <option key={report.id} value={report.id}>{report.publicCode} · {report.title}</option>)}
    </select></label>}
  </AdminMutationForm>;
}

export function HandlingForm({ endpoint, current, options, photos }: {
  endpoint: string;
  current: HandlingStatus;
  options: HandlingOption[];
  photos: { id: string; name: string }[];
}) {
  const [status, setStatus] = useState("");
  const reasonRequired = status === "CANCELLED" || current === "COMPLETED";
  const confirmedLabel = options.find((option) => option.id === status)?.name;
  return <AdminMutationForm endpoint={endpoint} kind="handling" values={{ expectedStatus: current }} label="Simpan penanganan"
    confirmation={`Simpan perubahan penanganan ke “${confirmedLabel ?? "status yang dipilih"}”?`}
    success="Status penanganan diperbarui." danger={status === "CANCELLED"}>
    <label>Status berikutnya<select name="status" required value={status} onChange={(event) => setStatus(event.target.value)}>
      <option value="">Pilih status</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select></label>
    {status === "COMPLETED" && <label>Foto penyelesaian<select name="completionImageId" required defaultValue="">
      <option value="">{photos.length ? "Pilih foto" : "Unggah foto penyelesaian terlebih dahulu"}</option>
      {photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.name}</option>)}
    </select></label>}
    {status && <label>{reasonRequired ? "Alasan" : "Catatan (opsional)"}<textarea name="reason" required={reasonRequired} maxLength={2000} /></label>}
  </AdminMutationForm>;
}
