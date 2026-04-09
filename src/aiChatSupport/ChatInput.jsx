import React, { useEffect, useState } from "react";

const MAX_VISIBLE_OPTION_BUTTONS = 4;

const ChatInput = ({
  input,
  setInput,
  loading,
  handleSendMessage,
  handleOptionSelect,
  currentFollowUpQuestion
}) => {
  const [visibleOptionCount, setVisibleOptionCount] = useState(MAX_VISIBLE_OPTION_BUTTONS);

  const questionOptions = Array.isArray(currentFollowUpQuestion?.options)
    ? currentFollowUpQuestion.options
    : [];

  useEffect(() => {
    setVisibleOptionCount(MAX_VISIBLE_OPTION_BUTTONS);
  }, [currentFollowUpQuestion?.parameter, currentFollowUpQuestion?.question]);

  const visibleOptions = questionOptions.slice(0, visibleOptionCount);
  const hasMoreOptions = questionOptions.length > visibleOptionCount;

  return (
    <div
      style={{
        padding: "16px",
        borderTop: "1px solid #e0e0e0",
        background: "white"
      }}
    >
      {questionOptions.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            marginBottom: "12px"
          }}
        >
          {visibleOptions.map((option) => (
            <button
              key={`${currentFollowUpQuestion?.parameter || "option"}_${option}`}
              type="button"
              disabled={loading}
              onClick={() => handleOptionSelect?.(option)}
              style={{
                padding: "8px 12px",
                background: "#eef2ff",
                color: "#334155",
                border: "1px solid #c7d2fe",
                borderRadius: "999px",
                cursor: loading ? "not-allowed" : "pointer",
                fontSize: "13px",
                lineHeight: 1.2
              }}
            >
              {option}
            </button>
          ))}

          {hasMoreOptions && (
            <button
              type="button"
              disabled={loading}
              onClick={() => setVisibleOptionCount((count) => count + MAX_VISIBLE_OPTION_BUTTONS)}
              style={{
                padding: "8px 12px",
                background: "#f8fafc",
                color: "#475569",
                border: "1px dashed #cbd5e1",
                borderRadius: "999px",
                cursor: loading ? "not-allowed" : "pointer",
                fontSize: "13px",
                lineHeight: 1.2
              }}
            >
              More
            </button>
          )}
        </div>
      )}

      <form
        onSubmit={handleSendMessage}
        style={{
          display: "flex",
          gap: "8px"
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            questionOptions.length > 0 ? "Click an option or type your answer..." : "Type your message..."
          }
          disabled={loading}
          style={{
            flex: 1,
            padding: "10px 14px",
            border: "1px solid #ddd",
            borderRadius: "8px",
            fontSize: "14px",
            outline: "none",
            opacity: loading ? 0.6 : 1
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: "10px 20px",
            background: loading ? "#ccc" : "#667eea",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor: loading ? "not-allowed" : "pointer",
            fontSize: "14px",
            fontWeight: "600"
          }}
        >
          {loading ? "..." : "Send"}
        </button>
      </form>
    </div>
  );
};

export default ChatInput;
