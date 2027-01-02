// RentDiary — Local Offline Gmail Authentication Engine
// Uses salted SHA-256 via Web Crypto API (with pure-JS fallback for non-HTTPS LAN origins).

const USERS_KEY = 'rentdiary_users_v1';
const SESSION_KEY = 'rentdiary_session_v1';

function loadUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Pure-JS fallback hash (used only if crypto.subtle is unavailable, e.g. plain http://<LAN-IP>)
function fallbackDigest(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function hashSecret(secret, salt) {
  const input = `${salt}::${secret}`;
  if (globalThis.crypto?.subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `fb_${fallbackDigest(input)}`;
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidGmail(email) {
  const clean = normalizeEmail(email);
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(clean);
}

export function hasAnyAccount() {
  return loadUsers().length > 0;
}

export function getCurrentUser() {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session?.email) return null;
    const user = loadUsers().find((u) => u.email === session.email);
    if (!user) return null;
    return { name: user.name, email: user.email, propertyName: user.propertyName || '', createdAt: user.createdAt };
  } catch {
    return null;
  }
}

export function isAuthenticated() {
  return Boolean(getCurrentUser());
}

function setSession(email, remember = true) {
  const payload = JSON.stringify({ email, signedInAt: new Date().toISOString() });
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  if (remember) localStorage.setItem(SESSION_KEY, payload);
  else sessionStorage.setItem(SESSION_KEY, payload);
}

export async function registerAccount({ name, propertyName = '', email, password, recoveryPin = '', remember = true }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = normalizeEmail(email);
  const cleanPass = String(password || '');
  const cleanPin = String(recoveryPin || '').trim();

  if (!cleanName) throw new Error('Please enter your full name.');
  if (!isValidGmail(cleanEmail)) throw new Error('Please enter a valid Gmail address (ending with @gmail.com).');
  if (cleanPass.length < 6) throw new Error('Password must be at least 6 characters.');
  if (cleanPin && !/^\d{4}$/.test(cleanPin)) throw new Error('Recovery PIN must be exactly 4 digits.');

  const users = loadUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('This Gmail is already registered. Please log in instead.');
  }

  const salt = randomSalt();
  const passHash = await hashSecret(cleanPass, salt);
  const pinHash = cleanPin ? await hashSecret(cleanPin, salt) : '';

  const user = {
    email: cleanEmail,
    name: cleanName,
    propertyName: String(propertyName || '').trim(),
    salt,
    passHash,
    pinHash,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  saveUsers(users);
  setSession(cleanEmail, remember);
  return { name: user.name, email: user.email, propertyName: user.propertyName, createdAt: user.createdAt };
}

export async function loginAccount({ email, password, remember = true }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPass = String(password || '');

  if (!isValidGmail(cleanEmail)) throw new Error('Please enter a valid Gmail address (@gmail.com).');
  if (!cleanPass) throw new Error('Please enter your password.');

  const users = loadUsers();
  const user = users.find((u) => u.email === cleanEmail);
  if (!user) throw new Error('No account found with this Gmail. Please register first.');

  const candidate = await hashSecret(cleanPass, user.salt);
  if (candidate !== user.passHash) {
    throw new Error('Incorrect password. Please try again or use Forgot Password.');
  }

  setSession(user.email, remember);
  return { name: user.name, email: user.email, propertyName: user.propertyName || '', createdAt: user.createdAt };
}

export async function resetPasswordWithPin({ email, recoveryPin, newPassword }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPin = String(recoveryPin || '').trim();
  const cleanPass = String(newPassword || '');

  if (!isValidGmail(cleanEmail)) throw new Error('Please enter your registered Gmail address.');
  if (!/^\d{4}$/.test(cleanPin)) throw new Error('Enter your 4-digit recovery PIN.');
  if (cleanPass.length < 6) throw new Error('New password must be at least 6 characters.');

  const users = loadUsers();
  const user = users.find((u) => u.email === cleanEmail);
  if (!user) throw new Error('No account found with this Gmail.');
  if (!user.pinHash) throw new Error('No recovery PIN was set for this account.');

  const pinCandidate = await hashSecret(cleanPin, user.salt);
  if (pinCandidate !== user.pinHash) {
    throw new Error('Incorrect 4-digit recovery PIN.');
  }

  user.salt = randomSalt();
  user.passHash = await hashSecret(cleanPass, user.salt);
  user.pinHash = await hashSecret(cleanPin, user.salt);
  saveUsers(users);
  setSession(user.email, true);
  return { name: user.name, email: user.email, propertyName: user.propertyName || '', createdAt: user.createdAt };
}

export function logoutAccount() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}
