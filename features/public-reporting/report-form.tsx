"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LocationMap } from "./location-map";
import { MAX_REPORT_IMAGES, MAX_IMAGE_BYTES } from "./public-limits";

type Option = { id: string; name: string };
type Lookups = { categories: Option[]; provinces: Option[] };
type Photo = { id: string; blob: Blob; url: string; storageKey?: string };
type Coordinate = { latitude: number; longitude: number };
const MAX_PHOTOS = MAX_REPORT_IMAGES;

function makeFramedPhoto(video: HTMLVideoElement, location: Coordinate | null): Promise<Blob> {
  const scale = Math.min(1, 2000 / video.videoWidth, 2000 / video.videoHeight);
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  const footer = Math.max(112, Math.round(height * 0.13));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height + footer;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("Peramban tidak dapat memproses foto."));
  context.drawImage(video, 0, 0, width, height);
  context.fillStyle = "#163b32";
  context.fillRect(0, height, width, footer);
  context.fillStyle = "#d3ee69";
  context.fillRect(Math.round(width * 0.04), height + Math.round(footer * 0.2), Math.max(4, Math.round(width * 0.012)), Math.round(footer * 0.58));
  const left = Math.round(width * 0.075);
  context.fillStyle = "#ffffff";
  context.font = `700 ${Math.max(16, Math.round(footer * 0.22))}px Arial`;
  context.fillText("FOTO LAPORAN JALAN RUSAK", left, height + Math.round(footer * 0.42));
  context.fillStyle = "#c8d8d2";
  context.font = `${Math.max(12, Math.round(footer * 0.13))}px Arial`;
  const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date());
  context.fillText(`Waktu perangkat: ${date}${location ? ` · Koordinat ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : " · Lokasi belum ditambahkan"}`, left, height + Math.round(footer * 0.72), width - left * 2);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Foto gagal diproses.")), "image/jpeg", 0.88));
}

export function ReportForm({ lookups }: { lookups: Lookups }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const photosRef = useRef<Photo[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [retakeId, setRetakeId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [regencies, setRegencies] = useState<Option[]>([]);
  const [districts, setDistricts] = useState<Option[]>([]);
  const [villages, setVillages] = useState<Option[]>([]);
  const [provinceId, setProvinceId] = useState("");
  const [regencyId, setRegencyId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [villageId, setVillageId] = useState("");
  const [coordinate, setCoordinate] = useState<Coordinate | null>(null);
  const [manualLatitude, setManualLatitude] = useState("");
  const [manualLongitude, setManualLongitude] = useState("");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState("MANUAL");
  const [locationMessage, setLocationMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [completedCode, setCompletedCode] = useState("");
  const [submissionKey, setSubmissionKey] = useState("");
  photosRef.current = photos;

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
    setRetakeId(null);
  }
  useEffect(() => () => { streamRef.current?.getTracks().forEach((track) => track.stop()); photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.url)); }, []);
  useEffect(() => { if (cameraOpen && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current; }, [cameraOpen]);
  useEffect(() => {
    fetch("/api/guest/session", { cache: "no-store" }).catch(() => undefined);
  }, []);
  async function loadRegions(type: string, parentId: string, setter: (options: Option[]) => void) {
    if (!parentId) { setter([]); return; }
    const response = await fetch(`/api/public/lookups?type=${type}&parent=${encodeURIComponent(parentId)}`);
    if (response.ok) { const body = await response.json(); setter(body.data as Option[]); }
  }
  async function openCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError("Peramban ini belum mendukung kamera. Coba gunakan Safari atau Chrome terbaru."); return; }
    try {
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }); }
      catch { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
      streamRef.current = stream;
      setCameraOpen(true);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setCameraError(name === "NotAllowedError" ? "Izin kamera ditolak. Izinkan akses kamera di pengaturan peramban, lalu coba lagi." : "Kamera tidak tersedia. Pastikan tidak sedang digunakan aplikasi lain.");
    }
  }
  async function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.readyState < 2) { setCameraError("Kamera sedang disiapkan. Coba lagi sebentar."); return; }
    try {
      const blob = await makeFramedPhoto(video, coordinate);
      if (blob.type !== "image/jpeg" || blob.size > MAX_IMAGE_BYTES) throw new Error(`Foto terlalu besar atau tidak valid. Maksimal ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB per foto.`);
      const nextPhoto = { id: retakeId ?? crypto.randomUUID(), blob, url: URL.createObjectURL(blob) };
      if (retakeId) {
        const previous = photos.find((photo) => photo.id === retakeId);
        if (previous) URL.revokeObjectURL(previous.url);
        setPhotos((current) => current.map((photo) => photo.id === retakeId ? nextPhoto : photo));
      } else setPhotos((current) => [...current, nextPhoto]);
      setRetakeId(null);
      setSubmissionKey("");
      stopCamera();
      setCameraError("");
    } catch (error) { setCameraError(error instanceof Error ? error.message : "Foto gagal diproses."); }
  }
  function removePhoto(photoId: string) {
    setSubmissionKey("");
    setPhotos((current) => { const photo = current.find((item) => item.id === photoId); if (photo) URL.revokeObjectURL(photo.url); return current.filter((item) => item.id !== photoId); });
  }
  function retakePhoto(photoId: string) {
    setSubmissionKey("");
    setRetakeId(photoId);
    void openCamera();
  }
  function getGps() {
    setSubmissionKey("");
    setLocationMessage("Meminta lokasi perangkat…");
    if (!navigator.geolocation) { setLocationMessage("Peramban ini tidak mendukung GPS. Anda tetap bisa memilih titik pada peta atau mengisi alamat."); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      setCoordinate({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setManualLatitude(String(position.coords.latitude));
      setManualLongitude(String(position.coords.longitude));
      setAccuracy(position.coords.accuracy);
      setLocationSource((current) => current === "MAP" ? "GPS_AND_MAP" : "GPS");
      setLocationMessage(`Lokasi perangkat didapat dengan perkiraan akurasi ±${Math.round(position.coords.accuracy)} meter.`);
    }, (error) => setLocationMessage(error.code === error.PERMISSION_DENIED ? "Izin lokasi ditolak. Pilih titik di peta atau isi lokasi secara manual." : error.code === error.TIMEOUT ? "Pencarian lokasi terlalu lama. Coba lagi atau pilih titik di peta." : "Lokasi perangkat tidak tersedia. Anda tetap bisa memilih titik di peta."), { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }
  function setMapCoordinate(value: Coordinate) {
    setSubmissionKey("");
    setCoordinate(value);
    setManualLatitude(String(value.latitude));
    setManualLongitude(String(value.longitude));
    setAccuracy(null);
    setLocationSource((current) => current === "GPS" ? "GPS_AND_MAP" : "MAP");
    setLocationMessage("Titik lokasi dipilih pada peta.");
  }
  function setManualCoordinate(axis: "latitude" | "longitude", raw: string) {
    setSubmissionKey("");
    setLocationSource("MANUAL");
    setAccuracy(null);
    const nextLatitude = axis === "latitude" ? raw : manualLatitude;
    const nextLongitude = axis === "longitude" ? raw : manualLongitude;
    if (axis === "latitude") setManualLatitude(raw); else setManualLongitude(raw);
    const latitude = nextLatitude === "" ? null : Number(nextLatitude);
    const longitude = nextLongitude === "" ? null : Number(nextLongitude);
    setCoordinate(latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    if (photos.length < 1 || photos.length > MAX_PHOTOS) { setMessage(`Ambil 1 sampai ${MAX_PHOTOS} foto menggunakan kamera.`); return; }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const requestId = submissionKey || crypto.randomUUID();
      setSubmissionKey(requestId);
      const images = [];
      for (let index = 0; index < photos.length; index += 1) {
        const photo = photos[index];
        if (!photo) continue;
        if (photo.storageKey) { images.push({ storageKey: photo.storageKey }); continue; }
        setMessage(`Mengunggah foto ${index + 1} dari ${photos.length}…`);
        const imageData = new FormData();
        imageData.set("image", new File([photo.blob], `foto-${index + 1}.jpg`, { type: "image/jpeg" }));
        const response = await fetch("/api/public/uploads", { method: "POST", body: imageData });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Foto gagal diunggah.");
        const storageKey = body.data.storageKey as string;
        images.push({ storageKey });
        setPhotos((current) => current.map((item) => item.id === photo.id ? { ...item, storageKey } : item));
      }
      setMessage("Mengirim laporan…");
      const payload = {
        requestId, title: String(form.get("title") ?? ""), description: String(form.get("description") ?? ""), categoryId: String(form.get("categoryId") ?? ""),
        address: String(form.get("address") ?? ""), landmark: String(form.get("landmark") ?? ""), provinceId, regencyId, districtId, villageId,
        latitude: coordinate?.latitude ?? null, longitude: coordinate?.longitude ?? null, locationSource, accuracyMeters: accuracy, images,
      };
      const response = await fetch("/api/public/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Laporan gagal dikirim.");
      setCompletedCode(body.data.publicCode as string);
      setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Terjadi kesalahan. Periksa koneksi dan coba lagi."); }
    finally { setBusy(false); }
  }

  if (completedCode) return <section className="success-card"><span className="success-check" aria-hidden="true">✓</span><span className="eyebrow">Terima kasih sudah peduli</span><h2>Laporan berhasil dikirim</h2><p>Laporan <strong>{completedCode}</strong> sudah dipublikasikan dan menunggu verifikasi.</p><div className="success-actions"><Link className="button button-primary" href={`/reports/${completedCode}`}>Lihat laporan</Link><Link className="button button-light" href="/reports">Jelajahi laporan lain</Link></div></section>;

  return <form className="report-form" onSubmit={submit} onChange={() => setSubmissionKey("")}>
    <section className="form-section"><div className="form-section-heading"><span>01</span><div><h2>Ceritakan kerusakannya</h2><p>Berikan informasi yang jelas agar kondisi jalan mudah dipahami.</p></div></div><div className="form-grid"><label className="form-control form-wide"><span>Judul laporan <b>*</b></span><input name="title" required minLength={8} maxLength={200} placeholder="Contoh: Jalan berlubang di depan Pasar Melati" /></label><label className="form-control"><span>Jenis kerusakan <b>*</b></span><select name="categoryId" required defaultValue=""><option value="" disabled>Pilih jenis kerusakan</option>{lookups.categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label className="form-control form-wide"><span>Deskripsi <b>*</b></span><textarea name="description" rows={4} minLength={5} maxLength={10000} required placeholder="Jelaskan kondisi, ukuran, atau dampak kerusakan bagi pengguna jalan…" /></label></div></section>
    <section className="form-section"><div className="form-section-heading"><span>02</span><div><h2>Di mana lokasinya?</h2><p>GPS tidak wajib. Anda bisa memilih titik di peta atau mengisi alamat.</p></div></div><div className="location-actions"><button className="button button-outline" type="button" onClick={getGps}>◎ Gunakan lokasi perangkat</button><span>Lokasi perangkat hanya diminta setelah Anda menekan tombol.</span></div>{locationMessage && <p className="inline-message" role="status">{locationMessage}</p>}<LocationMap value={coordinate} onChange={setMapCoordinate} /><div className="form-grid location-fields"><label className="form-control form-wide"><span>Alamat jalan <b>*</b></span><input name="address" required minLength={5} maxLength={2000} placeholder="Nama jalan, nomor, atau ruas jalan" /></label><label className="form-control form-wide"><span>Patokan terdekat</span><input name="landmark" maxLength={255} placeholder="Contoh: sekitar 100 meter dari sekolah" /></label><label className="form-control"><span>Provinsi <b>*</b></span><select required value={provinceId} onChange={(event) => { const value = event.target.value; setProvinceId(value); setRegencyId(""); setDistrictId(""); setVillageId(""); void loadRegions("regencies", value, setRegencies); setDistricts([]); setVillages([]); }}><option value="">Pilih provinsi</option>{lookups.provinces.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label className="form-control"><span>Kabupaten / kota <b>*</b></span><select required disabled={!provinceId} value={regencyId} onChange={(event) => { const value = event.target.value; setRegencyId(value); setDistrictId(""); setVillageId(""); void loadRegions("districts", value, setDistricts); setVillages([]); }}><option value="">Pilih kabupaten/kota</option>{regencies.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label className="form-control"><span>Kecamatan (opsional)</span><select disabled={!regencyId} value={districtId} onChange={(event) => { const value = event.target.value; setDistrictId(value); setVillageId(""); void loadRegions("villages", value, setVillages); }}><option value="">Pilih kecamatan</option>{districts.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label className="form-control"><span>Desa / kelurahan (opsional)</span><select disabled={!districtId} value={villageId} onChange={(event) => setVillageId(event.target.value)}><option value="">Pilih desa/kelurahan</option>{villages.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label className="form-control"><span>Lintang (opsional)</span><input type="number" step="any" min="-90" max="90" value={manualLatitude} onChange={(event) => setManualCoordinate("latitude", event.target.value)} placeholder="Contoh: -6.200000" /></label><label className="form-control"><span>Bujur (opsional)</span><input type="number" step="any" min="-180" max="180" value={manualLongitude} onChange={(event) => setManualCoordinate("longitude", event.target.value)} placeholder="Contoh: 106.816666" /></label></div>{coordinate && <p className="coordinate-readout">Koordinat pilihan: {coordinate.latitude.toFixed(6)}, {coordinate.longitude.toFixed(6)}{accuracy !== null && ` · Akurasi GPS ±${Math.round(accuracy)} m`}</p>}</section>
    <section className="form-section"><div className="form-section-heading"><span>03</span><div><h2>Ambil foto kondisi jalan</h2><p>Foto diambil langsung dari kamera dan diberi bingkai laporan. Tidak ada unggahan galeri.</p></div></div><div className="camera-box">{cameraOpen ? <div className="camera-live"><video ref={videoRef} autoPlay playsInline muted aria-label="Pratinjau kamera"/><div className="camera-frame" aria-hidden="true"><b>FOTO LAPORAN JALAN RUSAK</b><small>Waktu dan lokasi ditambahkan saat foto diambil</small></div><button type="button" className="camera-close" onClick={stopCamera} aria-label="Tutup kamera">×</button><button type="button" className="button button-primary camera-capture" onClick={capturePhoto}>Ambil foto</button></div> : <div className="camera-empty"><span aria-hidden="true">▣</span><h3>Foto kondisi jalan</h3><p>Posisikan kerusakan agar terlihat jelas. Maksimal {MAX_PHOTOS} foto, {Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB per foto.</p><button className="button button-primary" type="button" disabled={photos.length >= MAX_PHOTOS} onClick={openCamera}>{photos.length ? "Ambil foto lagi" : "Buka kamera"}</button></div>}</div>{cameraError && <p className="form-error" role="alert">{cameraError}</p>}<div className="photo-grid">{photos.map((photo, index) => <figure className="photo-preview" key={photo.id}><img src={photo.url} alt={`Pratinjau foto laporan ${index + 1}`} /><figcaption>Foto {index + 1}{photo.storageKey ? " · tersimpan sementara" : ""}<button type="button" onClick={() => retakePhoto(photo.id)} aria-label={`Ambil ulang foto ${index + 1}`}>Ambil ulang</button><button type="button" onClick={() => removePhoto(photo.id)} aria-label={`Hapus foto ${index + 1}`}>Hapus</button></figcaption></figure>)}</div></section>
    <div className="submit-panel" aria-busy={busy}><p>Dengan mengirim laporan, Anda menyetujui foto dan informasi lokasi ditampilkan kepada publik.</p>{message && <p className="form-error" role="status">{message}</p>}<button className="button button-primary submit-button" type="submit" disabled={busy}>{busy ? <><span className="button-loading-dot" aria-hidden="true"/> Mengirim laporan…</> : <>Kirim laporan jalan <span aria-hidden="true">→</span></>}</button></div>
  </form>;
}
