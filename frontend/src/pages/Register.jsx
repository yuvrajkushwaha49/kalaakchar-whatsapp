import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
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

  // Email OTP Verification states
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [emailStatusMsg, setEmailStatusMsg] = useState({ type: '', text: '' });

  const { register } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
    setPasswordError('');
    if (name === 'email') {
      setEmailVerified(false);
      setEmailVerificationToken('');
      setOtpSent(false);
      setOtpCode('');
      setEmailStatusMsg({ type: '', text: '' });
    }
  };

  const handleSendEmailOtp = async () => {
    if (!formData.email.trim()) {
      setEmailStatusMsg({ type: 'danger', text: 'Please enter your email address first.' });
      return;
    }
    setSendingOtp(true);
    setEmailStatusMsg({ type: '', text: '' });
    setError('');
    try {
      const res = await api.post('/auth/send-register-otp', {
        email: formData.email.trim(),
        name: formData.name.trim()
      });
      if (res.data?.success) {
        setOtpSent(true);
        const devHint = res.data?.data?.devOtp ? ` (Dev OTP: ${res.data.data.devOtp})` : '';
        setEmailStatusMsg({
          type: 'info',
          text: `6-digit OTP sent to ${formData.email.trim()}.${devHint}`
        });
      }
    } catch (err) {
      setEmailStatusMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to send verification OTP.'
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (!otpCode.trim()) {
      setEmailStatusMsg({ type: 'danger', text: 'Please enter the OTP sent to your email.' });
      return;
    }
    setVerifyingOtp(true);
    setEmailStatusMsg({ type: '', text: '' });
    try {
      const res = await api.post('/auth/verify-register-otp', {
        email: formData.email.trim(),
        otp: otpCode.trim()
      });
      if (res.data?.success && res.data?.data?.verificationToken) {
        setEmailVerified(true);
        setEmailVerificationToken(res.data.data.verificationToken);
        setOtpSent(false);
        setEmailStatusMsg({ type: 'success', text: 'Email verified successfully!' });
      }
    } catch (err) {
      setEmailStatusMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Invalid or expired OTP.'
      });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!emailVerified || !emailVerificationToken) {
      setError('Please verify your email address before creating an account.');
      return;
    }

    const problem = getPasswordError(formData)
      || (formData.password !== confirmPassword ? 'Passwords do not match.' : '');
    setPasswordError(problem);
    if (problem) return;

    setLoading(true);

    try {
      await register({ ...formData, emailVerificationToken });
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

        <div className="auth-field">
          <div className="auth-label-row">
            <label htmlFor="reg-email">Email Id</label>
            {emailVerified && (
              <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1" style={{ fontSize: '0.72rem' }}>
                <i className="bi bi-check-circle-fill me-1"></i>Email Verified
              </span>
            )}
          </div>
          <div className="d-flex align-items-stretch gap-2">
            <input
              id="reg-email"
              type="email"
              name="email"
              className="auth-input flex-grow-1"
              placeholder="you@company.com"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              required
            />
            {!emailVerified && (
              <button
                type="button"
                onClick={handleSendEmailOtp}
                disabled={sendingOtp || !formData.email.trim()}
                className="btn fw-semibold text-white text-nowrap px-3 d-inline-flex align-items-center justify-content-center"
                style={{
                  borderRadius: 10,
                  minWidth: 112,
                  background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                  border: 'none',
                  fontSize: '0.85rem'
                }}
              >
                {sendingOtp ? (
                  <span className="spinner-border spinner-border-sm" role="status"></span>
                ) : (
                  <span>{otpSent ? 'Resend OTP' : 'Send OTP'}</span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Inline Email OTP Verification Box */}
        {otpSent && !emailVerified && (
          <div className="p-3 rounded-3 mb-3 border" style={{ background: '#ECFDF5', borderColor: '#A7F3D0' }}>
            <div className="small fw-semibold text-dark mb-2 d-flex align-items-center justify-content-between gap-2">
              <span>
                <i className="bi bi-envelope-check text-success me-1"></i>
                Enter 6-digit OTP sent to <span className="text-success">{formData.email}</span>
              </span>
            </div>
            <div className="d-flex align-items-stretch gap-2">
              <input
                type="text"
                className="auth-input flex-grow-1 font-monospace"
                style={{ letterSpacing: '0.18em', fontWeight: 600 }}
                placeholder="6-digit OTP"
                maxLength={10}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
              />
              <button
                type="button"
                onClick={handleVerifyEmailOtp}
                disabled={verifyingOtp || !otpCode.trim()}
                className="btn btn-success fw-semibold text-nowrap px-4"
                style={{ borderRadius: 10, minWidth: 112 }}
              >
                {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
              </button>
            </div>
          </div>
        )}

        {emailStatusMsg.text && (
          <div className={`small mb-3 fw-semibold ${
            emailStatusMsg.type === 'success' ? 'text-success' :
            emailStatusMsg.type === 'danger' ? 'text-danger' : 'text-primary'
          }`}>
            {emailStatusMsg.text}
          </div>
        )}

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

        <button
          type="submit"
          disabled={loading || !emailVerified}
          className="auth-submit"
          style={!emailVerified ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
        >
          {loading ? <span className="spinner-border spinner-border-sm" role="status" aria-label="Creating account"></span> : 'Create Account'}
        </button>
        {!emailVerified && (
          <p className="text-center text-muted small mt-2 mb-0">
            <i className="bi bi-shield-lock me-1 text-success"></i>
            Verify your Email Id above to enable Create Account.
          </p>
        )}
      </form>
    </div>
  );
}
