const ID_HASH_SALT = import.meta.env.VITE_ID_HASH_SALT || 'kalaakchar_url_salt_2026_x9k2';

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function getKeystreamByte(salt, index) {
  const mixed = fnv1a32(`${salt}::${index}`);
  return (mixed ^ (mixed >>> 8) ^ (mixed >>> 16)) & 0xff;
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encode a numeric or string ID into a salted, URL-safe hash token
 */
export function encodeId(id) {
  if (id === null || id === undefined || id === '') return '';
  const raw = String(id).trim();
  const tag = (fnv1a32(`${ID_HASH_SALT}:${raw}`) & 0xffff).toString(16).padStart(4, '0');
  const payload = `${tag}:${raw}`;

  const out = new Uint8Array(payload.length);
  for (let i = 0; i < payload.length; i++) {
    out[i] = payload.charCodeAt(i) ^ getKeystreamByte(ID_HASH_SALT, i);
  }
  return toBase64Url(out);
}

/**
 * Decode a salted URL hash token back to the original ID
 */
export function decodeId(token) {
  if (token === null || token === undefined || token === '') return '';
  const str = String(token).trim();
  if (/^\d+$/.test(str)) return str;

  try {
    const bytes = fromBase64Url(str);
    let decoded = '';
    for (let i = 0; i < bytes.length; i++) {
      decoded += String.fromCharCode(bytes[i] ^ getKeystreamByte(ID_HASH_SALT, i));
    }
    const colonIdx = decoded.indexOf(':');
    if (colonIdx !== 4) return str;

    const tag = decoded.slice(0, 4);
    const raw = decoded.slice(5);
    const expectedTag = (fnv1a32(`${ID_HASH_SALT}:${raw}`) & 0xffff).toString(16).padStart(4, '0');
    if (tag !== expectedTag) return str;
    return raw;
  } catch (_) {
    return str;
  }
}
