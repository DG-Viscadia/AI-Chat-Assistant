import React, { useState } from "react";
import { Eye, EyeOff, Check, X } from "lucide-react";

const PasswordInput = ({
  value,
  onChange,
  placeholder = "Password",
  showValidation = false,
  isValid = false,
  showEye = true,
  ...inputProps
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const hasValue = (value ?? "").length > 0;

  return (
    <div className="password-field">
      <input
        type={showPassword ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        readOnly={false}
        inputMode="text"
        {...inputProps}
      />

      {showValidation && hasValue && (
        <span className={`validation-pill ${isValid ? "ok" : "bad"}`}>
          {isValid ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
        </span>
      )}

      {showEye && hasValue && (
        <button
          type="button"
          className="eye-btn"
          onClick={() => setShowPassword((prev) => !prev)}
          aria-label={showPassword ? "Hide password" : "Show password"}
        >
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      )}
    </div>
  );
};

export default PasswordInput;