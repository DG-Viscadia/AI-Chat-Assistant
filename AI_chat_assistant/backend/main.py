import time
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from retrieval_service import retrieve_top_k_tools
from llm_service import choose_tool_and_questions
from tool_executor import execute_tool
from user_tools import (
    get_users_tool,
    fetch_model_library_models,
    get_model_download_option_values
)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

session_store = {}

USER_CACHE = {
    "data": [],
    "fetched_at": 0
}

USER_CACHE_TTL_SECONDS = 300

QUERY_PLAN_OUTPUT_MODES = {
    "query_cycle_scenarios": {"row_list", "unique_cycle_names", "unique_scenario_names", "count", "single_value"},
    "query_model_library": {"row_list", "unique_values", "count", "single_value"}
}


class QueryRequest(BaseModel):
    message: str
    session_id: str
    access_token: str | None = None
    user_email: str | None = None


def resolve_access_entity_from_query(user_query: str):
    query = (user_query or "").strip().lower()

    assets = ["datroway", "enhertu", "i-dxd"]
    features = [
        "forecast library",
        "locked dashboards",
        "interim dashboards",
        "what-if analysis",
        "platform governance",
        "model builder",
        "knowledge hub",
        "powerpoint storyboards"
    ]

    for asset in assets:
        if asset in query:
            return "asset", asset

    for feature in features:
        if feature in query:
            return "feature", feature

    return None, None


def query_looks_like_access_request(user_query: str):
    query = f" {(user_query or '').strip().lower()} "

    access_keywords = [
        " access ",
        " permission ",
        " permissions ",
        " allowed ",
        " entitlement ",
        " entitlements ",
        " can use ",
        " can access ",
        " has access ",
        " have access "
    ]

    return any(keyword in query for keyword in access_keywords)


def query_looks_like_user_lookup(user_query: str):
    query = " ".join(str(user_query or "").strip().lower().split())

    if query_looks_like_access_request(user_query):
        return False

    strong_phrases = [
        "user info",
        "user information",
        "user details",
        "user detail",
        "get user",
        "get users",
        "show user",
        "show users",
        "list users",
        "user list",
        "all users"
    ]

    if any(phrase in query for phrase in strong_phrases):
        return True

    return "user" in query and any(
        keyword in query
        for keyword in ["info", "information", "detail", "details"]
    )


def query_clearly_requests_user_list(user_query: str):
    query = " ".join(str(user_query or "").strip().lower().split())

    list_phrases = [
        "all users",
        "show users",
        "show all users",
        "list users",
        "user list",
        "view users",
        "everyone"
    ]

    return any(phrase in query for phrase in list_phrases)


def get_all_users_for_name_detection(access_token: str):
    if not access_token:
        return []

    now = time.time()

    if (
        USER_CACHE["data"]
        and now - USER_CACHE["fetched_at"] < USER_CACHE_TTL_SECONDS
    ):
        return USER_CACHE["data"]

    result = get_users_tool(access_token)

    if not result.get("success"):
        return []

    users = result.get("data", [])

    USER_CACHE["data"] = users
    USER_CACHE["fetched_at"] = now

    return users


def normalize_name_text(value: str):
    return " ".join(str(value or "").strip().lower().split())


def normalize_confirmation_text(value: str):
    return " ".join(str(value or "").strip().lower().split())


def query_looks_like_model_download_request(user_query: str):
    query = normalize_name_text(user_query)

    if "download" not in query:
        return False

    if any(
        phrase in query
        for phrase in [
            "download model",
            "download the model",
            "download this model",
            "download that model",
            "download file",
            "download the file"
        ]
    ):
        return True

    return any(
        keyword in query
        for keyword in [
            "forecast",
            "forecast library",
            "xlsx",
            "file",
            "datroway",
            "enhertu",
            "i-dxd"
        ]
    )


def extract_download_asset_from_query(query: str):
    query_normalized = normalize_name_text(query)
    asset_mapping = {
        "datroway": "Datroway",
        "enhertu": "Enhertu",
        "i-dxd": "I-DXd"
    }

    for token, label in asset_mapping.items():
        if token in query_normalized:
            return label

    return None


def normalize_download_model_type(value: str):
    normalized = normalize_name_text(str(value or "").replace("_", " "))

    if not normalized:
        return None

    if normalized in ["forecast library", "forecastlibrary"]:
        return "FORECAST_LIBRARY"

    if normalized == "forecast":
        return "FORECAST"

    return str(value or "").strip().upper()


