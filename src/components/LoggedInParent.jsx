// src/components/LoggedInParent.jsx
import React, { useLayoutEffect } from "react";
import Header from "./Header";
import Footer from "./Footer";
import "../styles/LoggedInParent.css";

/* Measure an element and write its height to a CSS var */
function useSizeVar(selector, cssVar) {
  useLayoutEffect(() => {
    const el = document.querySelector(selector);
    if (!el) return;

    const set = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty(cssVar, `${h}px`);
    };

    set(); // initial
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener("load", set);
    window.addEventListener("resize", set);

    return () => {
      ro.disconnect();
      window.removeEventListener("load", set);
      window.removeEventListener("resize", set);
    };
  }, [selector, cssVar]);
}

export default function LoggedInParent({ children, active }) {
  // ✅ ensure your Header root has className="site-header"
  useSizeVar(".site-header", "--header-h");
  // Optional: keep footer var in sync too (Footer root should have class "footer-bar")
  useSizeVar(".footer-bar", "--footer-h");

  return (
    <div className="li-shell">
      <Header active={active} />
      <main className="li-main">{children}</main>
      <Footer />
    </div>
  );
}
