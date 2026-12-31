import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Download,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatFileSize, validateModelFile } from '../scene/rigMath';
import {
  deleteDriveModel,
  downloadDriveModel,
  DriveAuthError,
  listDriveModels,
  uploadModelToDrive,
  type DriveModelFile,
} from '../services/googleDrive';

interface DriveModalProps {
  open: boolean;
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authNotice: string | null;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSessionExpired: () => void;
  onLoadModelBuffer: (
    buffer: ArrayBuffer,
    fileName: string,
    fileSizeBytes: number,
    warning: string | null
  ) => Promise<void>;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function DriveModal({
  open,
  user,
  accessToken,
  isSigningIn,
  authNotice,
  onClose,
  onSignIn,
  onSignOut,
  onSessionExpired,
  onLoadModelBuffer,
}: DriveModalProps) {
  const [files, setFiles] = useState<DriveModelFile[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DriveModelFile | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const fetchFiles = async (token: string, queryText: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await listDriveModels(token, queryText);
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onSessionExpired();
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not fetch files from Google Drive.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (open && accessToken) {
      void fetchFiles(accessToken, search);
    }
  }, [open, accessToken]);

  useEffect(() => {
    if (!open) {
      setConfirmDelete(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (accessToken) {
      void fetchFiles(accessToken, search);
    }
  };

  const handleLoadFile = async (file: DriveModelFile) => {
    if (!accessToken) return;
    setBusyFileId(file.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const buffer = await downloadDriveModel(accessToken, file.id);
      const isGltf = file.name.toLowerCase().endsWith('.gltf');
      const warn = isGltf
        ? 'Standalone .gltf files with external .bin or texture files cannot resolve sibling paths — prefer a packed .glb file.'
        : null;
      await onLoadModelBuffer(buffer, file.name, file.size ?? buffer.byteLength, warn);
      onClose();
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onSessionExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load this file from Drive.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleUploadPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked || !accessToken) return;

    const validation = validateModelFile(picked.name, picked.size);
    if (!validation.ok) {
      setErrorMsg(validation.error);
      return;
    }

    setIsUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const uploaded = await uploadModelToDrive(accessToken, picked);
      setFiles((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      setSuccessMsg(`Uploaded "${uploaded.name}" to your Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onSessionExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Upload to Google Drive failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || !accessToken) return;
    const target = confirmDelete;
    setBusyFileId(target.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteDriveModel(accessToken, target.id);
      setFiles((prev) => prev.filter((f) => f.id !== target.id));
      setSuccessMsg(`Deleted "${target.name}" from Google Drive.`);
      setConfirmDelete(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onSessionExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete file from Google Drive.');
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 11, 16, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-dialog-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-white/14 bg-[#11161d] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 id="drive-dialog-title" className="text-base font-semibold tracking-tight">
              Google Drive Models
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Upload, browse, and test .glb or .gltf models stored in your Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {!user || !accessToken ? (
            <div className="py-6 text-center">
              <div className="mx-auto max-w-sm">
                <h3 className="text-sm font-semibold text-slate-100">
                  Connect Google Drive
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Sign in with your Google account to browse your existing 3D model files, upload new dragon .glb files into Drive, and open them directly in the testing yard.
                </p>

                {authNotice && (
                  <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {authNotice}
                  </p>
                )}

                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={isSigningIn}
                    className="flex items-center gap-3 rounded-md border border-[#747775] bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] hover:bg-[#f8f9fa] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="h-[18px] w-[18px] shrink-0"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>{isSigningIn ? 'Signing in…' : 'Sign in with Google'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Signed-in account row */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">
                    {user.email || user.displayName || 'Connected Google Account'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    className="hidden"
                    onChange={handleUploadPick}
                  />
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    disabled={isUploading}
                    className="flex items-center gap-1.5 rounded-lg bg-[#f59e0b] px-3 py-1.5 text-xs font-semibold text-[#0e1319] hover:bg-[#fbbf24] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{isUploading ? 'Uploading…' : 'Upload to Drive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>

              {/* Search & Refresh */}
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter Drive models by name"
                    aria-label="Filter Drive models by name"
                    className="w-full rounded-lg border border-white/12 bg-[#0c1015] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#f59e0b] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => void fetchFiles(accessToken, search)}
                  disabled={isLoading}
                  aria-label="Refresh Drive list"
                  className="rounded-lg border border-white/12 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </form>

              {errorMsg && (
                <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {errorMsg}
                </div>
              )}
              {successMsg && (
                <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  {successMsg}
                </div>
              )}

              {/* Explicit destructive confirmation panel */}
              {confirmDelete && (
                <div className="rounded-lg border border-red-400/40 bg-red-950/40 p-3">
                  <p className="text-xs text-slate-100">
                    Delete <span className="font-semibold">{confirmDelete.name}</span> permanently from your Google Drive? This action cannot be undone.
                  </p>
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(null)}
                      disabled={busyFileId === confirmDelete.id}
                      className="rounded-md border border-white/15 px-3 py-1 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmDelete()}
                      disabled={busyFileId === confirmDelete.id}
                      className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-60 cursor-pointer"
                    >
                      {busyFileId === confirmDelete.id ? 'Deleting…' : 'Delete file'}
                    </button>
                  </div>
                </div>
              )}

              {/* Files list */}
              <div className="sy-scroll max-h-64 overflow-y-auto divide-y divide-white/8 border border-white/10 rounded-lg bg-[#0d1218]">
                {isLoading ? (
                  <div className="space-y-2 p-3">
                    {[1, 2, 3].map((k) => (
                      <div key={k} className="h-10 rounded bg-white/6" />
                    ))}
                  </div>
                ) : files.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-xs font-medium text-slate-300">
                      No .glb or .gltf models found in Google Drive
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Upload a dragon model using &ldquo;Upload to Drive&rdquo; above, or check your Drive folder.
                    </p>
                  </div>
                ) : (
                  files.map((file) => {
                    const isBusy = busyFileId === file.id;
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white/4 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {file.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
                            <span>{file.size !== null ? formatFileSize(file.size) : '—'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">{formatDate(file.modifiedTime)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleLoadFile(file)}
                            disabled={isBusy}
                            className="flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#f59e0b] hover:text-[#0e1319] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            <span>{isBusy ? 'Loading…' : 'Open'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(file)}
                            disabled={isBusy}
                            aria-label={`Delete ${file.name} from Google Drive`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
