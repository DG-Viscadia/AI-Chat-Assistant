from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from httpcore import request
from pydantic import BaseModel

from retrieval_service import retrieve_top_k_tools
from llm_service import choose_tool_and_questions
from tool_executor import execute_tool
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

session_store = {}


class QueryRequest(BaseModel):
    message: str
    session_id: str


@app.post("/assistant/query")
async def assistant_query(request: QueryRequest):
    print("Message received from frontend:", request.message)
    print("Session ID:", request.session_id)

    if request.session_id not in session_store:
        session_store[request.session_id] = {
            "messages": [],
            "shortlisted_tools": [],
            "selected_tool": None,
            "missing_parameters": [],
            "extracted_parameters": {},
            "collected_parameters": {}
        }

    session_store[request.session_id]["messages"].append({
        "role": "user",
        "content": request.message
    })

    shortlisted_tools = retrieve_top_k_tools(request.message, top_k=3)
    session_store[request.session_id]["shortlisted_tools"] = shortlisted_tools

    try:
        llm_result = await choose_tool_and_questions(request.message, shortlisted_tools)
    except Exception as exc:
        llm_result = {
            "selected_tool": None,
            "enough_information": False,
            "missing_parameters": [],
            "follow_up_questions": [
                f"Internal error while contacting LLM tool selector: {str(exc)}"
            ]
        }

    selected_tool = llm_result.get("selected_tool")
    enough_information = llm_result.get("enough_information", False)
    missing_parameters = llm_result.get("missing_parameters", [])
    follow_up_questions = llm_result.get("follow_up_questions", [])
    extracted_parameters = llm_result.get("extracted_parameters", {})

    session_store[request.session_id]["selected_tool"] = selected_tool
    session_store[request.session_id]["missing_parameters"] = missing_parameters
    session_store[request.session_id]["extracted_parameters"] = extracted_parameters

    if enough_information:
        return {
            "type": "tool_ready",
            "reply": f"I'll fetch that information for you.",
            "metadata": {
                "stage": "tool_selected",
                "session_id": request.session_id,
                "selected_tool": selected_tool,
                "extracted_parameters": extracted_parameters,
                "shortlisted_tools": shortlisted_tools,
                "missing_parameters": missing_parameters,
                "follow_up_questions": follow_up_questions
            }
        }

    return {
        "type": "follow_up_bundle",
        # "reply": f"I selected {selected_tool} and need a few details.",
        "reply": f" I need a few more details to answer your question.",
        "metadata": {
            "stage": "awaiting_frontend_question_flow",
            "session_id": request.session_id,
            "selected_tool": selected_tool,
            "shortlisted_tools": shortlisted_tools,
            "missing_parameters": missing_parameters,
            "follow_up_questions": follow_up_questions
        }
    }


class ExecuteToolRequest(BaseModel):
    session_id: str
    selected_tool: str
    collected_parameters: dict = {}
    access_token: str


@app.post("/assistant/execute")
async def execute_tool_endpoint(request: ExecuteToolRequest):
    # Merge frontend-collected parameters with LLM-extracted parameters from session
    session_data = session_store.get(request.session_id, {})
    extracted_params = session_data.get("extracted_parameters", {})
    
    # Frontend parameters take precedence over extracted ones
    final_parameters = {**extracted_params, **request.collected_parameters}
    
    print(f"Executing tool: {request.selected_tool}")
    print(f"Extracted parameters from session: {extracted_params}")
    print(f"Frontend collected parameters: {request.collected_parameters}")
    print(f"Final merged parameters: {final_parameters}")
    
    result = execute_tool(
        request.selected_tool,
        final_parameters,
        request.access_token
    )

    if not result["success"]:
        return {
            "reply": f"❌ Error: {result['error']}"
        }

    data = result["data"]
    display_type = result.get("display_type", "user_table")

    if request.selected_tool == "get_users":
        if not data:
            return {
                "reply": "No matching users found."
            }

        if display_type == "user_detail" and len(data) == 1:
            user = data[0]
            return {
                "reply": "I found one matching user.",
                "display_type": "user_detail",
                "data": user
            }

        return {
            "reply": f"I found {len(data)} matching users.",
            "display_type": "user_table",
            "data": data[:10]
        }

    return {
        "reply": "Tool executed successfully.",
        "data": data
    }