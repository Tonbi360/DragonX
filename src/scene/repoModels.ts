export interface RepoModelsManifest {
  default: string | null;
  models: string[];
}

/**
 * Reads ./models/manifest.json (relative path so GitHub Pages subpaths work).
 * Never throws or logs 404s when no repo models have been added yet.
 */
export async function fetchRepoModelsManifest(): Promise<RepoModelsManifest> {
  try {
    const res = await fetch('./models/manifest.json', { cache: 'no-store' });
    if (!res.ok) return { default: null, models: [] };
    const data = (await res.json()) as Partial<RepoModelsManifest>;
    const models = Array.isArray(data.models)
      ? data.models.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];
    const defaultModel =
      typeof data.default === 'string' && data.default.trim().length > 0
        ? data.default.trim()
        : null;
    if (defaultModel && !models.includes(defaultModel)) {
      models.unshift(defaultModel);
    }
    return { default: defaultModel, models };
  } catch {
    return { default: null, models: [] };
  }
}

export async function fetchRepoModelBuffer(fileName: string): Promise<ArrayBuffer> {
  const safeName = fileName.replace(/^\/+/, '');
  const res = await fetch(`./models/${safeName}`);
  if (!res.ok) {
    throw new Error(`Could not load "./models/${safeName}" (${res.status}).`);
  }
  return res.arrayBuffer();
}
