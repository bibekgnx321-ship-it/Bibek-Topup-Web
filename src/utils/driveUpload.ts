import { GOOGLE_OAUTH_CLIENT_ID } from '../config/firebase';
import type { MediaSection } from '../types';
import { getDriveImageUrl, getDriveVideoUrl } from './format';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ROOT_FOLDER_NAME = 'BibekTopup_Public_Media';
const TOKEN_STORAGE_KEY = 'btc_gdrive_token_v1';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: StoredToken | null = loadStoredToken();
const tokenListeners = new Set<() => void>();

export class DriveAuthError extends Error {
  code: 'popup_blocked' | 'popup_closed' | 'token_expired' | 'script_unavailable' | 'auth_failed';
  constructor(
    code: DriveAuthError['code'],
    message: string
  ) {
    super(message);
    this.name = 'DriveAuthError';
    this.code = code;
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (resp: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

function loadStoredToken(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAt === 'number' &&
      Date.now() < parsed.expiresAt - 60_000
    ) {
      return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // sessionStorage unavailable (e.g. restricted browsing)
  }
  return null;
}

function saveStoredToken(token: StoredToken | null): void {
  cachedToken = token;
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / privacy errors
  }
  tokenListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

function ensureGisScriptInjected(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`script[src^="${GIS_SCRIPT_SRC}"]`)) return;
  const script = document.createElement('script');
  script.src = GIS_SCRIPT_SRC;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

export function getCachedDriveToken(): string | null {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.accessToken;
  }
  if (cachedToken) {
    saveStoredToken(null);
  }
  return null;
}

export function hasValidDriveToken(): boolean {
  return getCachedDriveToken() !== null;
}

export function clearDriveAccessToken(): void {
  saveStoredToken(null);
}

export function subscribeDriveToken(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

/**
 * Must be invoked synchronously inside a direct user click handler when no token
 * is cached, otherwise mobile browsers (e.g. Android Chrome) block the OAuth popup.
 */
export function requestDriveAccessToken(opts?: {
  forcePrompt?: boolean;
  loginHint?: string;
}): Promise<string> {
  const forcePrompt = Boolean(opts?.forcePrompt);
  if (!forcePrompt) {
    const existing = getCachedDriveToken();
    if (existing) {
      return Promise.resolve(existing);
    }
  }

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    ensureGisScriptInjected();
    return Promise.reject(
      new DriveAuthError(
        'script_unavailable',
        'Google Drive sign-in is still loading. Wait a moment and tap again, or use "From Device" to attach a photo directly.'
      )
    );
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };

    try {
      const client = oauth2.initTokenClient({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        scope: DRIVE_SCOPE,
        ...(opts?.loginHint ? { hint: opts.loginHint } : {}),
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            const rawErr = (resp.error || '').toLowerCase();
            const msg =
              rawErr === 'access_denied'
                ? 'Google Drive access was denied.'
                : resp.error_description || resp.error || 'Google Drive sign-in cancelled.';
            finish(() => reject(new DriveAuthError('auth_failed', msg)));
            return;
          }
          const ttlMs = (resp.expires_in || 3600) * 1000;
          saveStoredToken({
            accessToken: resp.access_token,
            expiresAt: Date.now() + ttlMs,
          });
          finish(() => resolve(resp.access_token!));
        },
        error_callback: (err) => {
          const type = (err.type || '').toLowerCase();
          if (type === 'popup_failed_to_open') {
            finish(() =>
              reject(
                new DriveAuthError(
                  'popup_blocked',
                  'Browser blocked the Google popup. Allow pop-ups for this site or use "From Device" to upload photos directly.'
                )
              )
            );
            return;
          }
          if (type === 'popup_closed') {
            finish(() =>
              reject(
                new DriveAuthError(
                  'popup_closed',
                  'Google Drive sign-in popup was closed before finishing.'
                )
              )
            );
            return;
          }
          finish(() =>
            reject(
              new DriveAuthError(
                'auth_failed',
                err.message || err.type || 'Google Drive sign-in failed.'
              )
            )
          );
        },
      });
      client.requestAccessToken({ prompt: forcePrompt ? 'consent' : '' });
    } catch (err) {
      finish(() =>
        reject(
          new DriveAuthError(
            'auth_failed',
            err instanceof Error ? err.message : 'Could not start Google Drive sign-in.'
          )
        )
      );
    }
  });
}