def extract_download_model_type_from_query(query: str):
    query_normalized = normalize_name_text(str(query or "").replace("_", " "))

    if "forecast library" in query_normalized:
        return "FORECAST_LIBRARY"

    if "forecast" in query_normalized:
        return "FORECAST"

    return None


def build_download_confirmation_question(asset: str, sub_indication: str, model_type: str):
    return (
        f"Do you want to download the model with Asset '{asset}', "
        f"Sub-indication '{sub_indication}', and Type '{model_type}'? "
        "Reply yes to confirm or no to cancel."
    )


def build_download_filter_summary(parameters: dict):
    asset = parameters.get("asset") or "-"
    sub_indication = parameters.get("sub_indication") or "-"
    model_type = parameters.get("model_type") or "-"
    return f"Asset '{asset}', Sub-indication '{sub_indication}', Type '{model_type}'"


def ensure_download_model_catalog(session_id: str, access_token: str, user_email: str | None):
    session_data = session_store.setdefault(session_id, {})
    cached_models = session_data.get("download_model_catalog")
    cached_user_email = session_data.get("download_model_catalog_user_email")
    normalized_user_email = str(user_email or "").strip().lower()

    if isinstance(cached_models, list) and cached_user_email == normalized_user_email:
        return cached_models

    if not access_token or not normalized_user_email:
        return []

    catalog_result = fetch_model_library_models(access_token, normalized_user_email)

    if not catalog_result.get("success"):
        print("DOWNLOAD OPTION CATALOG ERROR:", catalog_result.get("error"))
        return []

    models = catalog_result.get("data", [])
    session_data["download_model_catalog"] = models
    session_data["download_model_catalog_user_email"] = normalized_user_email
    return models


def enrich_download_follow_up_questions(
    session_id: str,
    questions: list[dict],
    extracted_parameters: dict,
    access_token: str,
    user_email: str | None
):
    if not questions:
        return questions

    enriched_questions = []
    models = None

    for question in questions:
        enriched_question = dict(question)
        parameter = enriched_question.get("parameter")

        if parameter in ["asset", "sub_indication", "model_type"]:
            if models is None:
                models = ensure_download_model_catalog(session_id, access_token, user_email)

            options = get_model_download_option_values(models, parameter, extracted_parameters)
            if options:
                enriched_question["options"] = options

        elif parameter == "confirm_download":
            enriched_question["options"] = ["yes", "no"]

        enriched_questions.append(enriched_question)

    return enriched_questions


def extract_user_name_from_query(query: str, users: list[dict]):
    query_normalized = normalize_name_text(query)

    if not query_normalized or not users:
        return None

    # First try exact full-name match inside query
    for user in users:
        user_name = user.get("name", "")
        user_name_normalized = normalize_name_text(user_name)

        if user_name_normalized and user_name_normalized in query_normalized:
            return user_name

    # Then try token overlap match for partial references like "Harshit"
    query_tokens = set(query_normalized.split())

    best_match = None
    best_score = 0

    for user in users:
        user_name = user.get("name", "")
        user_name_normalized = normalize_name_text(user_name)

        if not user_name_normalized:
            continue

        user_tokens = set(user_name_normalized.split())
        overlap = len(query_tokens.intersection(user_tokens))

        if overlap > best_score:
            best_score = overlap
            best_match = user_name

    return best_match if best_score > 0 else None

