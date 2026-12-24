import React, { useEffect, useState } from 'react';

const SLIDES = [
  {
    lead: 'Turn Conversations Into',
    accent: 'Customers.',
    text: 'Create campaigns, automate customer conversations and grow your business with AI-powered WhatsApp marketing.'
  },
  {
    lead: 'Reply Instantly, Even',
    accent: 'Offline.',
    text: 'Let your AI chatbot and auto-replies answer customer questions while your team focuses on what matters.'
  },
  {
    lead: 'See What Drives Your',
    accent: 'Growth.',
    text: 'Track campaigns, conversations and leads in one place, and know exactly what is working.'
  }
];

function FeatureCard({ x, y, width, label, children }) {
  // The outer group holds the position because a CSS transform would override it.
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="auth-float">
        <rect width={width} height="55" rx="10" fill="#fff" fillOpacity=".92" filter="url(#auth-shadow)" />
        <g transform="translate(17 12)">{children}</g>
        <text x="56" y="33" fontSize="16" fontWeight="600" fill="#0b0f0c">{label}</text>
      </g>
    </g>
  );
}

function Illustration() {
  return (
    <svg className="auth-illustration" viewBox="0 0 640 330" aria-hidden="true">
      <defs>
        <filter id="auth-shadow" x="-20%" y="-30%" width="140%" height="180%">
          <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#0a6b32" floodOpacity=".16" />
        </filter>
        <linearGradient id="auth-wa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3ddc2f" />
          <stop offset="1" stopColor="#0aa82f" />
        </linearGradient>
      </defs>

      <g className="auth-flow" fill="none" stroke="#22b24c" strokeWidth="2.2" strokeDasharray="8 6">
        <path d="M112 66C120 105 145 128 184 136" />
        <path d="M232 54Q258 62 268 84" />
        <path d="M388 84Q400 58 428 52" />
        <path d="M518 66C508 104 484 126 448 134" />
        <path d="M108 234C118 270 145 290 184 294" />
        <path d="M448 172Q492 172 514 200" />
        <path d="M528 252C512 284 486 300 448 300" />
      </g>

      <g filter="url(#auth-shadow)">
        <rect x="180" y="82" width="272" height="228" rx="13" fill="#fff" />
        <path d="M180 111V95a13 13 0 0 1 13-13h246a13 13 0 0 1 13 13v16z" fill="#046b41" />
      </g>
      <circle cx="201" cy="97" r="4.8" fill="#f6e3c5" />
      <circle cx="217" cy="97" r="4.8" fill="#fff" />
      <circle cx="233" cy="97" r="4.8" fill="#fff" />
      <rect x="192" y="120" width="248" height="178" rx="9" fill="#dbeae3" />

      <circle className="auth-ring" cx="320" cy="176" r="43" fill="#12b83c" />
      <g className="auth-wa">
        <g filter="url(#auth-shadow)">
          <path d="M320 133a43 43 0 1 1-20 81l-24 6 7-23a43 43 0 0 1 37-64z" fill="#fff" />
        </g>
        <circle cx="320" cy="176" r="36" fill="url(#auth-wa)" />
        <path d="M288 188l-4 24 24-6z" fill="#0fae30" />
        <path transform="translate(300 156) scale(2.5)" fill="#fff" d="M3.65 1.33a.68.68 0 0 0-1.01-.06L1.6 2.3c-.48.49-.66 1.18-.45 1.77a17.6 17.6 0 0 0 4.17 6.61 17.6 17.6 0 0 0 6.61 4.17c.59.21 1.28.03 1.77-.45l1.03-1.04a.68.68 0 0 0-.06-1.01l-2.31-1.8a.68.68 0 0 0-.58-.12l-2.19.55a1.75 1.75 0 0 1-1.66-.46L5.48 8.06a1.75 1.75 0 0 1-.46-1.66l.55-2.19a.68.68 0 0 0-.12-.58z" />
      </g>
      <g className="auth-twinkle" stroke="#12b83c" strokeWidth="5" strokeLinecap="round">
        <path d="M363 137l4-11M373 143l10-8M375 151l13-1" />
      </g>

      <g className="auth-bubble">
        <rect x="205" y="229" width="88" height="25" rx="5" fill="#fff" filter="url(#auth-shadow)" />
        <path d="M214 237h69" stroke="#3aa36b" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M214 245h58" stroke="#5fc48c" strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <g className="auth-bubble auth-bubble-reply">
        <rect x="298" y="263" width="94" height="25" rx="5" fill="#fff" filter="url(#auth-shadow)" />
        <path d="M307 271h75" stroke="#3aa36b" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M307 279h66" stroke="#5fc48c" strokeWidth="3.4" strokeLinecap="round" />
      </g>

      <FeatureCard x={42} y={8} width={196} label="Bulk Campaigns">
        <path d="M4 12L22 3v22L4 19z" fill="#35b558" />
        <path d="M22 3q7 11 0 22-5-11 0-22z" fill="#c9752e" />
        <rect y="11" width="7" height="9" rx="3" fill="#1c7d3a" />
        <path d="M7 20h6l2 9h-5z" fill="#e0a03b" />
      </FeatureCard>
      <FeatureCard x={410} y={8} width={168} label="AI Chatbot">
        <path d="M15 1v6" stroke="#6a45c9" strokeWidth="2.5" />
        <circle cx="15" cy="2" r="2.5" fill="#6a45c9" />
        <rect y="13" width="30" height="10" rx="4" fill="#6a45c9" />
        <rect x="3" y="6" width="24" height="22" rx="7" fill="#6a45c9" />
        <rect x="6" y="9" width="18" height="16" rx="5" fill="#ece5ff" />
        <circle cx="11" cy="15" r="2" fill="#3d2590" />
        <circle cx="19" cy="15" r="2" fill="#3d2590" />
        <path d="M11 20q4 3 8 0" fill="none" stroke="#3d2590" strokeWidth="1.8" strokeLinecap="round" />
      </FeatureCard>
      <FeatureCard x={2} y={179} width={164} label="Automation">
        <path d="M19 1L5 18h9l-4 13 15-18h-9z" fill="#ffb31a" stroke="#ee8d0c" strokeLinejoin="round" />
      </FeatureCard>
      <FeatureCard x={478} y={199} width={156} label="Analytics">
        <g className="auth-bars" fill="#2f6fe0">
          <rect x="1" y="17" width="7" height="12" rx="1.5" />
          <rect x="11" y="10" width="7" height="19" rx="1.5" />
          <rect x="21" y="2" width="7" height="27" rx="1.5" />
        </g>
      </FeatureCard>
    </svg>
  );
}

