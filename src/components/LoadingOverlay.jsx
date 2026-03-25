import React from "react";

export default function LoadingOverlay({ message = "Loading..." }) {
  return (
    <div className="kh-loading" role="status" aria-live="polite" aria-busy="true">
      <div className="kh-loading__box" role="alert" aria-label={message}>
        <div className="kh-spinner" aria-hidden="true" />
        <div className="kh-loading__msg">{message}</div>
      </div>
    </div>
  );
}
