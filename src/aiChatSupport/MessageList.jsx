import React from "react";

const MessageList = ({ messages, loading, messagesEndRef }) => {
  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        background: "#f8f9fa"
      }}
    >
      {messages.map((msg) => (
        <div
          key={msg.id}
          style={{
            display: "flex",
            justifyContent: msg.sender === "user" ? "flex-end" : "flex-start"
          }}
        >
          <div
            style={{
              maxWidth: "70%",
              padding: "12px 16px",
              borderRadius: "12px",
              background: msg.sender === "user" ? "#667eea" : "#e8eaf6",
              color: msg.sender === "user" ? "white" : "#333",
              fontSize: "14px",
              lineHeight: "1.4",
              boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
              whiteSpace: "pre-wrap"
            }}
          >
            {msg.text}
          </div>
        </div>
      ))}

      {loading && (
        <div style={{ display: "flex", justifyContent: "flex-start" }}>
          <div
            style={{
              padding: "12px 16px",
              borderRadius: "12px",
              background: "#e8eaf6",
              color: "#333"
            }}
          >
            <span style={{ animation: "blink 1.4s infinite" }}>●●●</span>
            <style>{`
              @keyframes blink {
                0%, 20%, 50%, 80%, 100% { opacity: 1; }
                40% { opacity: 0.5; }
                60% { opacity: 0.7; }
              }
            `}</style>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
};

export default MessageList;