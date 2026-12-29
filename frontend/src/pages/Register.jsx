import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { AuthTabs, PasswordField, getPasswordError } from '../components/AuthParts';

export default function Register() {
  const [formData, setFormData] = useState({
    businessName: '',
    name: '',
    email: '',
    phone: '',
    password: '',
    timezone: 'Asia/Kolkata'
  });
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setPasswordError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const problem = getPasswordError(formData)
      || (formData.password !== confirmPassword ? 'Passwords do not match.' : '');
    setPasswordError(problem);
    if (problem) return;

    setLoading(true);

    try {
      await register(formData);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthTabs active="signup" />

      {error && (
        <div className="alert alert-danger py-2 small d-flex align-items-center gap-2 mb-3" role="alert">
          <i className="bi bi-exclamation-triangle-fill flex-shrink-0"></i>
          <div>{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="auth-field-pair">
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="reg-name">Full Name</label>
            </div>
            <input
              id="reg-name"
              type="text"
              name="name"
              className="auth-input"
              value={formData.name}
              onChange={handleChange}
              autoComplete="name"
              minLength={2}
              required
            />
          </div>
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="reg-business">Business Name</label>
            </div>
            <input
              id="reg-business"
              type="text"
              name="businessName"
              className="auth-input"
              value={formData.businessName}
              onChange={handleChange}
              autoComplete="organization"
              minLength={2}
              required
            />
          </div>
        </div>

        <div className="auth-field-pair">
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="reg-email">Email Id</label>
            </div>
            <input
              id="reg-email"
              type="email"
              name="email"
              className="auth-input"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              required
            />
          </div>
          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="reg-phone">Contact Number</label>
            </div>
            <input
              id="reg-phone"
              type="tel"
              name="phone"
              className="auth-input"
              placeholder="+91 98765 43210"
              value={formData.phone}
              onChange={handleChange}
              autoComplete="tel"
              minLength={7}
              required
            />
          </div>
        </div>

        <div className="auth-field-pair">
          <PasswordField
            id="reg-password"
            name="password"
            label="Password"
            value={formData.password}
            onChange={handleChange}
            autoComplete="new-password"
            aria-invalid={Boolean(passwordError)}
            aria-describedby="reg-password-error"
            required
          />
          <PasswordField
            id="reg-confirm-password"
            label="Confirm Password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setPasswordError('');
            }}
            autoComplete="new-password"
            aria-invalid={Boolean(passwordError)}
            aria-describedby="reg-password-error"
            required
          />
        </div>
        <p id="reg-password-error" className="auth-field-error" role="alert">{passwordError}</p>

        <div className="auth-field">
          <div className="auth-label-row">
            <label htmlFor="reg-timezone">Timezone</label>
          </div>
          <select
            id="reg-timezone"
            name="timezone"
            className="auth-input"
            value={formData.timezone}
            onChange={handleChange}
          >
            <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
            <option value="UTC">UTC</option>
            <option value="America/New_York">America/New York (EST)</option>
            <option value="Europe/London">Europe/London (GMT)</option>
            <option value="Asia/Dubai">Asia/Dubai (GST)</option>
          </select>
        </div>

        <button type="submit" disabled={loading} className="auth-submit">
          {loading ? <span className="spinner-border spinner-border-sm" role="status" aria-label="Creating account"></span> : 'Create Account'}
        </button>
      </form>
    </div>
  );
}
