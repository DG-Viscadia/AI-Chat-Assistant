import asyncio
import json
import re
import httpx

from config import OPENROUTER_API_KEY, OPENROUTER_BASE_URL, OPENROUTER_MODEL


QUERY_CYCLE_ALLOWED_OUTPUT_MODES = {
    "row_list",
    "unique_cycle_names",
    "unique_scenario_names",
    "count",
    "single_value"
}

QUERY_MODEL_ALLOWED_OUTPUT_MODES = {
    "row_list",
    "unique_values",
    "count",
    "single_value"
}

QUERY_CYCLE_OUTPUT_MODE_ALIASES = {
    "row_list": "row_list",
    "rowlist": "row_list",
    "rows": "row_list",
    "list": "row_list",
    "unique_cycle_names": "unique_cycle_names",
    "unique_cycle_name": "unique_cycle_names",
    "unique_cycle_names_list": "unique_cycle_names",
    "unique_cycle_names_only": "unique_cycle_names",
    "unique_cycle_names_output": "unique_cycle_names",
    "cycle_names": "unique_cycle_names",
    "cycle_name_list": "unique_cycle_names",
    "unique_scenario_names": "unique_scenario_names",
    "unique_scenario_name": "unique_scenario_names",
    "scenario_names": "unique_scenario_names",
    "scenario_name_list": "unique_scenario_names",
    "count": "count",
    "counts": "count",
    "total": "count",
    "single_value": "single_value",
    "singlevalue": "single_value",
    "single": "single_value",
    "value": "single_value"
}

QUERY_MODEL_OUTPUT_MODE_ALIASES = {
    "row_list": "row_list",
    "rowlist": "row_list",
    "rows": "row_list",
    "list": "row_list",
    "unique_values": "unique_values",
    "unique_value": "unique_values",
    "uniquevalues": "unique_values",
    "unique": "unique_values",
    "values": "unique_values",
    "model_names": "unique_values",
    "model_name_list": "unique_values",
    "count": "count",
    "counts": "count",
    "total": "count",
    "single_value": "single_value",
    "singlevalue": "single_value",
    "single": "single_value",
    "value": "single_value"
}

QUERY_CYCLE_ALLOWED_BARE_CALLS = {
    "safe_lower",
    "contains_text",
    "parse_date",
    "next",
    "sorted",
    "len",
    "list",
    "set",
    "min",
    "max",
    "sum",
    "any",
    "all"
}

QUERY_MODEL_ALLOWED_BARE_CALLS = QUERY_CYCLE_ALLOWED_BARE_CALLS

QUERY_CYCLE_FORBIDDEN_REFERENCES = [
    "fetch_cycles",
    "query_cycles",
    "get_cycles",
    "query_database",
    "execute_sql",
    "cursor.execute",
    "requests.",
    "pandas.",
    "dataframe",
    "session.",
    "engine.",
    "db.",
    "select ",
    " from ",
    " where ",
    "sql"
]

QUERY_MODEL_FORBIDDEN_REFERENCES = QUERY_CYCLE_FORBIDDEN_REFERENCES + [
    "fetch_models",
    "query_models",
    "get_models"
]

QUERY_CYCLE_SCHEMA_FIELDS = {
    "gcm_id",
    "cycle_name",
    "created_by",
    "start_date",
    "due_date",
    "region",
    "asset",
    "sub_indication",
    "model_type",
    "status",
    "scenario_name",
    "forecast_last_updated",
    "forecast_id",
    "saved_by",
    "model_id",
    "asset_id"
}

QUERY_MODEL_SCHEMA_FIELDS = {
    "model_id",
    "model_uuid",
    "model_name",
    "asset",
    "region",
    "indication",
    "sub_indication",
    "model_type",
    "model_phase",
    "upload_date",
    "file_name",
    "is_active",
    "is_mapped",
    "status"
}

QUERY_CYCLE_SUPPORTED_DATE_FIELDS = {
    "start_date",
    "due_date",
    "forecast_last_updated"
}

QUERY_MODEL_SUPPORTED_DATE_FIELDS = {
    "upload_date"
}

QUERY_DATAFRAME_STYLE_PATTERNS = [
    ".shape",
    ".iloc",
    ".loc",
    ".columns",
    ".query(",
    ".apply(",
    ".str.",
    ".isin(",
    ".fillna(",
    ".notna(",
    ".isna(",
    ".sort_values(",
    ".drop_duplicates("
]


