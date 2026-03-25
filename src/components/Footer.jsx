// src/components/Footer.jsx
import React from "react";
import "../styles/HeaderFooter.css";

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="footer-bar">
        <div className="footer-bar__inner">
          © {year} Viscadia. All rights reserved. Confidential.
        </div>
      </div>
    </footer>
  );
}
