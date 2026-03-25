// src/components/CreatableInput.jsx
// Reusable input component that supports both dropdown selection and free text entry

import React, { useState, useRef, useEffect } from "react";

export default function CreatableInput({
  value,
  onChange,
  options = [],
  placeholder = "Select or type...",
  className = "",
  disabled = false,
  error = null,
  allowCreate = true, // NEW: Control whether users can create new values
  onCreate, // NEW: Callback when a new value is created
  id
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState(value || "");
  const [filteredOptions, setFilteredOptions] = useState(options);
  const [userIsTyping, setUserIsTyping] = useState(false);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);

  // Update input value when prop value changes
  useEffect(() => {
    setInputValue(value || "");
  }, [value]);

  // Update filtered options when options change or when user is actively typing
  useEffect(() => {
    // Safety check for options array
    const safeOptions = Array.isArray(options) ? options : [];

    // If user is not typing (just opened dropdown or selected value), show all options
    if (!userIsTyping || !inputValue || !inputValue.trim()) {
      setFilteredOptions(safeOptions);
    } else {
      // User is actively typing - filter options
      const query = inputValue.toLowerCase();
      const filtered = safeOptions.filter(opt =>
        opt && typeof opt === 'string' && opt.toLowerCase().includes(query)
      );
      setFilteredOptions(filtered);
    }
  }, [inputValue, options, userIsTyping]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleInputChange = (e) => {
    const newValue = e.target.value;
    setInputValue(newValue);
    setUserIsTyping(true); // User is actively typing

    // Only propagate value changes if allowCreate is true
    // When allowCreate is false, typing is only for filtering, not changing the value
    if (allowCreate && onChange) {
      onChange(newValue);
    }
    setIsOpen(true);
  };

  const handleOptionClick = (option, isCreation = false) => {
    // If the clicked option is already selected, unselect it by setting to empty string
    const isAlreadySelected = option && value && option.toLowerCase() === value.toLowerCase();
    const newValue = isAlreadySelected ? "" : option;

    setInputValue(newValue);
    setUserIsTyping(false); // User selected from dropdown, not typing

    if (isCreation && onCreate) {
      onCreate(newValue);
    } else if (onChange) {
      onChange(newValue);
    }
    setIsOpen(false);
  };

  const handleInputFocus = () => {
    if (!disabled) {
      setUserIsTyping(false); // Reset typing state when opening dropdown
      setIsOpen(true);
    }
  };

  const handleInputBlur = () => {
    // When allowCreate is false and dropdown closes, validate the input
    if (!allowCreate && inputValue) {
      const exactMatch = options.find(opt =>
        opt && opt.toLowerCase() === inputValue.toLowerCase()
      );
      if (!exactMatch) {
        // Revert to original value if no exact match found
        setInputValue(value || "");
      } else if (exactMatch !== value && onChange) {
        // Update with the exact match from options
        onChange(exactMatch);
        setInputValue(exactMatch);
      }
    } else if (allowCreate && inputValue && inputValue.trim()) {
      // Auto-create on blur if it's a new value
      const trimmed = inputValue.trim();
      const exists = options.some(opt => opt && opt.toLowerCase() === trimmed.toLowerCase());
      if (!exists && onCreate) {
        onCreate(trimmed);
      }
    }
    setUserIsTyping(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();

      // If allowCreate is true and it's a new value, call onCreate or handleOptionClick
      if (allowCreate && inputValue && inputValue.trim()) {
        const trimmed = inputValue.trim();
        const exists = options.some(opt => opt && opt.toLowerCase() === trimmed.toLowerCase());
        handleOptionClick(exists ? options.find(opt => opt && opt.toLowerCase() === trimmed.toLowerCase()) : trimmed, !exists);
      }
      // If allowCreate is false, only accept exact matches from options
      else if (!allowCreate && inputValue) {
        const exactMatch = options.find(opt =>
          opt && opt.toLowerCase() === inputValue.toLowerCase()
        );
        if (exactMatch && onChange) {
          onChange(exactMatch);
          setInputValue(exactMatch);
        } else {
          // Revert to original value if no match
          setInputValue(value || "");
        }
      }

      setIsOpen(false);
    } else if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
      // Revert to original value
      setInputValue(value || "");
      setUserIsTyping(false);
    }
  };

  const showCreateOption = allowCreate && inputValue && inputValue.trim() &&
    !filteredOptions.some(opt => opt && opt.toLowerCase() === inputValue.toLowerCase());

  // Check if current input value is invalid when allowCreate is false
  const showInvalidWarning = !allowCreate && userIsTyping && inputValue && inputValue.trim() &&
    !options.some(opt => opt && opt.toLowerCase() === inputValue.toLowerCase());

  return (
    <div ref={dropdownRef} style={{ position: "relative", width: "100%" }}>
      <input
        id={id}
        ref={inputRef}
        type="text"
        className={className}
        value={inputValue}
        onChange={handleInputChange}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        style={{
          paddingRight: "36px",
          cursor: disabled ? "not-allowed" : "pointer",
          width: "100%",
          boxSizing: "border-box",
          borderColor: showInvalidWarning ? "#ef4444" : undefined
        }}
      />
      {/* Dropdown Arrow Icon */}
      <div style={{
        position: "absolute",
        right: "12px",
        top: "50%",
        transform: "translateY(-50%)",
        pointerEvents: "none",
        color: "#9ca3af",
        display: "flex",
        alignItems: "center"
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </div>

      {isOpen && !disabled && filteredOptions.length > 0 && (
        <div className="creatable-dropdown">
          {filteredOptions.map((option, index) => {
            const isSelected = option && inputValue && option.toLowerCase() === inputValue.toLowerCase();
            return (
              <div
                key={index}
                className={`creatable-option ${isSelected ? "is-selected" : ""}`}
                onClick={() => handleOptionClick(option)}
              >
                {option}
              </div>
            );
          })}
        </div>
      )}

      {/* Show invalid value warning when allowCreate is false */}
      {showInvalidWarning && (
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          marginTop: "6px",
          padding: "8px 12px",
          backgroundColor: "#fef2f2",
          border: "1px solid #fecaca",
          borderRadius: "6px",
          fontSize: "13px",
          color: "#991b1b"
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span style={{ fontWeight: 500 }}>
            Value not found. Please select a valid option from the dropdown.
          </span>
        </div>
      )}

      {error && (
        <span className="ra-form-error" style={{ display: "block", marginTop: "4px" }}>
          ⚠ {error}
        </span>
      )}
    </div>
  );
}
