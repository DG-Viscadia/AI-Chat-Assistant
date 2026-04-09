import React, { useState } from "react";
import ReactDOM from "react-dom";
import ChatWindow from "./ChatWindow";
import useAssistantChat from "./useAssistantChat";

const TestAssistant = () => {
  const [isOpen, setIsOpen] = useState(false);

  const {
    messages,
    input,
    setInput,
    loading,
    messagesEndRef,
    handleSendMessage,
    handleOptionSelect,
    currentFollowUpQuestion
  } = useAssistantChat();

  if (!isOpen) {
    return ReactDOM.createPortal(
      <button
        onClick={() => setIsOpen(true)}
        style={{
          position: "fixed",
          bottom: "30px",
          right: "30px",
          width: "60px",
          height: "60px",
          borderRadius: "50%",
          border: "none",
          background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
          color: "white",
          fontSize: "24px",
          cursor: "pointer",
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "all 0.3s ease",
          zIndex: 999999
        }}
        title="Open Chat Support"
      >
        💬
      </button>,
      document.body
    );
  }

  return ReactDOM.createPortal(
    <ChatWindow
      messages={messages}
      loading={loading}
      messagesEndRef={messagesEndRef}
      input={input}
      setInput={setInput}
      handleSendMessage={handleSendMessage}
      handleOptionSelect={handleOptionSelect}
      currentFollowUpQuestion={currentFollowUpQuestion}
      onClose={() => setIsOpen(false)}
    />,
    document.body
  );
};

export default TestAssistant;