def validate_required_parameters(selected_tool: str, extracted_parameters: dict, user_query: str = ""):
    if selected_tool == "get_users":
        if not extracted_parameters.get("name") and not query_clearly_requests_user_list(user_query):
            return False, [
                {
                    "parameter": "name",
                    "question": "Which user's info do you want to see?"
                }
            ]

    if selected_tool == "download_model_library_model":
        asset = extracted_parameters.get("asset")
        sub_indication = extracted_parameters.get("sub_indication")
        model_type = normalize_download_model_type(extracted_parameters.get("model_type"))
        confirm_download = normalize_confirmation_text(extracted_parameters.get("confirm_download"))

        if model_type:
            extracted_parameters["model_type"] = model_type

        if not asset:
            return False, [
                {
                    "parameter": "asset",
                    "question": "Which asset do you want to download the model from?"
                }
            ]

        if not sub_indication:
            return False, [
                {
                    "parameter": "sub_indication",
                    "question": "Which sub-indication do you want to download?"
                }
            ]

        if not model_type:
            return False, [
                {
                    "parameter": "model_type",
                    "question": "Which model type do you want to download?"
                }
            ]

        if confirm_download not in ["yes", "y", "confirm", "no", "n", "cancel"]:
            return False, [
                {
                    "parameter": "confirm_download",
                    "question": build_download_confirmation_question(asset, sub_indication, model_type)
                }
            ]

    if selected_tool == "get_user_access":
        if not extracted_parameters.get("name"):
            return False, [
                {
                    "parameter": "name",
                    "question": "Which user do you want to check access for?"
                }
            ]

        if not extracted_parameters.get("access_level"):
            return False, [
                {
                    "parameter": "access_level",
                    "question": "Do you want asset-level access, feature-level access, or both?"
                }
            ]

    if selected_tool == "get_users_by_asset_access":
        if not extracted_parameters.get("asset_name"):
            return False, [
                {
                    "parameter": "asset_name",
                    "question": "Which asset do you want to check access for?"
                }
            ]

    if selected_tool == "get_users_by_feature_access":
        if not extracted_parameters.get("feature_name"):
            return False, [
                {
                    "parameter": "feature_name",
                    "question": "Which feature do you want to check access for?"
                }
            ]

    if selected_tool == "check_user_specific_access":
        missing = []

        if not extracted_parameters.get("name"):
            missing.append({
                "parameter": "name",
                "question": "Which user do you want to check?"
            })

        if not extracted_parameters.get("access_type"):
            missing.append({
                "parameter": "access_type",
                "question": "Is this an asset or a feature?"
            })

        if not extracted_parameters.get("access_name"):
            missing.append({
                "parameter": "access_name",
                "question": "Which asset or feature do you want to check?"
            })

        if missing:
            return False, missing

    return True, []


