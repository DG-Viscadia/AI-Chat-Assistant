import { useEffect, useRef, useState } from "react";
import { downloadPresignedFile } from "../api/apiService";
import {
  executeAssistantTool,
  queryAssistant
} from "./assistantExecutionService";
import {
  formatExecutionResponse,
  formatRecentActivityChunk
} from "./assistantResponseFormatter";

export default function useAssistantChat() {
  const [pendingQuestionFlow, setPendingQuestionFlow] = useState(null);
  const [localCollectedAnswers, setLocalCollectedAnswers] = useState({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  const [pendingAccessLevelFollowUp, setPendingAccessLevelFollowUp] = useState(null);

  const [recentActivityState, setRecentActivityState] = useState({
    items: [],
    currentIndex: 0,
    pageSize: 5,
    active: false
  });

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
  const [sessionId] = useState(() => {
  if (window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `session_${Date.now()}_${Math.random().toString(36).slice(2)}`;
});
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const resetRecentActivityState = () => {
    setRecentActivityState({
      items: [],
      currentIndex: 0,
      pageSize: 5,
      active: false
    });
  };

  const updateRecentActivityStateFromResponse = (executionResponse) => {
    if (
      executionResponse.display_type === "recent_activity_list" &&
      Array.isArray(executionResponse.data)
    ) {
      setRecentActivityState({
        items: executionResponse.data,
        currentIndex: 5,
        pageSize: 5,
        active: executionResponse.data.length > 5
      });
    } else {
      resetRecentActivityState();
    }
  };

  const appendAssistantMessage = (text, idOffset = 1) => {
    const assistantMessage = {
      id: Date.now() + idOffset,
      text,
      sender: "assistant",
      timestamp: new Date()
    };

    setMessages((prev) => [...prev, assistantMessage]);
  };

  const triggerAssistantModelDownload = async (executionResponse) => {
    if (
      executionResponse.display_type !== "model_download_ready" ||
      !executionResponse?.data?.download_url
    ) {
      return executionResponse;
    }

    try {
      const blob = await downloadPresignedFile(executionResponse.data.download_url);
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = executionResponse.data.download_filename || "model.xlsx";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);

      executionResponse.reply =
        executionResponse.reply ||
        `I found ${executionResponse?.data?.model_name || "the requested model"}. Starting the download now.`;
    } catch (err) {
      console.error("Assistant model download failed:", err);
      executionResponse.reply =
        `I found ${executionResponse?.data?.model_name || "the requested model"}, ` +
        `but the download failed: ${err?.message || "Unknown error"}`;
    }

    return executionResponse;
  };

  const runToolExecution = async (selectedTool, collectedParameters = {}) => {
    let executionResponse = await executeAssistantTool({
      sessionId,
      selectedTool,
      collectedParameters
    });

    console.log("Execution response:", executionResponse);

    if (executionResponse?.type === "follow_up_bundle") {
      const questions = executionResponse?.metadata?.follow_up_questions || [];
      const followUpSelectedTool =
        executionResponse?.metadata?.selected_tool || selectedTool;

      if (questions.length > 0) {
        setPendingQuestionFlow({
          selectedTool: followUpSelectedTool,
          questions
        });
        setLocalCollectedAnswers({});
        setCurrentQuestionIndex(0);

        const introMessage = {
          id: Date.now() + 1,
          text: executionResponse.reply || "I need some details.",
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
        return { awaitingMoreDetails: true };
      }
    }

    executionResponse = await triggerAssistantModelDownload(executionResponse);

    updateRecentActivityStateFromResponse(executionResponse);

    const finalText = formatExecutionResponse(executionResponse);

    const finalResponseMessage = {
      id: Date.now() + 2,
      text: finalText,
      sender: "assistant",
      timestamp: new Date()
    };

    setMessages((prev) => [...prev, finalResponseMessage]);

    // Check if this is a user access response with a follow-up question
    if (selectedTool === "get_user_access" ) {
      const responseText = finalText.toLowerCase();
      const hasFollowUp = responseText.includes("see") && responseText.includes("access?");

      if (hasFollowUp && executionResponse.data && executionResponse.data.length > 0) {
        const userData = executionResponse.data[0];
        const accessLevel = userData.access_level || "both";

        if (accessLevel === "asset" || accessLevel === "feature") {
          setPendingAccessLevelFollowUp({
            selectedTool,
            targetUser: userData.name || collectedParameters.name,
            currentAccessLevel: accessLevel
          });
        }
      }
    }

    return {
      awaitingMoreDetails: false,
      executionResponse
    };
  };

  const processSubmittedInput = async (currentInput) => {
    if (!currentInput || !currentInput.trim()) return;

    const userMessage = {
      id: Date.now(),
      text: currentInput,
      sender: "user",
      timestamp: new Date()
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    if (recentActivityState.active && currentInput.toLowerCase() === "more") {
      const nextText = formatRecentActivityChunk(
        recentActivityState.items,
        recentActivityState.currentIndex,
        recentActivityState.pageSize
      );

      appendAssistantMessage(nextText, 1);

      const nextIndex =
        recentActivityState.currentIndex + recentActivityState.pageSize;

      const hasMore = nextIndex < recentActivityState.items.length;

      setRecentActivityState((prev) => ({
        ...prev,
        currentIndex: nextIndex,
        active: hasMore
      }));

      setLoading(false);
      return;
    }

    // Handle access level follow-up (yes/no for asset/feature access)
    if (pendingAccessLevelFollowUp) {
      const userResponse = currentInput.toLowerCase();
      
      if (userResponse === "yes") {
        const { selectedTool, targetUser, currentAccessLevel } = pendingAccessLevelFollowUp;
        
        // Determine which level to fetch (only the other one, not both)
        const alternateAccessLevel = currentAccessLevel === "asset" ? "feature" : "asset";
        
        appendAssistantMessage(
          `Fetching ${alternateAccessLevel}-level access for ${targetUser}...`,
          1
        );

        try {
          const executionResponse = await executeAssistantTool({
            sessionId,
            selectedTool,
            collectedParameters: { 
              name: targetUser, 
              access_level: alternateAccessLevel  // Request ONLY the alternate level
            }
          });

          console.log("Follow-up execution response:", executionResponse);

          // Pass isFollowUp=true so formatter doesn't ask follow-up questions
          const finalText = formatExecutionResponse(executionResponse, true);
          appendAssistantMessage(finalText, 2);
        } catch (err) {
          console.error("Follow-up execution error:", err);
          appendAssistantMessage(
            `❌ Error fetching ${alternateAccessLevel}-level access: ${err.message || "Unknown error"}`,
            2
          );
        }

        setPendingAccessLevelFollowUp(null);
        setLoading(false);
        return;
      } else if (userResponse === "no") {
        appendAssistantMessage("No problem! Is there anything else I can help you with?", 1);
        setPendingAccessLevelFollowUp(null);
        setLoading(false);
        return;
      } else if (userResponse.includes("feature") || userResponse.includes("asset")) {
        // User typed "feature" or "asset" - they're trying to answer but in wrong format
        appendAssistantMessage(
          "Please reply with 'yes' if you want to see the other access level, or 'no' if not.",
          1
        );
        setLoading(false);
        return;
      }
      // Otherwise, treat it as a new query - fall through to process normally
      setPendingAccessLevelFollowUp(null);
    }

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
        appendAssistantMessage(nextQuestion.question, 1);
      } else {
        appendAssistantMessage(
          "Let me check those details...\n\n" +
            Object.entries(updatedAnswers)
              .map(([key, value]) => `${key}: ${value}`)
              .join("\n"),
          1
        );

        console.log("Final collected answers:", updatedAnswers);

        let executionState = null;

        try {
          executionState = await runToolExecution(
            pendingQuestionFlow.selectedTool,
            updatedAnswers
          );
        } catch (err) {
          console.error("Execution error:", err);
          appendAssistantMessage(
            `❌ Error executing tool: ${err.message || "Unknown error"}`,
            2
          );
        }

        if (!executionState?.awaitingMoreDetails) {
          setPendingQuestionFlow(null);
          setLocalCollectedAnswers({});
          setCurrentQuestionIndex(0);
        }
      }

      setLoading(false);
      return;
    }

    try {
      const data = await queryAssistant(currentInput, sessionId);
      console.log("Assistant API response:", data);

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

      if (data.type === "tool_ready") {
        appendAssistantMessage(data.reply || "Tool is ready to execute.", 1);

        try {
          await runToolExecution(data?.metadata?.selected_tool, {});
        } catch (err) {
          console.error("Execution error:", err);
          appendAssistantMessage(
            `❌ Error executing tool: ${err.message || "Unknown error"}`,
            2
          );
        }

        setLoading(false);
        return;
      }

      resetRecentActivityState();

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

      appendAssistantMessage(assistantText, 1);
    } catch (error) {
      console.error("Error calling backend API:", error);
      appendAssistantMessage("❌ Failed to connect to backend.", 1);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    await processSubmittedInput(input.trim());
  };

  const handleOptionSelect = async (optionValue) => {
    if (loading) return;
    await processSubmittedInput(String(optionValue || "").trim());
  };

  return {
    messages,
    input,
    setInput,
    loading,
    messagesEndRef,
    handleSendMessage,
    handleOptionSelect,
    currentFollowUpQuestion: pendingQuestionFlow?.questions?.[currentQuestionIndex] || null
  };
}