async function readDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return fallback;
    const json = JSON.parse(text) as { error?: { message?: string } };
    return json.error?.message ? `${fallback}: ${json.error.message}` : fallback;
  } catch {
    return fallback;
  }
}

async function findOrCreateFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<string> {
  const safeName = name.replace(/'/g, "\\'");
  const parentFilter = parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`;
  const q = encodeURIComponent(
    `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parentFilter}`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (searchRes.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError(
      'token_expired',
      'Google Drive session expired. Tap again to reconnect and upload.'
    );
  }
  if (!searchRes.ok) {
    throw new Error(await readDriveErrorMessage(searchRes, 'Failed to query Google Drive folder'));
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (createRes.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError(
      'token_expired',
      'Google Drive session expired. Tap again to reconnect and upload.'
    );
  }
  if (!createRes.ok) {
    throw new Error(await readDriveErrorMessage(createRes, 'Failed to create Google Drive folder'));
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export interface DriveUploadResult {
  fileId: string;
  folderId: string;
  webViewLink: string;
  downloadUrl: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

export async function uploadMediaToGoogleDrive(
  file: File,
  section: MediaSection,
  onProgress?: (pct: number) => void,
  tokenOverride?: string
): Promise<DriveUploadResult> {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  if (!isImage && !isVideo) {
    throw new Error('Only image and video files are supported for public media upload.');
  }

  const maxBytes = isImage ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      isImage ? 'Image size exceeds 10 MB limit.' : 'Video size exceeds 100 MB limit.'
    );
  }

  onProgress?.(10);
  const token = tokenOverride || getCachedDriveToken();
  if (!token) {
    throw new DriveAuthError(
      'token_expired',
      'Please connect Google Drive first by tapping the button again.'
    );
  }
  onProgress?.(20);

  const rootFolderId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const sectionFolderId = await findOrCreateFolder(token, section, rootFolderId);
  onProgress?.(35);

  const metadata = {
    name: `${Date.now()}_${file.name}`,
    parents: [sectionFolderId],
  };

  // Start resumable upload session so large videos show real progress
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (initRes.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError(
      'token_expired',
      'Google Drive session expired. Tap again to reconnect and upload.'
    );
  }
  if (!initRes.ok) {
    throw new Error(
      await readDriveErrorMessage(initRes, `Google Drive upload init failed (${initRes.status})`)
    );
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload URL.');
  }

  const uploaded = await new Promise<{ id: string; webViewLink?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = 35 + Math.round((ev.loaded / ev.total) * 55);
        onProgress?.(pct);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid response from Google Drive upload.'));
        }
      } else if (xhr.status === 401) {
        clearDriveAccessToken();
        reject(
          new DriveAuthError(
            'token_expired',
            'Google Drive session expired. Tap again to reconnect and upload.'
          )
        );
      } else {
        reject(new Error(`Google Drive upload failed (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during Google Drive upload.'));
    xhr.send(file);
  });

  onProgress?.(93);

  // Make file readable by anyone with the link so customers can view banners/icons/videos
  const permRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${uploaded.id}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );

  if (!permRes.ok) {
    throw new Error(
      await readDriveErrorMessage(
        permRes,
        'Uploaded to Google Drive, but failed to make the file public'
      )
    );
  }

  onProgress?.(100);

  const mediaType: 'image' | 'video' = isImage ? 'image' : 'video';
  const downloadUrl =
    mediaType === 'image' ? getDriveImageUrl(uploaded.id) : getDriveVideoUrl(uploaded.id);

  return {
    fileId: uploaded.id,
    folderId: sectionFolderId,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    downloadUrl,
    mediaType,
    mimeType: file.type || (isImage ? 'image/jpeg' : 'video/mp4'),
    sizeBytes: file.size,
    fileName: file.name,
  };
}