def build_llm_tool_view(tools: list[dict]) -> list[dict]:
    return [
        {
            "tool_name": tool.get("tool_name"),
            "description": tool.get("description"),
            "parameters": tool.get("parameters", []),
            "tags": tool.get("tags", [])
        }
        for tool in tools
    ]


def format_tool_instructions(tools: list[dict]) -> str:
    sections = []

    for tool in tools:
        tool_name = tool.get("tool_name", "")
        instructions = tool.get("tool_instructions", []) or []

        if not instructions:
            continue

        instruction_text = "\n".join([f"- {item}" for item in instructions])

        sections.append(
            f"TOOL-SPECIFIC INSTRUCTIONS FOR {tool_name}:\n{instruction_text}"
        )

    return "\n\n".join(sections)


def format_tool_examples(tools: list[dict]) -> str:
    sections = []

    for tool in tools:
        tool_name = tool.get("tool_name", "")
        examples = tool.get("tool_examples", []) or []

        if not examples:
            continue

        example_blocks = []

        for example in examples:
            query = example.get("query", "")
            output = example.get("output", {})

            example_blocks.append(
                f'Query: "{query}"\nOutput:\n{json.dumps(output, indent=2)}'
            )

        sections.append(
            f"TOOL-SPECIFIC EXAMPLES FOR {tool_name}:\n\n" + "\n\n".join(example_blocks)
        )

    return "\n\n".join(sections)


def build_tool_selection_prompt(user_query: str, tools: list[dict]) -> str:
    llm_tool_view = build_llm_tool_view(tools)
    tool_text = json.dumps(llm_tool_view, indent=2)

    tool_instruction_text = format_tool_instructions(tools)
    tool_example_text = format_tool_examples(tools)

    prompt_parts = [
        """
You are an AI assistant that selects the best backend tool for a user query.

You will be given:
1. The user query
2. A shortlist of candidate tools with their parameters
3. Tool-specific instructions and examples only for those shortlisted tools

Your job:
- Choose the single best tool
- Extract any filter values or parameters from the user query
- Check whether that tool has required input parameters
- Determine which parameters are ACTUALLY missing from the user's message
- Generate follow-up questions ONLY for truly missing required parameters

GLOBAL RULES:
- If user says "all users", "user list", "everyone", "all data", or "all records", then they want no filter unless they also explicitly mention a filter.
- If user mentions a specific name such as Rahul or John, extract it as a name when relevant to a user-based tool.
- If a parameter is already clearly present in the query, do not ask for it again.
- Ask follow-up questions only if information is genuinely missing and unclear.
- Pick exactly one tool.
- The selected_tool must exactly match one of the candidate tools provided. Never invent or guess a tool outside the candidate list.
- Return only valid JSON.
""".strip(),
        f"Candidate Tools:\n{tool_text}"
    ]

    if tool_instruction_text.strip():
        prompt_parts.append(tool_instruction_text)

    if tool_example_text.strip():
        prompt_parts.append(tool_example_text)

    prompt_parts.append(
        """
Return ONLY valid JSON in this exact schema:

{
  "selected_tool": "tool_name_here",
  "enough_information": true,
  "missing_parameters": [],
  "follow_up_questions": [],
  "extracted_parameters": {},
  "query_plan": {}
}

If the selected tool is query_cycle_scenarios, then:
- Always set extracted_parameters.user_query equal to the full original user message.
- Never ask follow-up for user_query.
- Also return a query_plan object in this exact format:

{
  "output_mode": "row_list | unique_cycle_names | unique_scenario_names | count | single_value",
  "python_code": "restricted python code here"
}

Rules for python_code:
- It must assign the final output to a variable named result.
- The input dataset variable is named data.
- Allowed helper functions are: safe_lower, contains_text, parse_date.
- Never use DataFrame or pandas-style syntax such as `data['field']`, `.apply(...)`, `.str.contains(...)`, `.isin(...)`, `.shape`, `.iloc`, `.loc`, or `.query(...)` because `data` is a Python `list[dict]`.
- Do not use import, open, eval, exec, file access, network access, class definitions, or function definitions.
- Do not return prose outside JSON.
If the selected tool is query_model_library, then:
- Always set extracted_parameters.user_query equal to the full original user message.
- Never ask follow-up for user_query.
- Also return a query_plan object in this exact format:

{
  "output_mode": "row_list | unique_values | count | single_value",
  "python_code": "restricted python code here"
}

Rules for python_code:
- It must assign the final output to a variable named result.
- The input dataset variable is named data.
- Allowed helper functions are: safe_lower, contains_text, parse_date.
- Never use DataFrame or pandas-style syntax such as `data['field']`, `.apply(...)`, `.str.contains(...)`, `.isin(...)`, `.shape`, `.iloc`, `.loc`, or `.query(...)` because `data` is a Python `list[dict]`.
- Do not use import, open, eval, exec, file access, network access, class definitions, or function definitions.
- Do not return prose outside JSON.
If enough_information is false, follow_up_questions must be objects in this format:
[
  {
    "parameter": "parameter_name",
    "question": "user friendly question"
  }
]
""".strip()
    )

    prompt_parts.append(f"User Query:\n{user_query}")

    return "\n\n".join(prompt_parts)


