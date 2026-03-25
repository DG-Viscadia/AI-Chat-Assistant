import asyncio
import json
import httpx

from config import OPENROUTER_API_KEY, OPENROUTER_BASE_URL, OPENROUTER_MODEL


def build_tool_selection_prompt(user_query: str, tools: list[dict]) -> str:
    tool_text = json.dumps(tools, indent=2)

    return f"""
You are an AI assistant that selects the best backend tool for a user query.

You will be given:
1. The user query
2. A shortlist of candidate tools with their parameters

Your job:
- Choose the single best tool
- Extract any filter values or parameters from the user query
- Check whether that tool has required input parameters
- Determine which parameters are ACTUALLY missing from the user's message
- Generate follow-up questions ONLY for truly missing required parameters

CRITICAL INTENT DETECTION RULES:
- If user says "all users", "user list", "everyone", "all data", "all records" → they want NO FILTER
  → Set extracted_parameters: {{}}, enough_information: true
- If user mentions a SPECIFIC name (e.g., "Rahul", "John") → extract that name as filter
  → Set extracted_parameters: {{"name": "Rahul"}}, enough_information: true
- If user query is completely VAGUE (e.g., "get me a user" with no context) → ask for name
  → Set missing_parameters: ["name"], enough_information: false, follow_up_questions: [...]

IMPORTANT RULES:
- DO NOT ask for parameters when user explicitly says "all" or "list"
- If a parameter is mentioned (by name OR by context), extract it
- Only ask follow-up questions if information is genuinely missing AND unclear
- If user says "everyone", "all", "every", "list" → no follow-up needed

Return ONLY valid JSON in this exact schema:

{{
  "selected_tool": "tool_name_here",
  "enough_information": true,
  "missing_parameters": [],
  "follow_up_questions": [],
  "extracted_parameters": {{"parameter_name": "value"}}
}}

EXTRACTION EXAMPLES:
- Query: "get all users" → extracted_parameters: {{}}, enough_information: true
- Query: "show me the user list" → extracted_parameters: {{}}, enough_information: true
- Query: "get Rahul Mittal's info" → extracted_parameters: {{"name": "Rahul Mittal"}}, enough_information: true
- Query: "get a user" → missing_parameters: ["name"], enough_information: false

If enough_information is false, follow_up_questions must be:
[
  {{
    "parameter": "parameter_name",
    "question": "user friendly question"
  }}
]

Important:
- Pick exactly one tool
- Extract ALL values from the user query that match tool parameters
- If extracted parameters satisfy the tool OR user explicitly wants all data, set enough_information to true
- If required parameters are still missing AND unclear, set enough_information to false

User Query:
{user_query}

Candidate Tools:
{tool_text}
""".strip()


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
                    return json.loads(content)
                except json.JSONDecodeError:
                    return {
                        "selected_tool": None,
                        "enough_information": False,
                        "missing_parameters": [],
                        "follow_up_questions": [
                            "I could not confidently parse the tool-selection response."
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
                            "OpenRouter rate limit or server error. Please retry in a moment."
                        ]
                    }
                return {
                    "selected_tool": None,
                    "enough_information": False,
                    "missing_parameters": [],
                    "follow_up_questions": [
                        f"OpenRouter API returned HTTP {status}: {str(exc)}"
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
                        f"Network timeout calling OpenRouter API: {str(exc)}"
                    ]
                }

    return {
        "selected_tool": None,
        "enough_information": False,
        "missing_parameters": [],
        "follow_up_questions": [
            "OpenRouter API call failed after retries."
        ]
    }