export interface DriveModelFile {
  id: string;
  name: string;
  size: number | null;
  modifiedTime: string | null;
  mimeType: string;
}

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session has expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Lists .glb and .gltf 3D model files from the signed-in user's Google Drive.
 */
export async function listDriveModels(
  accessToken: string,
  searchQuery = ''
): Promise<DriveModelFile[]> {
  const baseFilter =
    "trashed = false and (name contains '.glb' or name contains '.gltf' or mimeType = 'model/gltf-binary' or mimeType = 'model/gltf+json')";
  const trimmed = searchQuery.trim();
  const q = trimmed
    ? `${baseFilter} and name contains '${escapeDriveQueryValue(trimmed)}'`
    : baseFilter;

  const params = new URLSearchParams({
    q,
    pageSize: '50',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,size,modifiedTime,mimeType)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Google Drive request failed (${res.status}).`;
    throw new Error(msg);
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      size?: string;
      modifiedTime?: string;
      mimeType?: string;
    }>;
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    size: f.size ? Number(f.size) : null,
    modifiedTime: f.modifiedTime ?? null,
    mimeType: f.mimeType ?? 'application/octet-stream',
  }));
}

/**
 * Downloads the raw binary ArrayBuffer of a .glb or .gltf file from Google Drive.
 */
export async function downloadDriveModel(
  accessToken: string,
  fileId: string
): Promise<ArrayBuffer> {
  const params = new URLSearchParams({
    alt: 'media',
    supportsAllDrives: 'true',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Failed to download file from Google Drive (${res.status}).`;
    throw new Error(msg);
  }

  return res.arrayBuffer();
}

/**
 * Uploads a local .glb or .gltf file into the user's Google Drive using multipart upload.
 */
export async function uploadModelToDrive(
  accessToken: string,
  file: File
): Promise<DriveModelFile> {
  const isGlb = file.name.toLowerCase().endsWith('.glb');
  const mimeType = isGlb ? 'model/gltf-binary' : 'model/gltf+json';

  const metadata = {
    name: file.name,
    mimeType,
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', new Blob([file], { type: mimeType }), file.name);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Upload to Google Drive failed (${res.status}).`;
    throw new Error(msg);
  }

  const created = (await res.json()) as {
    id: string;
    name: string;
    size?: string;
    modifiedTime?: string;
    mimeType?: string;
  };

  return {
    id: created.id,
    name: created.name,
    size: created.size ? Number(created.size) : file.size,
    modifiedTime: created.modifiedTime ?? new Date().toISOString(),
    mimeType: created.mimeType ?? mimeType,
  };
}

/**
 * Permanently deletes a file from Google Drive (must always be confirmed by the user first).
 */
export async function deleteDriveModel(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok && res.status !== 204) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Could not delete file from Google Drive (${res.status}).`;
    throw new Error(msg);
  }
}
