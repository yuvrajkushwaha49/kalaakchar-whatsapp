import React from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import AuthShowcase from '../components/AuthShowcase';
import iconImg from '../assets/icon.webp';
import logoImg from '../assets/logo.webp';

export default function AuthLayout() {
  const isSignUp = useLocation().pathname === '/register';

  return (
    <div className="auth-layout-wrapper">
      <AuthShowcase />

      <main className="auth-pane">
        <div className="auth-pane-inner">
          <div className="auth-brand" role="img" aria-label="Pragati AI">
            <span className="auth-brand-icon"><img src={iconImg} alt="" /></span>
            <img className="auth-brand-word" src={logoImg} alt="" />
          </div>
          <Outlet />
        </div>

        <footer className="auth-legal">
          {isSignUp ? "By signing up to create an account I accept Company's" : "By signing in I accept Company's"}
          <br />
          <Link to="/terms">Terms of use</Link> <span>&amp;</span> <Link to="/privacy">Privacy Policy.</Link>
        </footer>
      </main>
    </div>
  );
}
