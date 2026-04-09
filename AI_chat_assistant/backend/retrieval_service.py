import json
import re
import sqlite3

import numpy as np
import sqlite_vec

from config import DB_PATH, TOP_K_TOOLS
from embedding_services import create_embedding
from tools_registry import TOOLS


TOOLS_BY_NAME = {
    tool["tool_name"]: tool
    for tool in TOOLS
}


def _normalize_text(value: str) -> str:
    return " ".join(str(value or "").strip().lower().split())


def _tool_result_from_registry(tool_name: str):
    tool = TOOLS_BY_NAME.get(tool_name)
    if not tool:
        return None

    return {
        "id": None,
        "tool_name": tool.get("tool_name"),
        "description": tool.get("description"),
        "parameters": tool.get("parameters", []),
        "tags": tool.get("tags", []),
        "embedding_text": None,
        "distance": None,
        "tool_instructions": tool.get("tool_instructions", []),
        "tool_examples": tool.get("tool_examples", [])
    }


def _tokenize_text(value: str) -> list[str]:
    stopwords = {
        "a", "an", "and", "are", "can", "could", "do", "for", "get", "give",
        "i", "in", "info", "information", "is", "list", "me", "my", "of",
        "please", "show", "the", "to", "want", "with"
    }
    tokens = re.findall(r"[a-z0-9]+", _normalize_text(value))
    return [token for token in tokens if token not in stopwords]


def _tool_search_text(tool: dict) -> str:
    example_queries = " ".join(
        example.get("query", "")
        for example in tool.get("tool_examples", [])[:5]
        if example.get("query")
    )
    instructions = " ".join(tool.get("tool_instructions", [])[:8])
    tags = " ".join(tool.get("tags", []))

    return _normalize_text(" ".join([
        str(tool.get("tool_name", "")).replace("_", " "),
        str(tool.get("description", "")),
        tags,
        instructions,
        example_queries
    ]))


def _lexical_score_tool(user_query: str, tool: dict) -> int:
    normalized_query = _normalize_text(user_query)
    tool_text = _tool_search_text(tool)
    tool_name_text = _normalize_text(str(tool.get("tool_name", "")).replace("_", " "))
    score = 0

    for tag in tool.get("tags", []):
        normalized_tag = _normalize_text(tag)
        if normalized_tag and normalized_tag in normalized_query:
            score += 12

    query_tokens = _tokenize_text(user_query)
    for token in query_tokens:
        if token in tool_name_text.split():
            score += 6
        elif token in tool_text:
            score += 2

    if normalized_query and normalized_query in tool_text:
        score += 10

    if "user info" in normalized_query or "user details" in normalized_query or "user detail" in normalized_query:
        if tool.get("tool_name") == "get_users":
            score += 25

    if "download" in normalized_query and tool.get("tool_name") == "download_model_library_model":
        score += 25

    return score


def _lexical_fallback_tools(user_query: str, top_k: int) -> list[dict]:
    scored_tools = []

    for tool in TOOLS:
        score = _lexical_score_tool(user_query, tool)
        scored_tools.append((score, tool.get("tool_name", "")))

    scored_tools.sort(key=lambda item: (-item[0], item[1]))

    fallback_results = []
    for score, tool_name in scored_tools:
        tool_result = _tool_result_from_registry(tool_name)
        if not tool_result:
            continue
        tool_result["distance"] = float(-score)
        fallback_results.append(tool_result)

    return fallback_results[:top_k]


def _prioritize_tools(results: list[dict], preferred_tools: list[str], top_k: int) -> list[dict]:
    existing_tool_names = {tool["tool_name"] for tool in results}
    prioritized_results = []
    prioritized_names = set()

    for tool_name in preferred_tools:
        if tool_name in prioritized_names:
            continue

        if tool_name in existing_tool_names:
            matching_tool = next(
                (tool for tool in results if tool["tool_name"] == tool_name),
                None
            )
        else:
            matching_tool = _tool_result_from_registry(tool_name)

        if matching_tool:
            prioritized_results.append(matching_tool)
            prioritized_names.add(tool_name)

    remaining_results = [
        tool for tool in results
        if tool["tool_name"] not in prioritized_names
    ]

    return (prioritized_results + remaining_results)[:top_k]