def _normalize_text(value: str) -> str:
    return " ".join(str(value or "").strip().lower().split())


def _normalize_query_cycle_output_mode(output_mode: str) -> str:
    normalized = _normalize_text(output_mode).replace(" ", "_").replace("-", "_")
    return QUERY_CYCLE_OUTPUT_MODE_ALIASES.get(normalized, normalized)


def _normalize_query_model_output_mode(output_mode: str) -> str:
    normalized = _normalize_text(output_mode).replace(" ", "_").replace("-", "_")
    return QUERY_MODEL_OUTPUT_MODE_ALIASES.get(normalized, normalized)


def _normalize_query_cycle_result(llm_result: dict) -> dict:
    if not isinstance(llm_result, dict):
        return llm_result

    if llm_result.get("selected_tool") != "query_cycle_scenarios":
        return llm_result

    query_plan = llm_result.get("query_plan")
    if isinstance(query_plan, dict):
        output_mode = query_plan.get("output_mode")
        if isinstance(output_mode, str) and output_mode.strip():
            query_plan["output_mode"] = _normalize_query_cycle_output_mode(output_mode)
        llm_result["query_plan"] = query_plan

    return llm_result


def _normalize_query_model_result(llm_result: dict) -> dict:
    if not isinstance(llm_result, dict):
        return llm_result

    if llm_result.get("selected_tool") != "query_model_library":
        return llm_result

    query_plan = llm_result.get("query_plan")
    if isinstance(query_plan, dict):
        output_mode = query_plan.get("output_mode")
        if isinstance(output_mode, str) and output_mode.strip():
            query_plan["output_mode"] = _normalize_query_model_output_mode(output_mode)
        llm_result["query_plan"] = query_plan

    return llm_result


def _extract_bare_function_calls(code: str) -> set[str]:
    return set(re.findall(r"(?<!\.)\b([A-Za-z_][A-Za-z0-9_]*)\s*\(", code or ""))


def _extract_query_cycle_field_references(code: str) -> set[str]:
    references = set()
    references.update(re.findall(r"\.\s*get\(\s*['\"]([^'\"]+)['\"]", code or ""))
    references.update(re.findall(r"\[\s*['\"]([^'\"]+)['\"]\s*\]", code or ""))
    return references


def _extract_query_model_field_references(code: str) -> set[str]:
    return _extract_query_cycle_field_references(code)


def _find_dataframe_style_issue(code: str) -> str | None:
    normalized_code = (code or "").lower()

    if any(pattern in normalized_code for pattern in QUERY_DATAFRAME_STYLE_PATTERNS):
        return "The code uses DataFrame-style syntax, but the runtime data is a Python list of dictionaries."

    if re.search(r"\b(?:data|filtered|rows|matches)\s*\[\s*['\"]", code or ""):
        return "The code indexes a list variable like a DataFrame/Series using a string key, but the runtime data is a Python list of dictionaries."

    return None