export default function AuthShowcase() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setTimeout(() => setActive((active + 1) % SLIDES.length), 6000);
    return () => clearTimeout(timer);
  }, [active]);

  const slide = SLIDES[active];

  return (
    <aside className="auth-showcase" aria-label="About Pragati AI">
      <svg className="auth-waves" viewBox="0 0 720 1025" preserveAspectRatio="none" aria-hidden="true">
        <path d="M720 238C640 290 610 345 520 372S330 560 200 560 60 610 0 690V1025H720z" fill="#5fe08a" fillOpacity=".2" />
        <path d="M0 352C110 370 190 430 250 510S480 480 720 388V1025H0z" fill="#4fdc7c" fillOpacity=".2" />
        <path d="M0 540C120 560 180 620 300 640S560 600 720 560V1025H0z" fill="#fff" fillOpacity=".14" />
        <path d="M0 688C110 620 220 640 330 680S580 720 720 640V1025H0z" fill="#fff" fillOpacity=".16" />
      </svg>

      <header className="auth-showcase-head">
        <h1>
          Welcome to Pragati AI
          <svg className="auth-spark auth-twinkle" viewBox="0 0 40 40" aria-hidden="true">
            <path d="M6 16l5-13M15 24L29 12M18 34l18-2" stroke="#12b83c" strokeWidth="6" strokeLinecap="round" />
          </svg>
        </h1>
        <p>Your All-in-One WhatsApp Marketing &amp; Automation Platform.</p>
      </header>

      <Illustration />

      <div className="auth-slide" key={active}>
        <h2>
          {slide.lead}{' '}
          <span className="auth-slide-accent">
            {slide.accent}
            <svg viewBox="0 0 160 14" preserveAspectRatio="none" aria-hidden="true">
              <path className="auth-underline" pathLength="1" d="M3 11Q75 0 157 5" fill="none" stroke="#12b83c" strokeWidth="5" strokeLinecap="round" />
            </svg>
          </span>
        </h2>
        <p>{slide.text}</p>
      </div>

      <div className="auth-dots">
        {SLIDES.map((item, index) => (
          <button
            key={item.accent}
            type="button"
            className={index === active ? 'active' : ''}
            aria-label={`Show slide ${index + 1} of ${SLIDES.length}`}
            aria-current={index === active ? 'true' : undefined}
            onClick={() => setActive(index)}
          />
        ))}
      </div>
    </aside>
  );
}
