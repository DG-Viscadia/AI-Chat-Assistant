import React, { useState, useRef, useEffect } from "react";
import ReactDOM from "react-dom";
import { sendAssistantQuery, submitToolExecution } from "../api/apiService";
import { getAccessToken } from "../api/auth";

const ChatSupportButton = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingQuestionFlow, setPendingQuestionFlow] = useState(null);
  const [localCollectedAnswers, setLocalCollectedAnswers] = useState({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [messages, setMessages] = useState([
    {
      id: 1,
      text: "Hello! How can I help you today?",
      sender: "assistant",
      timestamp: new Date()
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionId] = useState(() => crypto.randomUUID());
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    const currentInput = input.trim();

    const userMessage = {
      id: Date.now(),
      text: currentInput,
      sender: "user",
      timestamp: new Date()
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    // ==============================
    // 🔴 STEP 1: LOCAL QUESTION FLOW
    // ==============================
    if (pendingQuestionFlow) {
      const currentQuestion = pendingQuestionFlow.questions[currentQuestionIndex];

      const updatedAnswers = {
        ...localCollectedAnswers,
        [currentQuestion.parameter]: currentInput
      };

      setLocalCollectedAnswers(updatedAnswers);

      const nextIndex = currentQuestionIndex + 1;

      if (nextIndex < pendingQuestionFlow.questions.length) {
        setCurrentQuestionIndex(nextIndex);

        const nextQuestion = pendingQuestionFlow.questions[nextIndex];

        const assistantMessage = {
          id: Date.now() + 1,
          text: nextQuestion.question,
          sender: "assistant",
          timestamp: new Date()
        };

        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        const assistantMessage = {
          id: Date.now() + 1,
          text:
            "✅ All details collected!\n\n" +
            Object.entries(updatedAnswers)
              .map(([key, value]) => `${key}: ${value}`)
              .join("\n"),
          sender: "assistant",
          timestamp: new Date()
        };

        setMessages((prev) => [...prev, assistantMessage]);

        console.log("Final collected answers:", updatedAnswers);

        try {
          const accessToken = await getAccessToken();

          const executionPayload = {
            session_id: sessionId,
            selected_tool: pendingQuestionFlow.selectedTool,
            collected_parameters: updatedAnswers,
            access_token: accessToken
          };

          console.log("Execution payload:", executionPayload);

          const executionResponse = await submitToolExecution(executionPayload);
          console.log("Execution response:", executionResponse);

          let finalText = executionResponse.reply || "Tool executed successfully.";

          // 🟢 SINGLE USER VIEW
          if (executionResponse.display_type === "user_detail" && executionResponse.data) {
            const user = executionResponse.data;

            finalText +=
              `\n\nName: ${user.name || "-"}\n` +
              `Email: ${user.email || "-"}\n` +
              `Organization: ${user.organization || "-"}\n` +
              `Title: ${user.title || "-"}\n` +
              `Status: ${user.status || "-"}`;
          }

          // 🟢 MULTIPLE USERS VIEW
          if (
            executionResponse.display_type === "user_table" &&
            Array.isArray(executionResponse.data)
          ) {
            finalText +=
              "\n\n" +
              executionResponse.data
                .map(
                  (user, index) =>
                    `${index + 1}. ${user.name || "-"} | ${user.email || "-"} | ${user.organization || "-"}`
                )
                .join("\n");
          }

          const finalResponseMessage = {
            id: Date.now() + 2,
            text: finalText,
            sender: "assistant",
            timestamp: new Date()
          };

          setMessages((prev) => [...prev, finalResponseMessage]);
        } catch (err) {
          console.error("Execution error:", err);

          const errorMessage = {
            id: Date.now() + 2,
            text: `❌ Error executing tool: ${err.message || "Unknown error"}`,
            sender: "assistant",
            timestamp: new Date()
          };

          setMessages((prev) => [...prev, errorMessage]);
        }

        setPendingQuestionFlow(null);
        setLocalCollectedAnswers({});
        setCurrentQuestionIndex(0);
      }

      setLoading(false);
      return;
    }

    // ==============================
    // 🟢 STEP 2: BACKEND CALL
    // ==============================
    try {
      const data = await sendAssistantQuery(currentInput, sessionId);
      console.log("Assistant API response:", data);

      // ==============================
      // 🟡 STEP 5: HANDLE QUESTION BUNDLE
      // ==============================
            if (data.type === "follow_up_bundle") {
        const questions = data?.metadata?.follow_up_questions || [];
        const selectedTool = data?.metadata?.selected_tool || null;

        if (questions.length > 0) {
          setPendingQuestionFlow({
            selectedTool,
            questions
          });

          setLocalCollectedAnswers({});
          setCurrentQuestionIndex(0);

          const introMessage = {
            id: Date.now() + 1,
            text: data.reply || "I need some details.",
            sender: "assistant",
            timestamp: new Date()
          };

          const firstQuestionMessage = {
            id: Date.now() + 2,
            text: questions[0].question,
            sender: "assistant",
            timestamp: new Date()
          };

          setMessages((prev) => [...prev, introMessage, firstQuestionMessage]);

          setLoading(false);
          return;
        }
      }

      // ✅ ADD STEP 8 HERE
      if (data.type === "tool_ready") {
        const assistantMessage = {
          id: Date.now() + 1,
          text: data.reply || "Tool is ready to execute.",
          sender: "assistant",
          timestamp: new Date()
        };

        setMessages((prev) => [...prev, assistantMessage]);

        try {
          const accessToken = await getAccessToken();

          const executionPayload = {
            session_id: sessionId,
            selected_tool: data?.metadata?.selected_tool,
            collected_parameters: {},
            access_token: accessToken
          };

          console.log("Execution payload:", executionPayload);

          const executionResponse = await submitToolExecution(executionPayload);

          let finalText = executionResponse.reply || "Tool executed successfully.";
          console.log("Execution response:", executionResponse);

        // 🟢 SINGLE USER VIEW
        if (executionResponse.display_type === "user_detail" && executionResponse.data) {
          const user = executionResponse.data;

          finalText +=
            `\n\nName: ${user.name || "-"}\n` +
            `Email: ${user.email || "-"}\n` +
            `Organization: ${user.organization || "-"}\n` +
            `Title: ${user.title || "-"}\n` +
            `Status: ${user.status || "-"}`;
        }

// 🟢 MULTIPLE USERS VIEW
if (
  executionResponse.display_type === "user_table" &&
  Array.isArray(executionResponse.data)
) {
  finalText +=
    "\n\n" +
    executionResponse.data
      .map(
        (user, index) =>
          `${index + 1}. ${user.name || "-"} | ${user.email || "-"} | ${user.organization || "-"}`
      )
      .join("\n");
}

// ✅ FINAL MESSAGE
const finalResponseMessage = {
  id: Date.now() + 2,
  text: finalText,
  sender: "assistant",
  timestamp: new Date()
};
          setMessages((prev) => [...prev, finalResponseMessage]);
        } catch (err) {
          console.error("Execution error:", err);

          const errorMessage = {
            id: Date.now() + 2,
            text: `❌ Error executing tool: ${err.message || "Unknown error"}`,
            sender: "assistant",
            timestamp: new Date()
          };

          setMessages((prev) => [...prev, errorMessage]);
        }

        setLoading(false);
        return;
      }

      // ==============================
      // 🟢 STEP 6: NORMAL RESPONSE
      // ==============================
      let assistantText = data.reply || "No reply received.";

      if (
        data.metadata?.shortlisted_tools &&
        Array.isArray(data.metadata.shortlisted_tools) &&
        data.metadata.shortlisted_tools.length > 0
      ) {
        assistantText +=
          "\n\nTop matched tools:\n" +
          data.metadata.shortlisted_tools
            .map((tool, index) => `${index + 1}. ${tool.tool_name}`)
            .join("\n");
      }

      const assistantMessage = {
        id: Date.now() + 1,
        text: assistantText,
        sender: "assistant",
        timestamp: new Date()
      };

      setMessages((prev) => [...prev, assistantMessage]);

    } catch (error) {
      console.error("Error calling backend API:", error);

      const errorMessage = {
        id: Date.now() + 1,
        text: "❌ Failed to connect to backend.",
        sender: "assistant",
        timestamp: new Date()
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  // ==============================
// UI PART
// ==============================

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
    {/* Header */}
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
        onClick={() => setIsOpen(false)}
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

    {/* Messages */}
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

    {/* Input */}
    <form
      onSubmit={handleSendMessage}
      style={{
        display: "flex",
        gap: "8px",
        padding: "16px",
        background: "white",
        borderTop: "1px solid #e0e0e0"
      }}
    >
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Type your message..."
        disabled={loading}
        style={{
          flex: 1,
          padding: "12px 16px",
          border: "1px solid #ddd",
          borderRadius: "24px",
          fontSize: "14px",
          outline: "none",
          transition: "border-color 0.2s",
          cursor: loading ? "not-allowed" : "text",
          opacity: loading ? 0.7 : 1
        }}
        onFocus={(e) => (e.target.style.borderColor = "#667eea")}
        onBlur={(e) => (e.target.style.borderColor = "#ddd")}
      />
      <button
        type="submit"
        disabled={loading || !input.trim()}
        style={{
          padding: "12px 20px",
          background: input.trim() && !loading ? "#667eea" : "#ccc",
          color: "white",
          border: "none",
          borderRadius: "24px",
          cursor: input.trim() && !loading ? "pointer" : "not-allowed",
          fontSize: "14px",
          fontWeight: "600",
          transition: "background 0.2s"
        }}
      >
        Send
      </button>
    </form>
  </div>,
  document.body
)};

export default ChatSupportButton;