def _validate_query_cycle_code_contract(python_code: str, output_mode: str) -> str | None:
    if not python_code.strip():
        return "The query_plan.python_code is missing."

    if "result =" not in python_code:
        return "The python_code does not assign the final answer to result."

    if output_mode and output_mode not in QUERY_CYCLE_ALLOWED_OUTPUT_MODES:
        return "The query_plan.output_mode is invalid."

    normalized_code = python_code.lower()

    forbidden_tokens = [
        "import",
        "__",
        "open(",
        "eval(",
        "exec(",
        "compile(",
        "globals(",
        "locals(",
        "os.",
        "sys.",
        "subprocess",
        "class ",
        "def "
    ]
    for token in forbidden_tokens:
        if token in normalized_code:
            return f"The code uses a forbidden token: {token}"

    if "data" not in python_code:
        return "The code must read from the existing data variable and must not fetch rows again."

    if any(pattern in normalized_code for pattern in QUERY_CYCLE_FORBIDDEN_REFERENCES):
        return "The code uses forbidden helper or SQL-style references. Rewrite it as direct inline Python over the data variable."

    dataframe_issue = _find_dataframe_style_issue(python_code)
    if dataframe_issue:
        return dataframe_issue

    referenced_fields = _extract_query_cycle_field_references(python_code)
    unknown_fields = sorted([
        field for field in referenced_fields
        if field not in QUERY_CYCLE_SCHEMA_FIELDS
    ])
    if unknown_fields:
        return f"The code uses fields that are not present in the cycle/scenario schema: {', '.join(unknown_fields)}."

    bare_calls = _extract_bare_function_calls(python_code)
    unknown_calls = sorted([
        name for name in bare_calls
        if name not in QUERY_CYCLE_ALLOWED_BARE_CALLS
    ])
    if unknown_calls:
        return f"The code calls unsupported helper functions: {', '.join(unknown_calls)}. Use only the allowed runtime helpers and builtins."

    return None


def _validate_query_model_code_contract(python_code: str, output_mode: str) -> str | None:
    if not python_code.strip():
        return "The query_plan.python_code is missing."

    if "result =" not in python_code:
        return "The python_code does not assign the final answer to result."

    if output_mode and output_mode not in QUERY_MODEL_ALLOWED_OUTPUT_MODES:
        return "The query_plan.output_mode is invalid."

    normalized_code = python_code.lower()

    forbidden_tokens = [
        "import",
        "__",
        "open(",
        "eval(",
        "exec(",
        "compile(",
        "globals(",
        "locals(",
        "os.",
        "sys.",
        "subprocess",
        "class ",
        "def "
    ]
    for token in forbidden_tokens:
        if token in normalized_code:
            return f"The code uses a forbidden token: {token}"

    if "data" not in python_code:
        return "The code must read from the existing data variable and must not fetch rows again."

    if any(pattern in normalized_code for pattern in QUERY_MODEL_FORBIDDEN_REFERENCES):
        return "The code uses forbidden helper or SQL-style references. Rewrite it as direct inline Python over the data variable."

    dataframe_issue = _find_dataframe_style_issue(python_code)
    if dataframe_issue:
        return dataframe_issue

    referenced_fields = _extract_query_model_field_references(python_code)
    unknown_fields = sorted([
        field for field in referenced_fields
        if field not in QUERY_MODEL_SCHEMA_FIELDS
    ])
    if unknown_fields:
        return f"The code uses fields that are not present in the model library schema: {', '.join(unknown_fields)}."

    bare_calls = _extract_bare_function_calls(python_code)
    unknown_calls = sorted([
        name for name in bare_calls
        if name not in QUERY_MODEL_ALLOWED_BARE_CALLS
    ])
    if unknown_calls:
        return f"The code calls unsupported helper functions: {', '.join(unknown_calls)}. Use only the allowed runtime helpers and builtins."

    return None


def _build_query_cycle_plan_error_result(user_query: str, reason: str) -> dict:
    return {
        "selected_tool": "query_cycle_scenarios",
        "enough_information": False,
        "missing_parameters": ["error"],
        "follow_up_questions": [
            {
                "parameter": "error",
                "question": f"I could not prepare a safe cycle/scenario query plan. {reason}"
            }
        ],
        "extracted_parameters": {
            "user_query": user_query
        },
        "query_plan": {}
    }


def _build_query_model_plan_error_result(user_query: str, reason: str) -> dict:
    return {
        "selected_tool": "query_model_library",
        "enough_information": False,
        "missing_parameters": ["error"],
        "follow_up_questions": [
            {
                "parameter": "error",
                "question": f"I could not prepare a safe model library query plan. {reason}"
            }
        ],
        "extracted_parameters": {
            "user_query": user_query
        },
        "query_plan": {}
    }


