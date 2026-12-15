import { GOOGLE_OAUTH_CLIENT_ID } from '../config/firebase';
import type { MediaSection } from '../types';
import { getDriveImageUrl, getDriveVideoUrl } from './format';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ROOT_FOLDER_NAME = 'BibekTopup_Public_Media';

let cachedToken: { accessToken: string; expiresAt: number } | null = null;

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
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

export async function requestDriveAccessToken(forcePrompt = false): Promise<string> {
  if (!forcePrompt && cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.accessToken;
  }

  if (!window.google?.accounts?.oauth2) {
    throw new Error(
      'Google Identity Services script is still loading or blocked. Please allow accounts.google.com and try again.'
    );
  }

  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: GOOGLE_OAUTH_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Drive sign-in cancelled.'));
          return;
        }
        const ttlMs = (resp.expires_in || 3600) * 1000;
        cachedToken = {
          accessToken: resp.access_token,
          expiresAt: Date.now() + ttlMs,
        };
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google OAuth popup failed.'));
      },
    });
    client.requestAccessToken({ prompt: forcePrompt ? 'consent' : '' });
  });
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
  if (!searchRes.ok) {
    throw new Error('Failed to query Google Drive folder.');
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
  if (!createRes.ok) {
    throw new Error('Failed to create Google Drive folder.');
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
  onProgress?: (pct: number) => void
): Promise<DriveUploadResult> {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  if (!isImage && !isVideo) {
    throw new Error('Only image and video files are supported for public media upload.');
  }

  const maxBytes = isImage ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      isImage
        ? 'Image size exceeds 10 MB limit.'
        : 'Video size exceeds 100 MB limit.'
    );
  }

  onProgress?.(10);
  const token = await requestDriveAccessToken();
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

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    throw new Error(`Google Drive upload init failed (${initRes.status}): ${errText}`);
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
    throw new Error('Uploaded to Google Drive, but failed to set public reader permission.');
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
