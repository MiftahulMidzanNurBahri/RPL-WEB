const DRAFT_KEY_PREFIX = "praditafind:report-draft:";

export interface SavedReportDraftData {
  form: {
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
  };
  noPhotoProof: boolean;
  selectedPreset: string | null;
  hadDevicePhotoName: string | null;
  savedAt: string;
}

function draftStorageKey(userId: string): string {
  return `${DRAFT_KEY_PREFIX}${userId}`;
}

export function readReportDraft(userId: string): SavedReportDraftData | null {
  try {
    const raw = window.localStorage.getItem(draftStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedReportDraftData>;
    if (!parsed || typeof parsed !== "object" || !parsed.form || typeof parsed.form !== "object") {
      return null;
    }
    return {
      form: {
        title: typeof parsed.form.title === "string" ? parsed.form.title : "",
        category: typeof parsed.form.category === "string" ? parsed.form.category : "",
        reportType: parsed.form.reportType === "found" ? "found" : "lost",
        description: typeof parsed.form.description === "string" ? parsed.form.description : "",
        additionalInfo: typeof parsed.form.additionalInfo === "string" ? parsed.form.additionalInfo : "",
        location: typeof parsed.form.location === "string" ? parsed.form.location : "",
        dropOffPoint: typeof parsed.form.dropOffPoint === "string" ? parsed.form.dropOffPoint : "",
        incidentDate: typeof parsed.form.incidentDate === "string" ? parsed.form.incidentDate : "",
        incidentTime: typeof parsed.form.incidentTime === "string" ? parsed.form.incidentTime : "",
        meetUpTime: typeof parsed.form.meetUpTime === "string" ? parsed.form.meetUpTime : ""
      },
      noPhotoProof: Boolean(parsed.noPhotoProof),
      selectedPreset: typeof parsed.selectedPreset === "string" ? parsed.selectedPreset : null,
      hadDevicePhotoName: typeof parsed.hadDevicePhotoName === "string" ? parsed.hadDevicePhotoName : null,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export function saveReportDraft(userId: string, draft: SavedReportDraftData): void {
  try {
    window.localStorage.setItem(draftStorageKey(userId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function clearReportDraft(userId: string): void {
  try {
    window.localStorage.removeItem(draftStorageKey(userId));
  } catch {
    // Ignore storage access errors.
  }
}

export function clearAllReportDrafts(): void {
  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(DRAFT_KEY_PREFIX)) keysToRemove.push(key);
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors.
  }
}