def _log_query_cycle_debug(label: str, payload):
    try:
        printable = json.dumps(payload, indent=2, ensure_ascii=False)
    except Exception:
        printable = str(payload)
    print(f"QUERY_CYCLE_DEBUG [{label}]: {printable}")


def _log_query_model_debug(label: str, payload):
    try:
        printable = json.dumps(payload, indent=2, ensure_ascii=False)
    except Exception:
        printable = str(payload)
    print(f"QUERY_MODEL_DEBUG [{label}]: {printable}")


def _query_cycle_plan_needs_repair(user_query: str, llm_result: dict) -> tuple[bool, str | None]:
    if llm_result.get("selected_tool") != "query_cycle_scenarios":
        return False, None

    query_plan = llm_result.get("query_plan") or {}
    python_code = str(query_plan.get("python_code") or "")
    output_mode = str(query_plan.get("output_mode") or "")
    normalized_query = _normalize_text(user_query)
    normalized_code = python_code.lower()

    contract_error = _validate_query_cycle_code_contract(python_code, output_mode)
    if contract_error:
        return True, contract_error

    asks_for_generic_date_filter = (
        any(phrase in normalized_query for phrase in [" after ", " before ", " since ", " between ", " on "])
        and not any(phrase in normalized_query for phrase in ["due date", "start date", "forecast last updated", "last updated"])
    )
    if asks_for_generic_date_filter:
        referenced_fields = _extract_query_cycle_field_references(python_code)
        if not referenced_fields.intersection(QUERY_CYCLE_SUPPORTED_DATE_FIELDS):
            return True, "The user asked for a generic date filter. Use the supported cycle date field start_date unless the query explicitly asks for due_date or forecast_last_updated."

    if any(phrase in normalized_query for phrase in ["how many", "count", "total number", "number of"]):
        if "len(" not in normalized_code and output_mode != "count":
            return True, "The user asked for a count, but the code does not return a count result."
        if ".shape" in normalized_code:
            return True, "The user asked for a count, but the code uses DataFrame-style .shape. Use len(data) or len(filtered) because the runtime data is a Python list."

    if any(phrase in normalized_query for phrase in ["scenario names", "name of scenarios", "what are the scenario names"]):
        if "scenario_name" not in normalized_code:
            return True, "The user asked for scenario names, but the code does not extract scenario_name."

    if any(phrase in normalized_query for phrase in ["cycle names", "name of cycles", "what are the cycle names"]):
        if "cycle_name" not in normalized_code:
            return True, "The user asked for cycle names, but the code does not extract cycle_name."

    if any(phrase in normalized_query for phrase in ["made by", "created by", "who created", "created the cycle", "made whom", "made by whom"]):
        if "created_by" not in normalized_code:
            return True, "The user asked for the creator, but the code does not extract created_by."

    if any(phrase in normalized_query for phrase in ["saved by", "who saved", "saved the scenarios", "saved the cycle", "who updated", "updated by"]):
        if "saved_by" not in normalized_code:
            return True, "The user asked for the saver or updater, but the code does not extract saved_by."

    if any(phrase in normalized_query for phrase in ["status of", "what status", "show status", "current status"]):
        if "status" not in normalized_code:
            return True, "The user asked for status, but the code does not extract status."

    if any(phrase in normalized_query for phrase in ["due date", "when is it due", "due on"]):
        if "due_date" not in normalized_code:
            return True, "The user asked for due date, but the code does not extract due_date."

    if any(phrase in normalized_query for phrase in ["start date", "when does it start", "starts on", "started after", "started before", "starting after", "starting before"]):
        if "start_date" not in normalized_code:
            return True, "The user asked for start date, but the code does not extract start_date."

    if "result = [item for item in data" in normalized_code:
        asks_for_rows = any(phrase in normalized_query for phrase in ["show", "list", "display", "records", "rows", "scenarios", "cycles"])
        asks_for_field = any(
            phrase in normalized_query
            for phrase in ["who", "whom", "made by", "created by", "saved by", "scenario names", "cycle names", "how many", "status", "due date", "start date"]
        )
        if asks_for_field and not asks_for_rows:
            return True, "The code only returns filtered rows, but the user asked for a specific answer field or aggregate."

    return False, None


