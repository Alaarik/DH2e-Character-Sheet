export default function Login({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="dataslate-wrapper dataslate-wrapper--login">
      <div className="dataslate-chassis dataslate-chassis--login">
        {/* Left Bezel (desktop) */}
        <div className="dataslate-bezel-left dataslate-bezel-left--login">
          <div className="dataslate-bezel-left-label">
            <div className="dataslate-aquila-isolate">
              <div className="dataslate-bezel-aquila-wrapper">
                <img src="/crt-aquila.png" className="dataslate-bezel-aquila-img" alt="" />
              </div>
            </div>
            <span className="dataslate-bezel-text">IMPERIUM DATA SLATE Model 75.RT&#8209;E1.41K</span>
          </div>
        </div>

        {/* Center CRT Screen */}
        <div className="dataslate-center-column">
          <div className="dataslate-center dataslate-center--login">
            <div className="crt-inquisition-watermark" />
            <div className="crt-aquila-watermark" />

            <div className="dataslate-login-screen">
              <div className="dataslate-login-topbar">
                <span>++ COGITATOR TERMINAL 75.RT-E1.41K ++</span>
                <span className="dataslate-login-status-dot">● VOX-LINK READY</span>
              </div>

              <div className="dataslate-login-card">
                <div className="dataslate-login-emblem">
                  <img src="/crt-aquila.png" alt="Imperial Aquila" className="dataslate-login-aquila" />
                </div>

                <div className="dataslate-login-kicker">INQUISITORIAL TASK FORCE G-1289</div>
                <h1 className="dataslate-login-title">DARK HERESY</h1>
                <p className="dataslate-login-subtitle">OPERATIVE DOSSIER &amp; CHARACTER COGITATOR</p>

                <div className="dataslate-login-readout">
                  <div className="dataslate-login-readout__row">
                    <span>CLEARANCE</span>
                    <strong>ACOLYTE / VERIFICATION REQUIRED</strong>
                  </div>
                  <div className="dataslate-login-readout__row">
                    <span>ARCHIVE</span>
                    <strong>ORDO HERETICUS // TERTIUM SECTOR</strong>
                  </div>
                  <div className="dataslate-login-readout__row">
                    <span>PROTOCOL</span>
                    <strong>DISCORD VOX-IDENT OAUTH2</strong>
                  </div>
                </div>

                <button
                  className="dataslate-login-btn"
                  onClick={onLogin}
                  id="login-button"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z"/>
                  </svg>
                  <span>AUTHENTICATE VIA DISCORD</span>
                </button>
              </div>

              <div className="dataslate-login-footer">
                ++ THOUGHT FOR THE DAY: INNOCENCE PROVES NOTHING ++
              </div>
            </div>
          </div>
        </div>

        {/* Right Bezel (desktop) */}
        <div className="dataslate-bezel-right dataslate-bezel-right--login">
          <div className="dataslate-bezel-right-greeble" />
          <div className="dataslate-bezel-right-greeble" />
        </div>
      </div>
    </div>
  );
}
