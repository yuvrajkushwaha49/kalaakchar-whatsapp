import React, { useState } from 'react';
import { Link } from 'react-router-dom';

export function AuthTabs({ active }) {
  return (
    <nav className="auth-tabs" aria-label="Account access">
      <Link to="/login" className={`auth-tab ${active === 'signin' ? 'active' : ''}`} aria-current={active === 'signin' ? 'page' : undefined}>
        Sign In
      </Link>
      <Link to="/register" className={`auth-tab ${active === 'signup' ? 'active' : ''}`} aria-current={active === 'signup' ? 'page' : undefined}>
        Sign Up
      </Link>
    </nav>
  );
}

export function PasswordField({ id, label, action, ...inputProps }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-field">
      <div className="auth-label-row">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className="auth-password-wrap">
        <input id={id} type={visible ? 'text' : 'password'} className="auth-input" {...inputProps} />
        <button
          type="button"
          className="auth-eye-btn"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          <i className={`bi ${visible ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
        </button>
      </div>
    </div>
  );
}

// Returns the first unmet password rule as a message, or '' when the password is fine.
// Keep these rules in step with backend/src/utils/passwordPolicy.js.
export function getPasswordError({ password, name = '', email = '' }) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[^\p{L}\s]/u.test(password)) return 'Password must contain a number or symbol.';

  const lower = password.toLowerCase();
  const personal = [...name.toLowerCase().split(/\s+/), email.toLowerCase().split('@')[0]]
    .filter((part) => part.length >= 3);
  if (personal.some((part) => lower.includes(part))) {
    return 'Password cannot contain your name or email address.';
  }
  return '';
}