def _query_model_plan_needs_repair(user_query: str, llm_result: dict) -> tuple[bool, str | None]:
    if llm_result.get("selected_tool") != "query_model_library":
        return False, None

    query_plan = llm_result.get("query_plan") or {}
    python_code = str(query_plan.get("python_code") or "")
    output_mode = str(query_plan.get("output_mode") or "")
    normalized_query = _normalize_text(user_query)
    normalized_code = python_code.lower()

    contract_error = _validate_query_model_code_contract(python_code, output_mode)
    if contract_error:
        return True, contract_error

    asks_for_generic_date_filter = (
        any(phrase in normalized_query for phrase in [" after ", " before ", " since ", " between ", " uploaded "])
        and "upload date" not in normalized_query
    )
    if asks_for_generic_date_filter:
        referenced_fields = _extract_query_model_field_references(python_code)
        if not referenced_fields.intersection(QUERY_MODEL_SUPPORTED_DATE_FIELDS):
            return True, "The user asked for a model-library date filter. Use the supported date field upload_date."

    if any(phrase in normalized_query for phrase in ["how many", "count", "total number", "number of"]):
        if "len(" not in normalized_code and output_mode != "count":
            return True, "The user asked for a count, but the code does not return a count result."

    if any(phrase in normalized_query for phrase in ["model names", "name of models", "what are the model names"]):
        if "model_name" not in normalized_code:
            return True, "The user asked for model names, but the code does not extract model_name."

    if any(phrase in normalized_query for phrase in ["active models", "active model"]):
        if "is_active" not in normalized_code:
            return True, "The user asked about active models, but the code does not use is_active."

    if any(phrase in normalized_query for phrase in ["mapped models", "mapped model", "unmapped models", "unmapped model"]):
        if "is_mapped" not in normalized_code:
            return True, "The user asked about mapped or unmapped models, but the code does not use is_mapped."

    if "result = [item for item in data" in normalized_code:
        asks_for_rows = any(phrase in normalized_query for phrase in ["show", "list", "display", "records", "rows", "models"])
        asks_for_field = any(
            phrase in normalized_query
            for phrase in ["how many", "count", "model names", "asset names", "regions", "which asset", "which region"]
        )
        if asks_for_field and not asks_for_rows:
            return True, "The code only returns filtered rows, but the user asked for a specific answer field or aggregate."

    return False, None


async def _repair_query_cycle_plan(user_query: str, llm_result: dict, tools: list[dict], repair_reason: str) -> dict:
    tool_instruction_text = format_tool_instructions(tools)
    tool_example_text = format_tool_examples(tools)
    repair_prompt = "\n\n".join([
        "You are repairing only the query_cycle_scenarios output of a backend tool-selection response.",
        "Keep selected_tool as query_cycle_scenarios.",
        "Keep extracted_parameters.user_query equal to the full original user message.",
        "Return only valid JSON using the same schema as before.",
        "Focus only on fixing query_plan.output_mode and query_plan.python_code so the code returns the final requested answer, not just filtered rows.",
        "The runtime contract is strict: data is already a fully loaded list of dictionaries. Never fetch data again.",
        "The query_plan.output_mode must be exactly one of: row_list, unique_cycle_names, unique_scenario_names, count, single_value.",
        "The only bare function calls allowed in python_code are: safe_lower, contains_text, parse_date, next, sorted, len, list, set, min, max, sum, any, all.",
        "Use only exact schema field names from the cycle/scenario data: gcm_id, cycle_name, created_by, start_date, due_date, region, asset, sub_indication, model_type, status, scenario_name, forecast_last_updated, forecast_id, saved_by, model_id, asset_id.",
        "Never invent aliases such as creator, creation_date, name, updated_at, or cycle_id if they are not in the schema.",
        "For generic cycle date filters like after/before a date, use start_date unless the user explicitly asks for due_date or forecast_last_updated.",
        "Do not define functions. Do not invent helpers such as fetch_cycles, query_cycles, get_cycles, or query_database.",
        "Never use DataFrame-style syntax such as data['field'], filtered['field'], .apply(...), .str.contains(...), .isin(...), .shape, .iloc, .loc, or .query(...). The runtime data is a Python list of dictionaries.",
        "Generate only self-sufficient inline Python statements such as filtered = [...] followed by result = ....",
        f"Repair reason: {repair_reason}",
        f"User Query:\n{user_query}",
        "Previous JSON output:",
        json.dumps(llm_result, indent=2),
        tool_instruction_text,
        tool_example_text
    ])

    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=30.0)) as client:
        response = await client.post(
            f"{OPENROUTER_BASE_URL}/chat/completions",
            headers={
                "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "model": OPENROUTER_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": "You are a precise backend tool-selection assistant. Return only JSON."
                    },
                    {
                        "role": "user",
                        "content": repair_prompt
                    }
                ],
                "temperature": 0.1
            }
        )

        response.raise_for_status()
        data = response.json()
        content = data["choices"][0]["message"]["content"].strip()
        return json.loads(content)


