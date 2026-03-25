// src/components/CreateFieldModal.jsx
// Generic Modal component for creating new fields (e.g. Tumor, Indication)

import React, { useState } from "react";
import { LuX } from "react-icons/lu";
import "../styles/CreateAssetModal.css"; // Reuse existing styles

export default function CreateFieldModal({ isOpen, onClose, onSave, title, fieldLabel, placeholder, initialValue = "" }) {
    const [value, setValue] = useState(initialValue);
    const [error, setError] = useState("");

    React.useEffect(() => {
        if (isOpen) {
            setValue(initialValue);
            setError("");
        }
    }, [isOpen, initialValue]);

    const handleSubmit = (e) => {
        e.preventDefault();

        const trimmed = value.trim();
        if (!trimmed) {
            setError(`${fieldLabel} is required`);
            return;
        }

        if (trimmed.length < 2) {
            setError(`${fieldLabel} must be at least 2 characters`);
            return;
        }

        try {
            onSave(trimmed);
            setValue("");
            setError("");
        } catch (err) {
            setError(err.message || `Failed to create ${fieldLabel.toLowerCase()}`);
        }
    };

    const handleClose = () => {
        setValue("");
        setError("");
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="asset-modal-overlay" onClick={handleClose}>
            <div className="asset-modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="asset-modal-header">
                    <h2>{title}</h2>
                    <button
                        className="asset-modal-close"
                        onClick={handleClose}
                        aria-label="Close modal"
                    >
                        <LuX size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="asset-modal-body">
                        <div className="asset-form-group">
                            <label htmlFor="field-name" className="asset-label">
                                {fieldLabel} <span style={{ color: "#ef4444" }}>*</span>
                            </label>
                            <input
                                id="field-name"
                                type="text"
                                className="asset-input"
                                value={value}
                                onChange={(e) => {
                                    setValue(e.target.value);
                                    setError("");
                                }}
                                placeholder={placeholder}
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
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="asset-btn asset-btn-primary"
                            disabled={!value.trim()}
                        >
                            Create
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
