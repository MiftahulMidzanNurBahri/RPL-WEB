import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, ImagePlus, RotateCcw, ShieldCheck, Upload, X } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DropOffPoints, ItemCategories, CampusLocations } from "../../../../packages/shared/src/index.js";
import { apiRequest, type ApiData, type ApiItem } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { CategoryPlaceholder } from "../components/CategoryPlaceholder";
import { DemoPresets, presetImageUrl, presetToFile } from "./demoPresets";
import { clearReportDraft, readReportDraft, saveReportDraft } from "./reportDraft";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

const ProofPromptsByCategory: Record<string, string[]> = {
  "Elektronik & Gadget": [
    "No. Seri / IMEI: ",
    "Wallpaper / Layar Kunci: ",
    "Stiker / Goresan Unik: ",
    "Kelengkapan / Casing: "
  ],
  "KTM & Dompet": [
    "Nama / NIM di Kartu: ",
    "Daftar Kartu di Dalam: ",
    "Warna / Bahan Bagian Dalam: ",
    "Foto / Catatan Khusus: "
  ],
  "Kunci Kendaraan": [
    "Merek / Tipe Kendaraan: ",
    "Bentuk Gantungan Kunci: ",
    "Jumlah Anak Kunci: "
  ],
  "Buku & Dokumen Kuliah": [
    "Nama Pemilik di Sampul: ",
    "Mata Kuliah / Topik: ",
    "Catatan / Pembatas Halaman: "
  ],
  "Pakaian & Jaket Almamater": [
    "Ukuran & Inisial Nama: ",
    "Isi di Dalam Saku: ",
    "Tanda / Jahitan Khusus: "
  ],
  Kacamata: [
    "Ukuran Lensa (Minus/Silinder): ",
    "Merek di Gagang: ",
    "Warna Hardcase / Lap: "
  ],
  Lainnya: [
    "Merek & Warna Detail: ",
    "Stiker / Tanda Nama: ",
    "Isi di Dalam Barang: "
  ]
};

interface ReportFormData {
  title: string;
  category: string;
  reportType: "lost" | "found";
  description: string;
  additionalInfo: string;
  location: string;
  dropOffPoint: string;
  incidentDate: string;
  incidentTime: string;
  meetUpTime: string;
}

