import React from "react";
import MessageList from "./MessageList";
import ChatInput from "./ChatInput";

const ChatWindow = ({
  messages,
  loading,
  messagesEndRef,
  input,
  setInput,
  handleSendMessage,
  handleOptionSelect,
  currentFollowUpQuestion,
  onClose
}) => {
  return (
    <div
      style={{
        position: "fixed",
        bottom: "30px",
        right: "30px",
        width: "400px",
        maxHeight: "600px",
        background: "white",
        borderRadius: "12px",
        boxShadow: "0 5px 40px rgba(0, 0, 0, 0.16)",
        display: "flex",
        flexDirection: "column",
        zIndex: 999999,
        overflow: "hidden"
      }}
    >
      <div
        style={{
          background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
          color: "white",
          padding: "40px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}
      >
        <div>
          <h3 style={{ margin: "0 0 4px 0", fontSize: "18px", fontWeight: "600" }}>
            AI Chat Support
          </h3>
          <p style={{ margin: 0, fontSize: "12px", opacity: 0.9 }}>
            Always here to help
          </p>
        </div>

        <button
          onClick={onClose}
          style={{
            background: "rgba(255, 255, 255, 0.2)",
            border: "none",
            color: "white",
            fontSize: "20px",
            cursor: "pointer",
            width: "34px",
            height: "34px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}
        >
          ✕
        </button>
      </div>

      <MessageList
        messages={messages}
        loading={loading}
        messagesEndRef={messagesEndRef}
      />

      <ChatInput
        input={input}
        setInput={setInput}
        loading={loading}
        handleSendMessage={handleSendMessage}
        handleOptionSelect={handleOptionSelect}
        currentFollowUpQuestion={currentFollowUpQuestion}
      />
    </div>
  );
};

export default ChatWindow;