async def _repair_query_model_plan(user_query: str, llm_result: dict, tools: list[dict], repair_reason: str) -> dict:
    tool_instruction_text = format_tool_instructions(tools)
    tool_example_text = format_tool_examples(tools)
    repair_prompt = "\n\n".join([
        "You are repairing only the query_model_library output of a backend tool-selection response.",
        "Keep selected_tool as query_model_library.",
        "Keep extracted_parameters.user_query equal to the full original user message.",
        "Return only valid JSON using the same schema as before.",
        "Focus only on fixing query_plan.output_mode and query_plan.python_code so the code returns the final requested answer, not just filtered rows.",
        "The runtime contract is strict: data is already a fully loaded list of dictionaries. Never fetch data again.",
        "The runtime data is plain Python list[dict], not a pandas DataFrame.",
        "The query_plan.output_mode must be exactly one of: row_list, unique_values, count, single_value.",
        "The only bare function calls allowed in python_code are: safe_lower, contains_text, parse_date, next, sorted, len, list, set, min, max, sum, any, all.",
        "Use only exact schema field names from the model library data: model_id, model_uuid, model_name, asset, region, indication, sub_indication, model_type, model_phase, upload_date, file_name, is_active, is_mapped, status.",
        "Never invent aliases such as creator, created_at, name, updated_at, asset_name, or phase if they are not in the schema.",
        "For generic model-library date filters like after/before a date, use upload_date.",
        "Do not define functions. Do not invent helpers such as fetch_models, query_models, get_models, or query_database.",
        "Never use DataFrame-style syntax such as data['field'], filtered['field'], .apply(...), .str.contains(...), .isin(...), .shape, .iloc, .loc, .columns, or .query(...). The runtime data is a Python list of dictionaries.",
        "For count queries, use len(data) or len(filtered).",
        "Generate only self-sufficient inline Python statements such as filtered = [...] followed by result = ....",
        f"Repair reason: {repair_reason}",
        f"User Query:\n{user_query}",
        "Previous JSON output:",
        json.dumps(llm_result, indent=2),
        tool_instruction_text,
        tool_example_text
    ])

    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=30.0)) as client:
        response = await client.post(
            f"{OPENROUTER_BASE_URL}/chat/completions",
            headers={
                "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "model": OPENROUTER_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": "You are a precise backend tool-selection assistant. Return only JSON."
                    },
                    {
                        "role": "user",
                        "content": repair_prompt
                    }
                ],
                "temperature": 0.1
            }
        )

        response.raise_for_status()
        data = response.json()
        content = data["choices"][0]["message"]["content"].strip()
        return json.loads(content)


