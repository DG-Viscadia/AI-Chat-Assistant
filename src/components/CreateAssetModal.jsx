// src/components/CreateAssetModal.jsx
// Modal component for creating new assets

import React, { useState } from "react";
import { LuX } from "react-icons/lu";
import "../styles/CreateAssetModal.css";

export default function CreateAssetModal({ isOpen, onClose, onCreateAsset, loading }) {
  const [assetName, setAssetName] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmed = assetName.trim();
    if (!trimmed) {
      setError("Asset name is required");
      return;
    }

    if (trimmed.length < 2) {
      setError("Asset name must be at least 2 characters");
      return;
    }

    try {
      await onCreateAsset(trimmed);
      // Success - parent will close modal
      setAssetName("");
      setError("");
    } catch (err) {
      setError(err.message || "Failed to create asset");
    }
  };

  const handleClose = () => {
    if (!loading) {
      setAssetName("");
      setError("");
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="asset-modal-overlay" onClick={handleClose}>
      <div className="asset-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="asset-modal-header">
          <h2>Create New Asset</h2>
          <button
            className="asset-modal-close"
            onClick={handleClose}
            disabled={loading}
            aria-label="Close modal"
          >
            <LuX size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="asset-modal-body">
            <div className="asset-form-group">
              <label htmlFor="asset-name" className="asset-label">
                Asset Name <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <input
                id="asset-name"
                type="text"
                className="asset-input"
                value={assetName}
                onChange={(e) => {
                  setAssetName(e.target.value);
                  setError("");
                }}
                placeholder="e.g., R-DXd"
                disabled={loading}
                autoFocus
              />
              {error && (
                <span className="asset-error">⚠ {error}</span>
              )}
            </div>
          </div>

          <div className="asset-modal-footer">
            <button
              type="button"
              className="asset-btn asset-btn-secondary"
              onClick={handleClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="asset-btn asset-btn-primary"
              disabled={loading || !assetName.trim()}
            >
              {loading ? "Creating..." : "Create Asset"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
