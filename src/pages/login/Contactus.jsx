// src/pages/Contactus.jsx
import React, { useEffect, useRef, useState } from "react";
import "../../styles/Login.css";
import { useNavigate } from "react-router-dom";
import LandingParent from "../../components/LandingParent";
import { Paperclip, X } from "lucide-react";
import { submitContactForm } from "../../api/apiService";


const MAX_TOTAL_BYTES = 5 * 1024 * 1024; // 5 MB

export default function ContactUs() {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);
  const firstFieldRef = useRef(null); // focus after "Send another"

  const [website, setWebsite] = useState(""); // honeypot
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Success modal
  const [showSuccess, setShowSuccess] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    if (showSuccess) html.classList.add("modal-open");
    else html.classList.remove("modal-open");
    return () => html.classList.remove("modal-open");
  }, [showSuccess]);

  // ---- Helpers (computed each render) ----
  const totalBytes = (arr) => arr.reduce((s, f) => s + (f?.size || 0), 0);
  const totalSelectedBytes = totalBytes(files);
  const totalSelectedMB = (totalSelectedBytes / (1024 * 1024)).toFixed(2);

  const anyFileOverLimit = files.some((f) => f.size > MAX_TOTAL_BYTES);
  const overTotalLimit = totalSelectedBytes > MAX_TOTAL_BYTES;

  // NOTE: Turn the note red ONLY when TOTAL exceeds 5 MB
  const showAttachErrorStyle = overTotalLimit;

  function onPickFiles(e) {
    const selected = Array.from(e.target.files || []);
    const all = [...files, ...selected];

    // dedupe by (name,size,lastModified)
    const seen = new Set();
    const deduped = all.filter((f) => {
      const key = `${f.name}_${f.size}_${f.lastModified}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    setFiles(deduped);
    if (fileInputRef.current) fileInputRef.current.value = ""; // allow same file again
  }

  function removeFile(idx) {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function resetForm() {
    setName("");
    setEmail("");
    setSubject("");
    setMessage("");
    setFiles([]);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    // focus first field after the modal closes
    setTimeout(() => firstFieldRef.current?.focus(), 10);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    const n = (name || "").trim();
    const em = (email || "").trim();
    const s = (subject || "").trim();
    const m = (message || "").trim();
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em);

    if (!n || !ok || !m) {
      setError("Please enter your Name, a valid Email address, and a Message.");
      return;
    }
    if (website) { setError("Submission blocked."); return; }

    // Defense-in-depth: block submit if TOTAL size > 5 MB
    if (overTotalLimit) {
      setError("Total attachment size cannot exceed 5 MB. Please remove or compress your files.");
      return;
    }

    setIsSubmitting(true);
    try {
      const controller = new AbortController();
      const to = setTimeout(() => controller.abort(), 15000);

      let body;
      let headers = {};

      if (files.length > 0) {
        // NOTE: Power Automate may not parse multipart. Consider base64 JSON if needed.
        const form = new FormData();
        form.append("firstName", n);
        form.append("email", em);
        form.append("subject", s);
        form.append("message", m);
        files.forEach((f) => form.append("attachments", f, f.name));
        body = form; // multipart
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({ firstName: n, email: em, subject: s, message: m });
      }

      await submitContactForm({ body, headers, signal: controller.signal });
      clearTimeout(to);

      // Show success modal
      setShowSuccess(true);
    } catch (err) {
      console.error(err);
      setError("Something went wrong sending your message. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <LandingParent maxWidth={640} dimRight={showSuccess}>
      {/* Success Modal — direct child of lp-content */}
      {showSuccess && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-success-title"
        >
          <div className="modal-card">
            <h3 id="contact-success-title">Message sent</h3>
            <p>Thanks! Your message has been sent.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate("/login")}
              >
                Back to Login
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => { setShowSuccess(false); resetForm(); }}
              >
                Send another
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="cu-pane">
        {/* Success Modal */}
        <form className="contact-card" onSubmit={handleSubmit}>
          <h2 className="contact-title">Contact Support</h2>

          <input
            ref={firstFieldRef}
            type="text"
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
          />

          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
          />

          <input
            type="text"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={isSubmitting}
          />

          {/* Honeypot */}
          <div style={{ position: "absolute", left: "-10000px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          {/* Attach files */}
          <div className="attach-wrap">
            <input
              id="contact-attachments"
              ref={fileInputRef}
              type="file"
              className="visually-hidden"
              multiple
              onChange={onPickFiles}
              disabled={isSubmitting}
            />
            <label htmlFor="contact-attachments" className="attach-link">
              <Paperclip size={16} aria-hidden="true" />
              Attach files
            </label>

            {/* Inline note — turns red ONLY when TOTAL exceeds 5 MB; bolds selected size then */}
            <div
              className={`attach-note ${showAttachErrorStyle ? "error" : ""}`}
              aria-live="polite"
              id="attach-note"
            >
              Total attachments must be 5&nbsp;MB or less
              {files.length > 0 && (
                <>
                  {" "}
                  -{" "}
                  {showAttachErrorStyle ? (
                    <strong className="attach-size-strong">
                      {totalSelectedMB} MB selected
                    </strong>
                  ) : (
                    <span>{totalSelectedMB} MB selected</span>
                  )}
                </>
              )}
              .
              {/* Screen-reader-only clarifications, no extra visual lines */}
              {anyFileOverLimit && (
                <span className="visually-hidden">
                  {" "}One or more files exceed 5 MB each.
                </span>
              )}
              {overTotalLimit && (
                <span className="visually-hidden">
                  {" "}Total selected size exceeds 5 MB.
                </span>
              )}
            </div>

            {files.length > 0 && (
              <div className="file-list" aria-live="polite">
                {files.map((f, i) => (
                  <span key={`${f.name}-${f.size}-${i}`} className="file-pill">
                    <span className="name" title={f.name}>{f.name}</span>
                    <button
                      type="button"
                      className="remove"
                      onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))}
                      aria-label={`Remove ${f.name}`}
                      title="Remove file"
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <textarea
            rows={6}
            placeholder="Write your message here..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={isSubmitting}
          />

          {error && <p className="hint error">{error}</p>}

          <div className="form-actions two">
            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting || overTotalLimit}
              aria-disabled={isSubmitting || overTotalLimit}
              aria-describedby="attach-note"
              title={overTotalLimit ? "Total attachment size exceeds 5 MB" : undefined}
            >
              {isSubmitting ? "Sending…" : "Submit"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate("/login")}
              disabled={isSubmitting}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </LandingParent>
  );
}