async def choose_tool_and_questions(user_query: str, tools: list[dict]) -> dict:
    if not OPENROUTER_API_KEY:
        raise ValueError("OPENROUTER_API_KEY is not set.")

    prompt = build_tool_selection_prompt(user_query, tools)

    max_retries = 3
    base_delay = 1.0

    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=30.0)) as client:
        for attempt in range(max_retries):
            try:
                response = await client.post(
                    f"{OPENROUTER_BASE_URL}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": OPENROUTER_MODEL,
                        "messages": [
                            {
                                "role": "system",
                                "content": "You are a precise backend tool-selection assistant. Return only JSON."
                            },
                            {
                                "role": "user",
                                "content": prompt
                            }
                        ],
                        "temperature": 0.2
                    }
                )

                response.raise_for_status()
                data = response.json()
                content = data["choices"][0]["message"]["content"].strip()

                try:
                    parsed = _normalize_query_model_result(_normalize_query_cycle_result(json.loads(content)))
                    if parsed.get("selected_tool") == "query_cycle_scenarios":
                        _log_query_cycle_debug("initial_parsed_result", parsed)
                    if parsed.get("selected_tool") == "query_model_library":
                        _log_query_model_debug("initial_parsed_result", parsed)

                    needs_repair, repair_reason = _query_cycle_plan_needs_repair(user_query, parsed)
                    if needs_repair:
                        _log_query_cycle_debug("initial_validation_failure", {
                            "user_query": user_query,
                            "reason": repair_reason
                        })
                        try:
                            repaired = _normalize_query_cycle_result(
                                await _repair_query_cycle_plan(user_query, parsed, tools, repair_reason or "The query_plan needs repair.")
                            )
                            _log_query_cycle_debug("repaired_result", repaired)
                            repaired_needs_repair, repaired_reason = _query_cycle_plan_needs_repair(user_query, repaired)
                            if repaired_needs_repair:
                                _log_query_cycle_debug("repaired_validation_failure", {
                                    "user_query": user_query,
                                    "reason": repaired_reason
                                })
                                return _build_query_cycle_plan_error_result(user_query, repaired_reason or "The repaired query plan is still unsafe.")
                            return repaired
                        except Exception as repair_exc:
                            _log_query_cycle_debug("repair_exception", {
                                "user_query": user_query,
                                "reason": repair_reason,
                                "exception": str(repair_exc)
                            })
                            return _build_query_cycle_plan_error_result(user_query, repair_reason or "The query plan could not be repaired.")

                    needs_model_repair, model_repair_reason = _query_model_plan_needs_repair(user_query, parsed)
                    if needs_model_repair:
                        _log_query_model_debug("initial_validation_failure", {
                            "user_query": user_query,
                            "reason": model_repair_reason
                        })
                        try:
                            repaired = _normalize_query_model_result(
                                await _repair_query_model_plan(user_query, parsed, tools, model_repair_reason or "The query_plan needs repair.")
                            )
                            _log_query_model_debug("repaired_result", repaired)
                            repaired_needs_repair, repaired_reason = _query_model_plan_needs_repair(user_query, repaired)
                            if repaired_needs_repair:
                                _log_query_model_debug("repaired_validation_failure", {
                                    "user_query": user_query,
                                    "reason": repaired_reason
                                })
                                return _build_query_model_plan_error_result(user_query, repaired_reason or "The repaired query plan is still unsafe.")
                            return repaired
                        except Exception as repair_exc:
                            _log_query_model_debug("repair_exception", {
                                "user_query": user_query,
                                "reason": model_repair_reason,
                                "exception": str(repair_exc)
                            })
                            return _build_query_model_plan_error_result(user_query, model_repair_reason or "The query plan could not be repaired.")

                    return parsed
                except json.JSONDecodeError:
                    return {
                        "selected_tool": None,
                        "enough_information": False,
                        "missing_parameters": [],
                        "follow_up_questions": [
                            {
                                "parameter": "error",
                                "question": "I could not confidently parse the tool-selection response."
                            }
                        ],
                        "raw_response": content
                    }

            except httpx.HTTPStatusError as exc:
                status = exc.response.status_code if exc.response is not None else None
                if status in (429, 500, 502, 503, 504):
                    if attempt < max_retries - 1:
                        delay = base_delay * (2 ** attempt)
                        await asyncio.sleep(delay)
                        continue
                    return {
                        "selected_tool": None,
                        "enough_information": False,
                        "missing_parameters": [],
                        "follow_up_questions": [
                            {
                                "parameter": "error",
                                "question": "OpenRouter rate limit or server error. Please retry in a moment."
                            }
                        ]
                    }
                return {
                    "selected_tool": None,
                    "enough_information": False,
                    "missing_parameters": [],
                    "follow_up_questions": [
                        {
                            "parameter": "error",
                            "question": f"OpenRouter API returned HTTP {status}: {str(exc)}"
                        }
                    ]
                }

            except (httpx.ReadTimeout, httpx.ConnectTimeout, httpx.RequestError) as exc:
                if attempt < max_retries - 1:
                    delay = base_delay * (2 ** attempt)
                    await asyncio.sleep(delay)
                    continue
                return {
                    "selected_tool": None,
                    "enough_information": False,
                    "missing_parameters": [],
                    "follow_up_questions": [
                        {
                            "parameter": "error",
                            "question": f"Network timeout calling OpenRouter API: {str(exc)}"
                        }
                    ]
                }

    return {
        "selected_tool": None,
        "enough_information": False,
        "missing_parameters": [],
        "follow_up_questions": [
            {
                "parameter": "error",
                "question": "OpenRouter API call failed after retries."
            }
        ]
    }
