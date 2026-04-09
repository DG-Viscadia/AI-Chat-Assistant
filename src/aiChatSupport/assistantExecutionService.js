import { sendAssistantQuery, submitToolExecution } from "../api/apiService";
import { getAssistantAuthContext } from "./assistantContextService";

export async function queryAssistant(message, sessionId) {
  const { accessToken, userEmail } = await getAssistantAuthContext();

  return await sendAssistantQuery(message, sessionId, accessToken, userEmail);
}

export async function executeAssistantTool({
  sessionId,
  selectedTool,
  collectedParameters = {}
}) {
  const { accessToken, userEmail } = await getAssistantAuthContext();

  const executionPayload = {
    session_id: sessionId,
    selected_tool: selectedTool,
    collected_parameters: collectedParameters,
    access_token: accessToken,
    user_email: userEmail
  };

  console.log("Execution payload:", executionPayload);

  return await submitToolExecution(executionPayload);
}