def is_query_plan_ready(selected_tool: str, query_plan: dict):
    if not isinstance(query_plan, dict):
        return False

    allowed_output_modes = QUERY_PLAN_OUTPUT_MODES.get(selected_tool)
    if not allowed_output_modes:
        return False

    python_code = query_plan.get("python_code")
    output_mode = query_plan.get("output_mode")

    if not isinstance(python_code, str) or not python_code.strip():
        return False

    if output_mode not in allowed_output_modes:
        return False

    return True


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

    shortlisted_tools = retrieve_top_k_tools(request.message)
    session_store[request.session_id]["shortlisted_tools"] = shortlisted_tools

    try:
        llm_result = await choose_tool_and_questions(request.message, shortlisted_tools)
    except Exception as exc:
        llm_result = {
            "selected_tool": None,
            "enough_information": False,
            "missing_parameters": [],
            "follow_up_questions": [
                {
                    "parameter": "error",
                    "question": f"Internal error while contacting LLM tool selector: {str(exc)}"
                }
            ],
            "extracted_parameters": {}
        }

    selected_tool = llm_result.get("selected_tool")
    enough_information = llm_result.get("enough_information", False)
    missing_parameters = llm_result.get("missing_parameters", [])
    follow_up_questions = llm_result.get("follow_up_questions", [])
    extracted_parameters = llm_result.get("extracted_parameters", {})
    query_plan = llm_result.get("query_plan", {})

    if selected_tool in QUERY_PLAN_OUTPUT_MODES:
        extracted_parameters = {
            "user_query": request.message
        }
        if is_query_plan_ready(selected_tool, query_plan):
            enough_information = True
            missing_parameters = []
            follow_up_questions = []
        else:
            enough_information = False
            if not follow_up_questions:
                tool_label = "cycle/scenario" if selected_tool == "query_cycle_scenarios" else "model library"
                follow_up_questions = [
                    {
                        "parameter": "error",
                        "question": f"I could not prepare a safe {tool_label} query. Please retry."
                    }
                ]
            missing_parameters = [q["parameter"] for q in follow_up_questions]
    # POST-LLM CORRECTION LAYER
    entity_type, resolved_entity = resolve_access_entity_from_query(request.message)
    looks_like_access_request = query_looks_like_access_request(request.message)
    looks_like_user_lookup = query_looks_like_user_lookup(request.message)
    looks_like_model_download = query_looks_like_model_download_request(request.message)
    extracted_model_download_asset = extract_download_asset_from_query(request.message)
    extracted_model_download_type = (
        normalize_download_model_type(extracted_parameters.get("model_type"))
        or extract_download_model_type_from_query(request.message)
    )
    
    # Fetch all users for dynamic name matching
    all_users = get_all_users_for_name_detection(request.access_token or "")
    user_name = extract_user_name_from_query(request.message, all_users)

    print("LLM RAW RESULT:", llm_result)
    print("FINAL TOOL BEFORE OVERRIDE:", selected_tool)
    print("ACCESS INTENT:", looks_like_access_request)
    print("USER LOOKUP INTENT:", looks_like_user_lookup)
    print("MODEL DOWNLOAD INTENT:", looks_like_model_download)
    print("ENTITY:", entity_type, resolved_entity)
    print("USER:", user_name)

    # CASE 1: USER + ENTITY -> SPECIFIC ACCESS CHECK
    if looks_like_access_request and user_name and entity_type:
        selected_tool = "check_user_specific_access"

        if entity_type == "asset":
            access_type = "asset"
            access_name = resolved_entity.title() if resolved_entity != "i-dxd" else "I-DXd"
        else:
            access_type = "feature"
            feature_mapping = {
                "powerpoint storyboards": "PowerPoint Storyboards",
                "knowledge hub": "Knowledge Hub",
                "model builder": "Model Builder",
                "forecast library": "Forecast Library",
                "locked dashboards": "Locked Dashboards",
                "interim dashboards": "Interim Dashboards",
                "what-if analysis": "What-if Analysis",
                "platform governance": "Platform Governance"
            }
            access_name = feature_mapping.get(resolved_entity, resolved_entity.title())

        extracted_parameters = {
            "name": user_name,
            "access_type": access_type,
            "access_name": access_name
        }
        enough_information = True
        missing_parameters = []
        follow_up_questions = []

    # CASE 2: USER ONLY -> FORWARD ACCESS LOOKUP
    elif looks_like_access_request and user_name:
        selected_tool = "get_user_access"
        extracted_parameters = {
            "name": user_name,
            "access_level": extracted_parameters.get("access_level")
        }

        if extracted_parameters.get("access_level") in ["asset", "feature", "both"]:
            enough_information = True
            missing_parameters = []
            follow_up_questions = []
        else:
            enough_information = False
            missing_parameters = ["access_level"]
            follow_up_questions = [
                {
                    "parameter": "access_level",
                    "question": "Do you want asset-level access, feature-level access, or both?"
                }
            ]

    # CASE 3: ONLY ASSET -> REVERSE LOOKUP
    elif looks_like_access_request and entity_type == "asset":
        selected_tool = "get_users_by_asset_access"
        extracted_parameters = {
            "asset_name": resolved_entity.title() if resolved_entity != "i-dxd" else "I-DXd"
        }
        enough_information = True
        missing_parameters = []
        follow_up_questions = []

    # CASE 4: ONLY FEATURE -> REVERSE LOOKUP
    elif looks_like_access_request and entity_type == "feature":
        selected_tool = "get_users_by_feature_access"

        feature_mapping = {
            "powerpoint storyboards": "PowerPoint Storyboards",
            "knowledge hub": "Knowledge Hub",
            "model builder": "Model Builder",
            "forecast library": "Forecast Library",
            "locked dashboards": "Locked Dashboards",
            "interim dashboards": "Interim Dashboards",
            "what-if analysis": "What-if Analysis",
            "platform governance": "Platform Governance"
        }

        extracted_parameters = {
            "feature_name": feature_mapping.get(resolved_entity, resolved_entity.title())
        }
        enough_information = True
        missing_parameters = []
        follow_up_questions = []

    # CASE 5: USER LOOKUP / USER INFO
    elif looks_like_user_lookup:
        selected_tool = "get_users"
        extracted_parameters = {
            "name": user_name
        } if user_name else {}
        enough_information = True
        missing_parameters = []
        follow_up_questions = []

    # CASE 6: MODEL DOWNLOAD
    elif looks_like_model_download:
        selected_tool = "download_model_library_model"
        extracted_parameters = {
            **({
                "asset": extracted_model_download_asset
            } if extracted_model_download_asset else {}),
            **({
                "sub_indication": extracted_parameters.get("sub_indication")
            } if extracted_parameters.get("sub_indication") else {}),
            **({
                "model_type": extracted_model_download_type
            } if extracted_model_download_type else {}),
            **({
                "confirm_download": normalize_confirmation_text(extracted_parameters.get("confirm_download"))
            } if extracted_parameters.get("confirm_download") else {})
        }
        enough_information = True
        missing_parameters = []
        follow_up_questions = []

    print("FINAL TOOL AFTER OVERRIDE:", selected_tool)
    print("FINAL PARAMS AFTER OVERRIDE:", extracted_parameters)
    is_valid, validation_questions = validate_required_parameters(
        selected_tool,
        extracted_parameters,
        request.message
    )

    if not is_valid:
        if selected_tool == "download_model_library_model":
            validation_questions = enrich_download_follow_up_questions(
                request.session_id,
                validation_questions,
                extracted_parameters,
                request.access_token or "",
                request.user_email
            )
        enough_information = False
        missing_parameters = [q["parameter"] for q in validation_questions]
        follow_up_questions = validation_questions
    print("FINAL TOOL AFTER OVERRIDE:", selected_tool)
    print("FINAL PARAMS AFTER OVERRIDE:", extracted_parameters)
    session_store[request.session_id]["selected_tool"] = selected_tool
    session_store[request.session_id]["missing_parameters"] = missing_parameters
    session_store[request.session_id]["extracted_parameters"] = extracted_parameters
    session_store[request.session_id]["query_plan"] = query_plan

    if enough_information:
        return {
            "type": "tool_ready",
            "reply": "I'll fetch that information for you.",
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
        "reply": "I need a few more details to answer your question.",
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
    user_email: str | None = None


@app.post("/assistant/execute")
async def execute_tool_endpoint(request: ExecuteToolRequest):
    session_data = session_store.get(request.session_id, {})
    extracted_params = session_data.get("extracted_parameters", {})
    query_plan = session_data.get("query_plan", {})
    session_messages = session_data.get("messages", [])
    original_user_query = session_messages[-1].get("content", "") if session_messages else ""
    final_parameters = {**extracted_params, **request.collected_parameters}
    if request.selected_tool in QUERY_PLAN_OUTPUT_MODES:
        if not is_query_plan_ready(request.selected_tool, query_plan):
            tool_label = "cycle/scenario" if request.selected_tool == "query_cycle_scenarios" else "model library"
            display_type = "cycle_query_result" if request.selected_tool == "query_cycle_scenarios" else "model_query_result"
            return {
                "reply": f"I could not prepare a safe {tool_label} query to execute. Please retry.",
                "display_type": display_type,
                "data": []
            }
        final_parameters["python_code"] = query_plan.get("python_code")
        final_parameters["output_mode"] = query_plan.get("output_mode")
    if request.selected_tool in ["get_recent_activity", "get_favourites", "query_cycle_scenarios", "query_model_library"]:
        if request.user_email:
            final_parameters["email"] = request.user_email
    if request.selected_tool in ["query_model_library", "download_model_library_model"]:
        if request.user_email:
            final_parameters["user_id"] = request.user_email

    is_valid, validation_questions = validate_required_parameters(
        request.selected_tool,
        final_parameters,
        original_user_query
    )

    if not is_valid:
        if request.selected_tool == "download_model_library_model":
            validation_questions = enrich_download_follow_up_questions(
                request.session_id,
                validation_questions,
                final_parameters,
                request.access_token,
                request.user_email
            )
        session_store.setdefault(request.session_id, {})
        session_store[request.session_id]["selected_tool"] = request.selected_tool
        session_store[request.session_id]["missing_parameters"] = [q["parameter"] for q in validation_questions]
        session_store[request.session_id]["extracted_parameters"] = final_parameters
        session_store[request.session_id]["query_plan"] = query_plan

        print(f"Execution deferred for more parameters: {request.selected_tool}")
        print(f"Validation follow-up questions: {validation_questions}")
        print(f"Deferred merged parameters: {final_parameters}")

        return {
            "type": "follow_up_bundle",
            "reply": "I need a few more details to answer your question.",
            "metadata": {
                "stage": "awaiting_frontend_question_flow",
                "session_id": request.session_id,
                "selected_tool": request.selected_tool,
                "shortlisted_tools": session_data.get("shortlisted_tools", []),
                "missing_parameters": [q["parameter"] for q in validation_questions],
                "follow_up_questions": validation_questions
            }
        }

    print(f"Executing tool: {request.selected_tool}")
    print(f"Extracted parameters from session: {extracted_params}")
    print(f"Frontend collected parameters: {request.collected_parameters}")
    print(f"Final merged parameters: {final_parameters}")

    result = execute_tool(
        request.selected_tool,
        final_parameters,
        request.access_token
    )

    print("Tool execution result:", result)

    if not result["success"]:
        return {
            "reply": f"❌ Error: {result['error']}"
        }

    data = result.get("data", [])
    display_type = result.get("display_type", "generic_list")

    if request.selected_tool == "get_users":
        if not data:
            return {
                "reply": "No matching users found.",
                "display_type": display_type,
                "data": []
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

    if request.selected_tool == "get_favourites":
        if not data:
            return {
                "reply": "No favourites found.",
                "display_type": "favourites_list",
                "data": []
            }

        return {
            "reply": "Here are your favourite items.",
            "display_type": "favourites_list",
            "data": data
        }

    if request.selected_tool == "get_recent_activity":
        if not data:
            return {
                "reply": "No recent activity found.",
                "display_type": "recent_activity_list",
                "data": []
            }

        return {
            "reply": "Here is your recent activity.",
            "display_type": "recent_activity_list",
            "data": data
        }

    if request.selected_tool == "get_user_access":
        if not data:
            return {
                "reply": "No matching user access information found.",
                "display_type": "user_access_assets",
                "data": []
            }

        return {
            "reply": "I found the access details for the requested user.",
            "display_type": "user_access_assets",
            "data": data
        }

    if request.selected_tool == "check_user_specific_access":
        if not data:
            return {
                "reply": "No matching user or access information was found.",
                "display_type": "specific_access_check",
                "data": []
            }

        return {
            "reply": "I checked the requested access.",
            "display_type": "specific_access_check",
            "data": data
        }

    if request.selected_tool == "get_users_by_asset_access":
        if not data:
            return {
                "reply": "No users were found with access to the requested asset.",
                "display_type": "users_by_asset_access",
                "data": []
            }

        return {
            "reply": "I found the users who have access to the requested asset.",
            "display_type": "users_by_asset_access",
            "data": data
        }

    if request.selected_tool == "get_users_by_feature_access":
        if not data:
            return {
                "reply": "No users were found with access to the requested feature.",
                "display_type": "users_by_feature_access",
                "data": []
            }

        return {
            "reply": "I found the users who have access to the requested feature.",
            "display_type": "users_by_feature_access",
            "data": data
        }

    if request.selected_tool == "get_known_access_catalog":
        return {
            "reply": "I found the known access catalog.",
            "display_type": "access_catalog",
            "data": data
        }

    if request.selected_tool == "query_cycle_scenarios":
        if data is None or (isinstance(data, list) and len(data) == 0):
            return {
                "reply": "No matching cycle or scenario result was found.",
                "display_type": "cycle_query_result",
                "data": []
            }

        return {
            "reply": "I found the requested cycle/scenario information.",
            "display_type": "cycle_query_result",
            "data": data
        }

    if request.selected_tool == "query_model_library":
        if data is None or (isinstance(data, list) and len(data) == 0):
            return {
                "reply": "No matching model library result was found.",
                "display_type": "model_query_result",
                "data": []
            }

        return {
            "reply": "I found the requested model library information.",
            "display_type": "model_query_result",
            "data": data
        }

    if request.selected_tool == "download_model_library_model":
        if display_type == "model_download_cancelled":
            return {
                "reply": "Okay, I won't download that model.",
                "display_type": "model_download_cancelled",
                "data": data
            }

        if display_type == "model_download_candidates":
            return {
                "reply": f"I found multiple matching models for {build_download_filter_summary(final_parameters)}. Please refine the request.",
                "display_type": "model_download_candidates",
                "data": data
            }

        if not data or not isinstance(data, dict) or not data.get("download_url"):
            return {
                "reply": f"No matching model was found for {build_download_filter_summary(final_parameters)}.",
                "display_type": "model_download_ready",
                "data": []
            }

        return {
            "reply": f"I found {data.get('model_name') or 'the requested model'}. Starting the download now.",
            "display_type": "model_download_ready",
            "data": data
        }
    return {
        "reply": "Tool executed successfully.",
        "display_type": display_type,
        "data": data
    }
