// Keep these rules in step with getPasswordError in frontend/src/components/AuthParts.jsx.

/** Returns the first unmet rule as a message, or '' when the password is acceptable. */
export function getPasswordError({ password, name = '', email = '' }) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[^\p{L}\s]/u.test(password)) return 'Password must contain a number or symbol.';

  const lower = password.toLowerCase();
  const personal = [...(name || '').toLowerCase().split(/\s+/), (email || '').toLowerCase().split('@')[0]]
    .filter((part) => part.length >= 3);
  if (personal.some((part) => lower.includes(part))) {
    return 'Password cannot contain your name or email address.';
  }
  return '';
}

export function assertPasswordAllowed(details) {
  const message = getPasswordError(details);
  if (message) {
    const error = new Error(message);
    error.statusCode = 400;
    error.code = 'WEAK_PASSWORD';
    throw error;
  }
}
