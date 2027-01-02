// RentDiary — Supabase Online Cloud Auth, Sync & Private Aadhaar Storage (zero dependencies)

export const SUPABASE_URL = 'https://tmrhflrqvkhdamwcknfq.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRtcmhmbHJxdmtoZGFtd2NrbmZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg4NTUzNTAsImV4cCI6MjExNDQzMTM1MH0.gV5b1EZZbADRPgvn5-OViYvvvbHx_eluadPrhR9E8Oo';

const CLOUD_SESSION_KEY = 'rentdiary_cloud_session_v1';
const CLOUD_META_KEY = 'rentdiary_cloud_meta_v1';
const TABLE_NAME = 'rentdiary_backups';
const BUCKET_NAME = 'rentdiary-docs';

export function getCloudSession() {
  try {
    const raw = localStorage.getItem(CLOUD_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCloudSession(session) {
  if (!session) {
    localStorage.removeItem(CLOUD_SESSION_KEY);
    return;
  }
  const expiresAt =
    session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
  localStorage.setItem(
    CLOUD_SESSION_KEY,
    JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: expiresAt,
      user: {
        id: session.user?.id || '',
        email: (session.user?.email || '').toLowerCase(),
        user_metadata: session.user?.user_metadata || {},
      },
    })
  );
}

export function getCloudMeta() {
  try {
    const raw = localStorage.getItem(CLOUD_META_KEY);
    return raw ? JSON.parse(raw) : { lastSyncedAt: null, lastError: '' };
  } catch {
    return { lastSyncedAt: null, lastError: '' };
  }
}

export function setCloudMeta(patch) {
  const next = { ...getCloudMeta(), ...patch };
  localStorage.setItem(CLOUD_META_KEY, JSON.stringify(next));
  return next;
}

export function isCloudSignedIn() {
  const s = getCloudSession();
  return Boolean(s?.access_token && s?.user?.id);
}

function baseHeaders(token = null) {
  const h = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function parseErrorMessage(resp) {
  try {
    const data = await resp.json();
    return data.msg || data.error_description || data.message || data.error || `HTTP ${resp.status}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

export async function cloudSignUp({ email, password, name = '', propertyName = '' }) {
  const resp = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({
      email: String(email || '').trim().toLowerCase(),
      password,
      data: { name, property_name: propertyName },
    }),
  });
  if (!resp.ok) {
    throw new Error(await parseErrorMessage(resp));
  }
  const data = await resp.json();
  if (data.access_token) {
    saveCloudSession(data);
    return { needsEmailConfirm: false, session: getCloudSession() };
  }
  // Supabase may require Gmail confirmation depending on project settings
  return { needsEmailConfirm: true, user: data.user || data };
}

export async function cloudSignIn({ email, password }) {
  const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({
      email: String(email || '').trim().toLowerCase(),
      password,
    }),
  });
  if (!resp.ok) {
    throw new Error(await parseErrorMessage(resp));
  }
  const data = await resp.json();
  saveCloudSession(data);
  return getCloudSession();
}

export async function cloudResetPasswordEmail(email) {
  const resp = await fetch(`${SUPABASE_URL}/auth/v1/recover`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase() }),
  });
  if (!resp.ok) {
    throw new Error(await parseErrorMessage(resp));
  }
  return true;
}

export async function cloudSignOut() {
  const s = getCloudSession();
  if (s?.access_token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: 'POST',
        headers: baseHeaders(s.access_token),
      });
    } catch {
      // Ignore network error during sign out
    }
  }
  saveCloudSession(null);
}

export async function ensureFreshToken() {
  const s = getCloudSession();
  if (!s?.access_token) throw new Error('Not signed in to cloud.');
  const nowSec = Math.floor(Date.now() / 1000);
  if (s.expires_at && s.expires_at - 60 > nowSec) {
    return s;
  }
  if (!s.refresh_token) throw new Error('Session expired. Please sign in again.');
  const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ refresh_token: s.refresh_token }),
  });
  if (!resp.ok) {
    saveCloudSession(null);
    throw new Error('Cloud session expired. Please sign in again.');
  }
  const refreshed = await resp.json();
  saveCloudSession(refreshed);
  return getCloudSession();
}

export async function pushDiaryToCloud(stateObj) {
  const session = await ensureFreshToken();
  const payload = {
    user_id: session.user.id,
    data: stateObj,
    updated_at: stateObj.updatedAt || new Date().toISOString(),
  };
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE_NAME}?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      ...baseHeaders(session.access_token),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const msg = await parseErrorMessage(resp);
    if (msg.includes('rentdiary_backups') || resp.status === 404) {
      throw new Error('Cloud table not created yet. Run supabase/schema.sql in Supabase SQL Editor.');
    }
    throw new Error(msg);
  }
  setCloudMeta({ lastSyncedAt: new Date().toISOString(), lastError: '' });
  return true;
}

export async function pullDiaryFromCloud() {
  const session = await ensureFreshToken();
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?user_id=eq.${encodeURIComponent(session.user.id)}&select=data,updated_at&limit=1`,
    {
      method: 'GET',
      headers: baseHeaders(session.access_token),
    }
  );
  if (!resp.ok) {
    const msg = await parseErrorMessage(resp);
    if (msg.includes('rentdiary_backups') || resp.status === 404) {
      throw new Error('Cloud table not created yet. Run supabase/schema.sql in Supabase SQL Editor.');
    }
    throw new Error(msg);
  }
  const rows = await resp.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return {
    data: rows[0].data,
    updatedAt: rows[0].updated_at || rows[0].data?.updatedAt || null,
  };
}

function dataUrlToBlob(dataUrl, fallbackMime = 'application/octet-stream') {
  const [meta, b64] = String(dataUrl || '').split(',');
  const mimeMatch = meta?.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to decode cloud file.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadDocToCloud(docRecord) {
  if (!docRecord?.id || !docRecord?.dataUrl) return false;
  const session = await ensureFreshToken();
  const blob = dataUrlToBlob(docRecord.dataUrl, docRecord.mimeType);
  const objectPath = `${session.user.id}/${encodeURIComponent(docRecord.id)}`;
  const resp = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${objectPath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': docRecord.mimeType || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: blob,
  });
  if (!resp.ok) {
    throw new Error(await parseErrorMessage(resp));
  }
  return true;
}

export async function downloadDocFromCloud(docMeta) {
  if (!docMeta?.id) return null;
  const session = await ensureFreshToken();
  const objectPath = `${session.user.id}/${encodeURIComponent(docMeta.id)}`;
  const resp = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET_NAME}/${objectPath}`, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(await parseErrorMessage(resp));
  }
  const blob = await resp.blob();
  const dataUrl = await blobToDataUrl(blob);
  return {
    id: docMeta.id,
    name: docMeta.name || docMeta.id,
    mimeType: docMeta.mimeType || blob.type || 'image/jpeg',
    size: docMeta.size || blob.size,
    dataUrl,
    updatedAt: docMeta.updatedAt || new Date().toISOString(),
  };
}

export async function deleteDocFromCloud(docId) {
  if (!docId || !isCloudSignedIn()) return false;
  try {
    const session = await ensureFreshToken();
    const objectPath = `${session.user.id}/${encodeURIComponent(docId)}`;
    await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${objectPath}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    return true;
  } catch {
    return false;
  }
}