def _query_looks_like_model_library(user_query: str) -> bool:
    query = _normalize_text(user_query)
    if "model builder" in query:
        return False
    if _query_looks_like_model_download_request(user_query):
        return False

    keywords = [
        "model library",
        "active models",
        "mapped models",
        "unmapped models",
        "model names",
        "forecast library",
        "uploaded models",
        "show models",
        "list models"
    ]

    return any(keyword in query for keyword in keywords)


def _query_looks_like_model_download_request(user_query: str) -> bool:
    query = _normalize_text(user_query)

    if "download" not in query:
        return False

    download_phrases = [
        "download model",
        "download the model",
        "download this model",
        "download that model",
        "download file",
        "download the file",
        "download forecast library"
    ]

    if any(phrase in query for phrase in download_phrases):
        return True

    return any(
        keyword in query
        for keyword in [
            "model",
            "forecast",
            "forecast library",
            "xlsx",
            "file",
            "datroway",
            "enhertu",
            "i-dxd"
        ]
    )
    


def _query_looks_like_user_lookup(user_query: str) -> bool:
    query = _normalize_text(user_query)

    if _query_looks_like_access_request(user_query):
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


def _resolve_access_entity_from_query(user_query: str):
    query = _normalize_text(user_query)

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


def _query_looks_like_access_request(user_query: str) -> bool:
    query = _normalize_text(user_query)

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
    padded_query = f" {query} "

    return any(keyword in padded_query for keyword in access_keywords)


def get_db_connection():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.enable_load_extension(False)
    return db


def retrieve_top_k_tools(user_query: str, top_k: int = TOP_K_TOOLS):
    db = get_db_connection()
    results = []

    try:
        tool_count = db.execute("SELECT COUNT(*) FROM tools").fetchone()[0]
    except Exception:
        tool_count = 0

    if tool_count > 0:
        try:
            query_embedding = create_embedding(user_query)

            rows = db.execute(
                """
                SELECT
                    t.id,
                    t.tool_name,
                    t.description,
                    t.parameters,
                    t.tags,
                    t.embedding_text,
                    e.distance
                FROM tool_embeddings e
                JOIN tools t
                ON t.id = e.rowid
                WHERE e.embedding MATCH ?
                AND k = ?
                ORDER BY e.distance
                """,
                (query_embedding, top_k)
            ).fetchall()

            for row in rows:
                full_tool = TOOLS_BY_NAME.get(row["tool_name"], {})
                results.append({
                    "id": row["id"],
                    "tool_name": row["tool_name"],
                    "description": row["description"],
                    "parameters": json.loads(row["parameters"]),
                    "tags": json.loads(row["tags"]),
                    "embedding_text": row["embedding_text"],
                    "distance": float(row["distance"]),
                    "tool_instructions": full_tool.get("tool_instructions", []),
                    "tool_examples": full_tool.get("tool_examples", [])
                })
        except Exception:
            results = []

    if not results:
        results = _lexical_fallback_tools(user_query, top_k)

    if _query_looks_like_user_lookup(user_query):
        results = _prioritize_tools(results, ["get_users"], top_k)

    if _query_looks_like_model_download_request(user_query):
        results = _prioritize_tools(results, ["download_model_library_model"], top_k)

    if _query_looks_like_model_library(user_query):
        results = _prioritize_tools(results, ["query_model_library"], top_k)

    if _query_looks_like_access_request(user_query):
        entity_type, _ = _resolve_access_entity_from_query(user_query)

        if entity_type == "asset":
            preferred_tools = [
                "check_user_specific_access",
                "get_users_by_asset_access",
                "get_user_access"
            ]
        elif entity_type == "feature":
            preferred_tools = [
                "check_user_specific_access",
                "get_users_by_feature_access",
                "get_user_access"
            ]
        else:
            preferred_tools = [
                "get_user_access",
                "check_user_specific_access",
                "get_known_access_catalog"
            ]
        results = _prioritize_tools(results, preferred_tools, top_k)

    db.close()
    return results