function todayLocalDate(): string {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const operatingHoursError =
  "Waktu penyerahan/pertemuan harus antara 09:00 dan 19:00 WIB. Pilih waktu pada rentang tersebut atau jadwalkan penyerahan pada hari operasional kampus.";

function createBlankForm(
  reportType: "lost" | "found" = "lost",
  prefillTitle = "",
  prefillLocation = ""
): ReportFormData {
  return {
    title: prefillTitle,
    category: ItemCategories[0],
    reportType,
    description: "",
    additionalInfo: "",
    location: prefillLocation,
    dropOffPoint: "",
    incidentDate: todayLocalDate(),
    incidentTime: "",
    meetUpTime: ""
  };
}

function hasMeaningfulInput(
  data: ReportFormData,
  noPhoto: boolean,
  presetId: string | null,
  prefillTitle = "",
  prefillLocation = ""
): boolean {
  return Boolean(
    (data.title.trim() && data.title !== prefillTitle) ||
    data.description.trim() ||
    data.additionalInfo.trim() ||
    (data.location.trim() && data.location !== prefillLocation) ||
    data.dropOffPoint.trim() ||
    data.incidentTime.trim() ||
    data.meetUpTime.trim() ||
    data.category !== ItemCategories[0] ||
    data.incidentDate !== todayLocalDate() ||
    noPhoto ||
    presetId !== null
  );
}

export function ReportPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const requestedType = searchParams.get("type") === "found" ? "found" : "lost";
  const requestedTitle = searchParams.get("title") ?? "";
  const requestedLocation = searchParams.get("location") ?? "";
  const maxIncidentDate = todayLocalDate();

  const [form, setForm] = useState<ReportFormData>(() =>
    createBlankForm(requestedType, requestedTitle, requestedLocation)
  );
  const [file, setFile] = useState<File | null>(null);
  const [noPhotoProof, setNoPhotoProof] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [existingImage, setExistingImage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [restoredPhotoReminder, setRestoredPhotoReminder] = useState<string | null>(null);
  const [draftInitialized, setDraftInitialized] = useState(false);
  const [initialEditSnapshot, setInitialEditSnapshot] = useState<string | null>(null);
  const proofFieldRef = useRef<HTMLTextAreaElement>(null);
  const skipUnloadGuardRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (!id) {
      skipUnloadGuardRef.current = false;
      setExistingImage(null);
      setInitialEditSnapshot(null);
      setError("");
      setLoading(false);

      if (!user?.id) {
        setForm(createBlankForm(requestedType, requestedTitle, requestedLocation));
        setFile(null);
        setNoPhotoProof(false);
        setSelectedPreset(null);
        setDraftRestored(false);
        setRestoredPhotoReminder(null);
        setDraftInitialized(false);
        return () => {
          active = false;
        };
      }

      const saved = readReportDraft(user.id);
      const validCategory = saved && (ItemCategories as readonly string[]).includes(saved.form.category)
        ? saved.form.category
        : ItemCategories[0];
      const restoredForm: ReportFormData | null = saved
        ? {
            ...saved.form,
            title: saved.form.title || requestedTitle,
            category: validCategory,
            location: saved.form.location || requestedLocation,
            incidentDate: saved.form.incidentDate || todayLocalDate()
          }
        : null;

      if (saved && restoredForm && hasMeaningfulInput(restoredForm, saved.noPhotoProof, saved.selectedPreset)) {
        setForm(restoredForm);
        setNoPhotoProof(restoredForm.reportType === "lost" && saved.noPhotoProof);
        setSelectedPreset(saved.selectedPreset);
        setDraftRestored(true);
        setRestoredPhotoReminder(saved.hadDevicePhotoName);
        if (saved.selectedPreset) {
          const preset = DemoPresets.find((candidate) => candidate.id === saved.selectedPreset);
          if (preset) {
            void presetToFile(preset)
              .then((presetFile) => {
                if (active) setFile(presetFile);
              })
              .catch(() => {
                if (active) setSelectedPreset(null);
              });
          } else {
            setSelectedPreset(null);
          }
        } else {
          setFile(null);
        }
      } else {
        setForm(createBlankForm(requestedType, requestedTitle, requestedLocation));
        setFile(null);
        setNoPhotoProof(false);
        setSelectedPreset(null);
        setDraftRestored(false);
        setRestoredPhotoReminder(null);
      }

      setDraftInitialized(true);
      return () => {
        active = false;
      };
    }

    skipUnloadGuardRef.current = false;
    setDraftInitialized(false);
    setDraftRestored(false);
    setRestoredPhotoReminder(null);
    setLoading(true);
    setError("");
    apiRequest<ApiData<ApiItem>>(`/api/items/${encodeURIComponent(id)}`)
      .then(({ data }) => {
        if (!active) return;
        if (!data.isMine || data.status === "returned") {
          setError("Laporan ini tidak dapat diubah oleh akun Anda.");
          return;
        }
        const loadedForm: ReportFormData = {
          title: data.title,
          category: data.category ?? ItemCategories[0],
          reportType: data.reportType,
          description: data.description,
          additionalInfo: data.additionalInfo ?? "",
          location: data.location ?? "",
          dropOffPoint: data.dropOffPoint ?? "",
          incidentDate: data.incidentDate?.slice(0, 10) ?? todayLocalDate(),
          incidentTime: data.incidentTime ?? "",
          meetUpTime: data.meetUpTime ?? ""
        };
        setForm(loadedForm);
        setInitialEditSnapshot(JSON.stringify(loadedForm));
        setExistingImage(data.imageUrl);
        setFile(null);
        setNoPhotoProof(data.reportType === "lost" && !data.imageUrl);
        setSelectedPreset(null);
        setDraftInitialized(true);
      })
      .catch(() => {
        if (active) setError("Laporan tidak ditemukan atau Anda tidak memiliki akses.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, requestedType, requestedTitle, requestedLocation, user?.id]);

  useEffect(() => {
    if (id || !draftInitialized || !user?.id || skipUnloadGuardRef.current) return;
    const hasCustomData = hasMeaningfulInput(form, noPhotoProof, selectedPreset, requestedTitle, requestedLocation);
    const devicePhotoName = file && !selectedPreset ? file.name : restoredPhotoReminder;
    if (hasCustomData || file) {
      saveReportDraft(user.id, {
        form,
        noPhotoProof,
        selectedPreset,
        hadDevicePhotoName: devicePhotoName ?? null,
        savedAt: new Date().toISOString()
      });
    } else {
      clearReportDraft(user.id);
      setRestoredPhotoReminder(null);
    }
  }, [id, draftInitialized, user?.id, form, noPhotoProof, selectedPreset, file, restoredPhotoReminder, requestedTitle, requestedLocation]);

  const isDirty = id
    ? Boolean(initialEditSnapshot && (JSON.stringify(form) !== initialEditSnapshot || Boolean(file)))
    : hasMeaningfulInput(form, noPhotoProof, selectedPreset, requestedTitle, requestedLocation) || Boolean(file);

  useEffect(() => {
    if (!isDirty || submitting || skipUnloadGuardRef.current) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, submitting]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const imageUrl = URL.createObjectURL(file);
    setPreview(imageUrl);
    return () => URL.revokeObjectURL(imageUrl);
  }, [file]);

  const update = <Key extends keyof ReportFormData>(key: Key, value: ReportFormData[Key]) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (key === "reportType" && value === "found") {
      setNoPhotoProof(false);
    }
  };

  const hasPhoto = Boolean(file || existingImage);
  const needsAlternativeProof = form.reportType === "lost" && !hasPhoto;
  const proofPrompts = ProofPromptsByCategory[form.category] ?? ProofPromptsByCategory.Lainnya;

  const appendProofPrompt = (promptText: string) => {
    setForm((current) => {
      if (current.additionalInfo.includes(promptText.trim())) return current;
      const prefix = current.additionalInfo.trim() ? `${current.additionalInfo.trimEnd()}\n` : "";
      return { ...current, additionalInfo: `${prefix}${promptText}` };
    });
    window.setTimeout(() => proofFieldRef.current?.focus(), 0);
  };

  const toggleNoPhotoMode = (checked: boolean) => {
    setNoPhotoProof(checked);
    if (checked) {
      setFile(null);
      setSelectedPreset(null);
      setError("");
    }
  };

  const isOutsideOperatingHours =
    form.reportType === "found" &&
    Boolean(form.meetUpTime) &&
    (form.meetUpTime < "09:00" || form.meetUpTime > "19:00");

  const selectImage = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0] ?? null;
    if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
      setError("Ukuran foto maksimal 5 MB.");
      event.target.value = "";
      return;
    }
    setError("");
    setSelectedPreset(null);
    if (selectedFile) {
      setNoPhotoProof(false);
      setRestoredPhotoReminder(null);
    }
    setFile(selectedFile);
  };

  const applyPreset = async (presetId: string) => {
    const preset = DemoPresets.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    try {
      setError("");
      setNoPhotoProof(false);
      setRestoredPhotoReminder(null);
      setForm((current) => ({
        ...current,
        title: current.title.trim() ? current.title : preset.title,
        category: preset.category
      }));
      setFile(await presetToFile(preset));
      setSelectedPreset(preset.id);
    } catch {
      setError("Preset gambar belum dapat dimuat.");
    }
  };

  const discardDraft = () => {
    if (user?.id) clearReportDraft(user.id);
    setForm(createBlankForm(requestedType, requestedTitle, requestedLocation));
    setFile(null);
    setNoPhotoProof(false);
    setSelectedPreset(null);
    setDraftRestored(false);
    setRestoredPhotoReminder(null);
    setError("");
    showToast("Draft laporan dikosongkan.", "info");
  };

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isOutsideOperatingHours) return;
    if (form.reportType === "lost" && !form.location.trim()) {
      setError("Lokasi kehilangan wajib diisi.");
      return;
    }
    if (needsAlternativeProof && !form.additionalInfo.trim()) {
      setError("Karena tidak ada foto barang, isi minimal satu bukti kepemilikan pribadi agar penemu dapat memverifikasi.");
      proofFieldRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError("");
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (form.reportType === "lost" && ["dropOffPoint", "meetUpTime"].includes(key)) return;
      if (value) body.append(key, value);
    });
    if (file) body.append("image", file);

    try {
      const response = await apiRequest<ApiData<ApiItem>>(id ? `/api/items/${encodeURIComponent(id)}` : "/api/items", {
        method: id ? "PUT" : "POST",
        body
      });
      skipUnloadGuardRef.current = true;
      if (!id && user?.id) clearReportDraft(user.id);
      showToast(id ? "Laporan berhasil diperbarui." : "Laporan berhasil dibuat.", "success");
      navigate(`/items/${response.data.id}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Laporan belum dapat disimpan.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.pageShell}>
        <div className={styles.container}>
          <div className={styles.detailSkeleton} aria-label="Memuat formulir laporan" />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.pageShell}>
      <div className={styles.container}>
        <header className={styles.pageHeader}>
          <div>
            <div className={styles.eyebrow}>
              <span />
              {id ? "KELOLA LAPORAN" : "LAPORAN BARANG"}
            </div>
            <h1>{id ? "Ubah Laporan" : "Ceritakan Detail Barangnya"}</h1>
            <p>Lengkapi detail secukupnya agar civitas kampus dapat membantu mencocokkan barang.</p>
          </div>
        </header>

        {!id && draftRestored && (
          <div className={styles.draftBanner} role="status" data-testid="report-draft-banner">
            <div className={styles.draftBannerCopy}>
              <strong>Draft laporan sebelumnya dipulihkan</strong>
              <p>
                {restoredPhotoReminder
                  ? `Ketikan form Anda tetap aman tersimpan. Pilih ulang foto (${restoredPhotoReminder}) jika masih ingin melampirkan foto dari perangkat.`
                  : "Ketikan form Anda tetap aman tersimpan meskipun halaman sempat di-refresh."}
              </p>
            </div>
            <button
              type="button"
              className="button button--outline"
              onClick={discardDraft}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Kosongkan Draft
            </button>
          </div>
        )}

        <form className={styles.reportLayout} onSubmit={submitReport}>
          <div className={styles.reportFields}>
            <section className={styles.formSection}>
              <div className={styles.formSectionHeading}>
                <span>01</span>
                <div>
                  <h2>Jenis Laporan</h2>
                  <p>
                    {id
                      ? "Jenis laporan dikunci saat ubah data. Hapus atau buat laporan baru bila konteksnya berbeda."
                      : "Pilih kondisi yang sesuai."}
                  </p>
                </div>
              </div>
              <div
                className={`${styles.reportTypeChoices} ${id ? styles.reportTypeChoicesSingle : ""}`}
                role="radiogroup"
                aria-label="Jenis laporan"
              >
                {(id ? ([form.reportType] as const) : (["lost", "found"] as const)).map((type) => (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={form.reportType === type}
                    disabled={Boolean(id)}
                    className={form.reportType === type ? styles.reportTypeActive : ""}
                    onClick={() => {
                      if (!id) update("reportType", type);
                    }}
                  >
                    <span className={styles.radioMark} />
                    <span>
                      <strong>{type === "lost" ? "Saya Kehilangan" : "Saya Menemukan"}</strong>
                      <small>{type === "lost" ? "Barang milik saya hilang" : "Barang diamankan untuk pemilik"}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className={styles.formSection}>
              <div className={styles.formSectionHeading}>
                <span>02</span>
                <div>
                  <h2>Informasi Barang</h2>
                  <p>Rincian umum tampil di katalog publik.</p>
                </div>
              </div>
              <div className={styles.formGrid}>
                <label className={`${styles.formField} ${styles.fieldFull}`}>
                  Nama barang
                  <input
                    required
                    maxLength={160}
                    value={form.title}
                    onChange={(event) => update("title", event.target.value)}
                    placeholder="Contoh: Laptop ASUS warna perak"
                  />
                </label>

                <label className={styles.formField}>
                  <span>
                    Kategori{" "}
                    {form.reportType === "found" && <span className={styles.optional}>(disarankan untuk pencocokan)</span>}
                  </span>
                  <select value={form.category} onChange={(event) => update("category", event.target.value)}>
                    {ItemCategories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>

                <label className={styles.formField}>
                  <span>
                    Pilih zona kampus cepat{" "}
                    <span className={styles.optional}>(agar mudah dicocokkan)</span>
                  </span>
                  <select
                    value={(CampusLocations as readonly string[]).includes(form.location) ? form.location : ""}
                    onChange={(event) => {
                      if (event.target.value) update("location", event.target.value);
                    }}
                  >
                    <option value="">Pilih zona baku kampus</option>
                    {CampusLocations.map((loc) => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                  </select>
                </label>

                <label className={`${styles.formField} ${styles.fieldFull}`}>
                  <span>
                    {form.reportType === "lost" ? "Lokasi kehilangan" : "Lokasi ditemukan"}{" "}
                    {form.reportType === "found" && <span className={styles.optional}>(opsional, disarankan)</span>}
                  </span>
                  <input
                    type="text"
                    required={form.reportType === "lost"}
                    maxLength={250}
                    value={form.location}
                    onChange={(event) => update("location", event.target.value)}
                    placeholder="Pilih zona di atas atau tulis detail (mis. Perpustakaan Pradita - Meja 4)"
                  />
                </label>

                <label className={styles.formField}>
                  <span>
                    {form.reportType === "lost" ? "Tanggal kejadian" : "Tanggal ditemukan"}{" "}
                    {form.reportType === "found" && <span className={styles.optional}>(opsional)</span>}
                  </span>
                  <input
                    type="date"
                    required={form.reportType === "lost"}
                    max={maxIncidentDate}
                    value={form.incidentDate}
                    onChange={(event) => update("incidentDate", event.target.value)}
                  />
                </label>

                <label className={styles.formField}>
                  <span>Perkiraan waktu <span className={styles.optional}>(opsional)</span></span>
                  <input
                    type="time"
                    value={form.incidentTime}
                    onChange={(event) => update("incidentTime", event.target.value)}
                  />
                </label>

                <label className={`${styles.formField} ${styles.fieldFull}`}>
                  Deskripsi umum
                  <textarea
                    required
                    maxLength={3000}
                    rows={4}
                    value={form.description}
                    onChange={(event) => update("description", event.target.value)}
                    placeholder="Warna, ukuran, merek, atau detail umum lain."
                  />
                </label>

                <div className={`${styles.formField} ${styles.fieldFull} ${needsAlternativeProof ? styles.proofHighlight : ""}`}>
                  <label htmlFor="additional-info-field">
                    <span>
                      Bukti Kepemilikan / Ciri Verifikasi Pribadi{" "}
                      <span className={styles.optional}>
                        {needsAlternativeProof
                          ? "(wajib jika tanpa foto, hanya terlihat oleh Anda)"
                          : "(opsional, hanya terlihat oleh Anda)"}
                      </span>
                    </span>
                  </label>
                  <div className={styles.proofChips} aria-label="Contoh bukti kepemilikan cepat">
                    <span>Sisipkan bukti cepat:</span>
                    {proofPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className={styles.proofChip}
                        onClick={() => appendProofPrompt(prompt)}
                      >
                        + {prompt.replace(/: $/, "")}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="additional-info-field"
                    ref={proofFieldRef}
                    required={needsAlternativeProof}
                    maxLength={1000}
                    rows={3}
                    value={form.additionalInfo}
                    onChange={(event) => update("additionalInfo", event.target.value)}
                    placeholder="Contoh: No. seri / IMEI, nama di label, stiker unik, isi di dalam dompet, atau goresan tersembunyi."
                  />
                </div>

                {form.reportType === "found" && (
                  <>
                    <label className={`${styles.formField} ${styles.fieldFull}`}>
                      <span>Titik temu / penyerahan barang <span className={styles.optional}>(opsional)</span></span>
                      <select value={form.dropOffPoint} onChange={(event) => update("dropOffPoint", event.target.value)}>
                        <option value="">Pilih titik temu</option>
                        {DropOffPoints.map((point) => (
                          <option key={point} value={point}>{point}</option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.formField}>
                      <span>Waktu penyerahan <span className={styles.optional}>(opsional)</span></span>
                      <input
                        type="time"
                        min="09:00"
                        max="19:00"
                        value={form.meetUpTime}
                        aria-invalid={isOutsideOperatingHours}
                        aria-describedby={isOutsideOperatingHours ? "meet-up-time-error" : undefined}
                        onChange={(event) => update("meetUpTime", event.target.value)}
                      />
                      {isOutsideOperatingHours && (
                        <span id="meet-up-time-error" className={styles.formError} role="alert">
                          {operatingHoursError}
                        </span>
                      )}
                    </label>
                  </>
                )}
              </div>
            </section>

            <section className={styles.formSection}>
              <div className={styles.formSectionHeading}>
                <span>03</span>
                <div>
                  <h2>
                    Foto Barang
                    {form.reportType === "found" ? (
                      <span className={styles.optional}> (wajib untuk barang temuan)</span>
                    ) : (
                      <span className={styles.optional}> (opsional jika kehilangan)</span>
                    )}
                  </h2>
                  <p>
                    {form.reportType === "lost"
                      ? "Tidak punya foto barang? Gunakan bukti kepemilikan pribadi pada langkah 02, foto tidak wajib."
                      : "Foto membantu pemilik mengenali barang yang ditemukan."}
                  </p>
                </div>
              </div>

              {form.reportType === "lost" && !existingImage && (
                <label className={styles.noPhotoToggle}>
                  <input
                    type="checkbox"
                    checked={noPhotoProof}
                    onChange={(event) => toggleNoPhotoMode(event.target.checked)}
                  />
                  <span>
                    <strong>Saya tidak memiliki foto barang ini</strong>
                    <small>Gunakan ikon kategori dan bukti ciri khusus pada langkah 02 sebagai pengganti foto.</small>
                  </span>
                </label>
              )}

              {noPhotoProof && form.reportType === "lost" ? (
                <div className={styles.noPhotoPreviewCard}>
                  <div className={styles.noPhotoThumb}>
                    <CategoryPlaceholder category={form.category} reportType="lost" compact />
                  </div>
                  <div className={styles.noPhotoCopy}>
                    <div className={styles.noPhotoStatus}>
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <strong>Laporan Siap Tanpa Foto</strong>
                    </div>
                    <p>
                      Katalog akan menampilkan ikon kategori <strong>{form.category}</strong> dengan label verifikasi ciri khusus. Pastikan bukti kepemilikan di langkah 02 sudah terisi.
                    </p>
                    <button
                      type="button"
                      className="button button--outline"
                      onClick={() => setNoPhotoProof(false)}
                    >
                      Unggah Foto Sebagai Gantinya
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label className={styles.uploadBox}>
                    {preview || existingImage ? (
                      <img src={preview ?? existingImage ?? ""} alt="Pratinjau barang" />
                    ) : (
                      <ImagePlus size={27} aria-hidden="true" />
                    )}
                    <span>
                      <strong>{file ? file.name : "Pilih foto dari perangkat"}</strong>
                      <small>JPEG, PNG, atau WebP · Maks. 5 MB</small>
                    </span>
                    <Upload size={18} aria-hidden="true" />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={selectImage}
                      required={form.reportType === "found" && !existingImage && !file}
                    />
                  </label>

                  <div className={styles.presetSection}>
                    <div className={styles.presetHeading}>
                      <strong>Preset demo cepat</strong>
                      <span>Isi contoh untuk pengujian</span>
                    </div>
                    <div className={styles.presetGrid}>
                      {DemoPresets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={selectedPreset === preset.id}
                          className={selectedPreset === preset.id ? styles.presetSelected : ""}
                          onClick={() => void applyPreset(preset.id)}
                        >
                          <img src={presetImageUrl(preset)} alt="" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {file && (
                <button
                  className={styles.removeFile}
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setSelectedPreset(null);
                  }}
                >
                  <X size={14} aria-hidden="true" /> Hapus foto pilihan
                </button>
              )}
              {existingImage && !file && (
                <p className={styles.uploadHint}>Foto saat ini dipertahankan jika tidak memilih foto baru.</p>
              )}
            </section>
          </div>

          <aside className={styles.reportAside}>
            <div className={styles.reportAsideHead}>
              <ShieldCheck size={19} aria-hidden="true" />
              <strong>Privasi Laporan</strong>
            </div>
            <p>
              Nomor telepon dan email tidak ditampilkan pada katalog. Pesan klaim diteruskan melalui aplikasi.
            </p>
            <div className={styles.asideDivider} />
            <div className={styles.reportAsideHead}>
              <span className={styles.asideNumber}>04</span>
              <strong>Setelah Dikirim</strong>
            </div>
            <p>
              Laporan dapat ditemukan di katalog. Match Engine akan memeriksa kecocokan dengan barang berstatus sebaliknya.
            </p>
            {error && <div className={styles.formError} role="alert">{error}</div>}
            <button className="button button--primary button--wide" type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : id ? "Simpan Perubahan" : "Terbitkan Laporan"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <Link className={styles.cancelLink} to={id ? `/items/${id}` : "/items"}>
              Batal
            </Link>
          </aside>
        </form>
      </div>
    </div>
  );
}
