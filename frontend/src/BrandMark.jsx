// src/BrandMark.jsx
//
// The original TRADEYE brand — the glossy eye mark from login-page-design.zip
// plus the Montserrat "TRADE EYE" wordmark and tagline — shared by the login
// hero (AuthPage) and the app's top navigation, so both show the same logo.
//
// `idPrefix` keeps the SVG gradient/filter ids unique if two marks are ever
// on the page at once.

export function BrandEyeMark({ idPrefix = 'eye', className = 'eye-mark' }) {
  const id = (name) => `${idPrefix}-${name}`;
  return (
    <svg className={className} viewBox="0 0 220 112" role="img" aria-label="TradeEye mark">
      <defs>
        <linearGradient id={id('dark')} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#010d12" />
          <stop offset=".38" stopColor="#062a2d" />
          <stop offset=".7" stopColor="#007765" />
          <stop offset="1" stopColor="#10d3a0" />
        </linearGradient>
        <linearGradient id={id('light')} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#003e3e" />
          <stop offset=".35" stopColor="#08a888" />
          <stop offset=".7" stopColor="#efffff" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <radialGradient id={id('pupil')} cx="35%" cy="30%">
          <stop stopColor="#13d9aa" />
          <stop offset=".5" stopColor="#00695d" />
          <stop offset="1" stopColor="#001c24" />
        </radialGradient>
        <filter id={id('shadow')}><feDropShadow dx="0" dy="7" stdDeviation="4" floodColor="#00191d" floodOpacity=".42" /></filter>
      </defs>
      <g filter={`url(#${id('shadow')})`}>
        <path d="M18 57c37-44 74-58 111-42 18 8 31 21 55 29-31 1-49-7-69-16-25-11-52-7-97 29Z" fill={`url(#${id('dark')})`} />
        <path d="M18 57c31 6 49 20 71 29 27 11 54 3 95-32-37 13-55 5-76-5-26-13-49-8-90 8Z" fill={`url(#${id('light')})`} />
        <circle cx="105" cy="57" r="29" fill={`url(#${id('pupil')})`} stroke="#d8fffa" strokeWidth="3" />
      </g>
      <g stroke="#2ef2c3" strokeWidth="3">
        <path d="M90 69V51M98 75V42M106 67V31M114 70V44M122 61V36" />
      </g>
      <g stroke="#d7fff8" strokeWidth="2"><path d="M90 55v20M98 47v28M106 36v33M114 48v24M122 40v23" /></g>
      <path d="M7 81C45 101 78 100 111 83c25-13 42-36 69-48" fill="none" stroke="#008b74" strokeWidth="1.5" />
      <path d="M66 13c42-9 80-10 103 1 11 5 12 12 3 20" fill="none" stroke="#00a983" strokeWidth="1.5" />
      <circle cx="170" cy="13" r="3.7" fill="#008f72" />
    </svg>
  );
}

// Horizontal lockup for the top nav: eye mark beside the wordmark + tagline,
// in the same colours/type as the login hero.
export function BrandLogo() {
  return (
    <span className="brand-nav">
      <BrandEyeMark idPrefix="nav-eye" className="eye-mark brand-nav__mark" />
      <span className="brand-nav__copy">
        <strong>TRADE<span>EYE</span></strong>
        <small>An <span>extra eye</span> on the market</small>
      </span>
    </span>
  );
}
