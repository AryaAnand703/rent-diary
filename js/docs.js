// RentDiary — Offline IndexedDB Document Storage (Aadhaar photos & PDFs)
// Kept in IndexedDB instead of localStorage so large phone photos never hit the ~5MB quota.

const DB_NAME = 'rentdiary_docs_v1';
const STORE_NAME = 'documents';
const DB_VERSION = 1;
const MAX_RAW_PDF_BYTES = 5 * 1024 * 1024; // 5 MB limit for raw PDF files
const MAX_IMAGE_WIDTH = 1400;
const IMAGE_QUALITY = 0.82;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline document storage is not available on this device.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open document storage.'));
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageFromUrl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

export async function preparePdfOnlyFile(file) {
  if (!file) throw new Error('No file selected.');
  const mime = (file.type || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || String(file.name || '').toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error('Please upload a PDF file only (.pdf).');
  }
  if (file.size > MAX_RAW_PDF_BYTES) {
    throw new Error('PDF is too large (max 5 MB). Please choose a smaller PDF.');
  }
  const dataUrl = await fileToDataUrl(file);
  return {
    name: file.name || 'aadhaar.pdf',
    mimeType: 'application/pdf',
    size: file.size,
    dataUrl,
  };
}

export async function prepareDocumentFile(file) {
  if (!file) throw new Error('No file selected.');
  const mime = file.type || '';
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (!isImage && !isPdf) {
    throw new Error('Please choose an image (JPG/PNG) or a PDF file.');
  }

  if (isPdf) {
    if (file.size > MAX_RAW_PDF_BYTES) {
      throw new Error('PDF is too large (max 5 MB). Please choose a smaller PDF or photo.');
    }
    const dataUrl = await fileToDataUrl(file);
    return {
      name: file.name || 'aadhaar.pdf',
      mimeType: 'application/pdf',
      size: file.size,
      dataUrl,
    };
  }

  // Compress image cleanly so phone photos stay crisp (~150-250 KB)
  const rawUrl = await fileToDataUrl(file);
  try {
    const img = await loadImageFromUrl(rawUrl);
    const scale = img.width > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const compressedUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
    const approxSize = Math.round(((compressedUrl.split(',')[1] || '').length * 3) / 4);
    const baseName = (file.name || 'aadhaar').replace(/\.[^.]+$/, '');
    return {
      name: `${baseName}.jpg`,
      mimeType: 'image/jpeg',
      size: approxSize,
      dataUrl: compressedUrl,
    };
  } catch {
    // Fallback to raw image if canvas decode fails
    return {
      name: file.name || 'aadhaar.jpg',
      mimeType: mime || 'image/jpeg',
      size: file.size,
      dataUrl: rawUrl,
    };
  }
}

export async function saveDoc(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      id: record.id,
      name: record.name,
      mimeType: record.mimeType,
      size: record.size,
      dataUrl: record.dataUrl,
      updatedAt: record.updatedAt || new Date().toISOString(),
    });
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save document on phone.'));
    };
  });
}

export async function getDoc(id) {
  if (!id) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read document.'));
    };
  });
}

export async function deleteDoc(id) {
  if (!id) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete document.'));
    };
  });
}

export async function getAllDocs() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      resolve(req.result || []);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to list documents.'));
    };
  });
}

export async function clearAllDocs() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear documents.'));
    };
  });
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
