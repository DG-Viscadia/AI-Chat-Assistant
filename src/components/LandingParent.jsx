import React from "react";
import "../styles/LandingParent.css";

import wave from "../assets/Flow1.png";
import logo from "../assets/1200px-Daiichi-sankyo_logomark.png";
import scientist from "../assets/scientist-looking-computer.png";

/**
 * Common two-column shell used by Login/Reset/NewPassword/Contact pages.
 * Width logic:
 *  - If maxWidth is passed, it wins for this page.
 *  - Else it uses CSS var --auth-form-max (set in Login.css), with 520px fallback.
 */
const LandingParent = ({ children, maxWidth, dimRight }) => {
  const style = maxWidth ? { "--lp-max": `${maxWidth}px` } : undefined;

  return (
    <div className="landing-container">
      {/* LEFT: hero */}
      <div className="landing-left">
        <img src={scientist} alt="Scientist" className="bg" />
        <div className="overlay" />
        <div className="title">Viscadia Forecasting Platform</div>
      </div>

      {/* RIGHT: logo + form, with bottom wave behind */}
      <div className={`lp-right ${dimRight ? "is-editing" : ""}`}>
        <div className="lp-shell" style={style}>
          <img src={logo} alt="Daiichi-Sankyo" className="lp-logo" />
          <div className="lp-content">{children}</div>
        </div>

        {/* Wave as page-wide background (behind content) */}
        <img src={wave} alt="" aria-hidden="true" className="lp-wave" />
      </div>
    </div>
  );
};

export default LandingParent;
