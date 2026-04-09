import re
import requests

PORTAL_API_BASE_URL = "https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default"
MODEL_LIBRARY_API_URL = f"{PORTAL_API_BASE_URL}/ModelLibrary"


def get_users_tool(access_token: str, target_name: str = None):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    url = f"{PORTAL_API_BASE_URL}/admin/users"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    try:
        response = requests.get(url, headers=headers, timeout=60)

        if response.status_code != 200:
            return {
                "success": False,
                "error": f"API failed with status {response.status_code}: {response.text}"
            }

        data = response.json()
        raw_users = data.get("users", data)

        normalized_users = [normalize_user(user) for user in raw_users]
        filtered_users = filter_users_by_name(normalized_users, target_name)

        return {
            "success": True,
            "data": filtered_users,
            "total_count": len(filtered_users),
            "display_type": "user_detail" if len(filtered_users) == 1 else "user_table"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def extract_attr(attributes, attr_name):
    for attr in attributes:
        if attr.get("Name") == attr_name:
            return attr.get("Value")
    return ""


def normalize_user(user):
    attributes = user.get("Attributes", [])

    email = extract_attr(attributes, "email")
    given_name = extract_attr(attributes, "given_name")
    family_name = extract_attr(attributes, "family_name")
    name = extract_attr(attributes, "name")
    organization = extract_attr(attributes, "custom:organization")
    title = extract_attr(attributes, "custom:title")

    full_name = name.strip()
    if not full_name:
        full_name = f"{given_name} {family_name}".strip()

    return {
        "username": user.get("Username", ""),
        "name": full_name,
        "email": email,
        "organization": organization,
        "title": title,
        "status": user.get("UserStatus", "")
    }


def filter_users_by_name(users, target_name):
    if not target_name:
        return users

    target = target_name.strip().lower()

    exact_matches = [
        user for user in users
        if user.get("name", "").strip().lower() == target
    ]

    if exact_matches:
        return exact_matches

    partial_matches = [
        user for user in users
        if target in user.get("name", "").strip().lower()
    ]

    return partial_matches


def normalize_recent_activity_payload(payload):
    if isinstance(payload, list):
        activities = payload
    elif isinstance(payload, dict) and isinstance(payload.get("recent"), list):
        activities = payload.get("recent", [])
    elif isinstance(payload, dict) and isinstance(payload.get("activities"), list):
        activities = payload.get("activities", [])
    elif isinstance(payload, dict) and isinstance(payload.get("data"), list):
        activities = payload.get("data", [])
    else:
        activities = []

    return [
        {
            "id": item.get("activity_id") or item.get("id") or "",
            "text": item.get("description") or item.get("text") or "",
            "date": item.get("timestamp") or item.get("date") or "",
        }
        for item in activities
    ]


def normalize_favourites_payload(payload):
    if isinstance(payload, list):
        favourites = payload
    elif isinstance(payload, dict) and isinstance(payload.get("favourites"), list):
        favourites = payload.get("favourites", [])
    elif isinstance(payload, dict) and isinstance(payload.get("data"), list):
        favourites = payload.get("data", [])
    else:
        favourites = []

    return favourites


def get_recent_activity_tool(access_token: str, email: str):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not email:
        return {
            "success": False,
            "error": "Email is required for recent activity."
        }

    encoded_email = requests.utils.quote(email, safe="")
    url = f"{PORTAL_API_BASE_URL}/users/{encoded_email}/recents"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    try:
        response = requests.get(url, headers=headers, timeout=60)

        if response.status_code != 200:
            return {
                "success": False,
                "error": f"API failed with status {response.status_code}: {response.text}"
            }

        payload = response.json()
        normalized_activities = normalize_recent_activity_payload(payload)

        return {
            "success": True,
            "data": normalized_activities,
            "total_count": len(normalized_activities),
            "display_type": "recent_activity_list"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def get_favourites_tool(access_token: str, email: str):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not email:
        return {
            "success": False,
            "error": "Email is required for favourites."
        }

    encoded_email = requests.utils.quote(email, safe="")
    url = f"{PORTAL_API_BASE_URL}/users/{encoded_email}/favourites"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    try:
        response = requests.get(url, headers=headers, timeout=60)

        if response.status_code != 200:
            return {
                "success": False,
                "error": f"API failed with status {response.status_code}: {response.text}"
            }

        payload = response.json()
        normalized_favourites = normalize_favourites_payload(payload)

        return {
            "success": True,
            "data": normalized_favourites,
            "total_count": len(normalized_favourites),
            "display_type": "favourites_list"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def normalize_text(value):
    return str(value or "").strip().lower()


def extract_access_assets(record):
    possible_keys = [
        "assets",
        "asset_access",
        "asset_list",
        "assigned_assets",
        "models",
        "model_access"
    ]

    for key in possible_keys:
        value = record.get(key)
        if isinstance(value, list):
            return value

    return []


def extract_access_features(record):
    possible_keys = [
        "features",
        "feature_access",
        "permissions"
    ]

    for key in possible_keys:
        value = record.get(key)
        if isinstance(value, list):
            return value

    return []


def shape_user_access_output(user, access_level: str):
    shaped = {
        "name": user.get("name", ""),
        "email": user.get("email", ""),
        "access_level": access_level
    }

    if access_level == "asset":
        shaped["assets"] = user.get("assets", [])
    elif access_level == "feature":
        shaped["features"] = user.get("features", [])
    else:
        shaped["assets"] = user.get("assets", [])
        shaped["features"] = user.get("features", [])

    return shaped


def normalize_user_access_record(record):
    first_name = record.get("first_name") or record.get("given_name") or ""
    last_name = record.get("last_name") or record.get("family_name") or ""

    full_name = (
        record.get("name")
        or record.get("full_name")
        or record.get("user_name")
        or record.get("username")
        or f"{first_name} {last_name}".strip()
    )

    email = (
        record.get("email")
        or record.get("email_id")
        or record.get("user_email")
        or ""
    )

    assets = extract_access_assets(record)
    features = extract_access_features(record)

    return {
        "user_id": record.get("user_id") or record.get("id") or record.get("userId") or record.get("userid"),
        "name": full_name.strip(),
        "email": email,
        "assets": assets,
        "features": features,
        "raw": record
    }


def normalize_user_access_payload(payload):
    records = []

    if isinstance(payload, list):
        records = payload
    elif isinstance(payload, dict):
        if isinstance(payload.get("users"), list):
            records = payload.get("users", [])
        elif isinstance(payload.get("data"), dict) and isinstance(payload.get("data", {}).get("users"), list):
            records = payload.get("data", {}).get("users", [])
        elif isinstance(payload.get("data"), list):
            records = payload.get("data", [])
        elif isinstance(payload.get("access"), list):
            records = payload.get("access", [])
        elif isinstance(payload.get("user_access"), list):
            records = payload.get("user_access", [])

    return [normalize_user_access_record(record) for record in records]


def filter_user_access_by_name(users, target_name):
    if not target_name:
        return users

    target = target_name.strip().lower()

    exact_matches = [
        user for user in users
        if user.get("name", "").strip().lower() == target
    ]
    if exact_matches:
        return exact_matches

    partial_matches = [
        user for user in users
        if target in user.get("name", "").strip().lower()
    ]
    if partial_matches:
        return partial_matches

    email_matches = [
        user for user in users
        if target in user.get("email", "").strip().lower()
    ]
    return email_matches


def extract_asset_name(asset):
    if isinstance(asset, str):
        return asset.strip()

    if isinstance(asset, dict):
        return (
            asset.get("asset")
            or asset.get("asset_name")
            or asset.get("name")
            or asset.get("model_name")
            or asset.get("model")
            or ""
        ).strip()

    return ""


def extract_feature_name(feature):
    if isinstance(feature, str):
        return feature.strip()

    if isinstance(feature, dict):
        return (
            feature.get("feature_name")
            or feature.get("feature")
            or feature.get("name")
            or ""
        ).strip()

    return ""


def is_granted_yes(value):
    return normalize_text(value) == "yes"


def get_access_api_payload(access_token: str):
    url = f"{PORTAL_API_BASE_URL}/admin/users/access"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    response = requests.get(url, headers=headers, timeout=60)

    if response.status_code != 200:
        raise Exception(f"API failed with status {response.status_code}: {response.text}")

    return response.json()


def build_access_catalog(normalized_users):
    asset_map = {}
    feature_map = {}

    for user in normalized_users:
        for asset in user.get("assets", []):
            asset_name = extract_asset_name(asset)
            if asset_name:
                asset_map[normalize_text(asset_name)] = asset_name

        for feature in user.get("features", []):
            feature_name = extract_feature_name(feature)
            if feature_name:
                feature_map[normalize_text(feature_name)] = feature_name

    return {
        "assets": sorted(asset_map.values()),
        "features": sorted(feature_map.values())
    }


def get_known_access_catalog_tool(access_token: str):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    try:
        payload = get_access_api_payload(access_token)
        normalized_users = normalize_user_access_payload(payload)
        catalog = build_access_catalog(normalized_users)

        return {
            "success": True,
            "data": catalog,
            "display_type": "access_catalog"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def filter_users_by_asset_access(users, target_asset):
    if not target_asset:
        return []

    target_asset_normalized = normalize_text(target_asset)
    matched_users = []

    for user in users:
        granted_assets = []

        for asset in user.get("assets", []):
            if isinstance(asset, dict):
                asset_name = extract_asset_name(asset)
                granted = asset.get("granted")

                if asset_name and normalize_text(asset_name) == target_asset_normalized and is_granted_yes(granted):
                    granted_assets.append(asset_name)

            elif isinstance(asset, str):
                if normalize_text(asset) == target_asset_normalized:
                    granted_assets.append(asset)

        if granted_assets:
            matched_users.append({
                "name": user.get("name", ""),
                "email": user.get("email", ""),
                "matched_asset": sorted(list(set(granted_assets)))
            })

    return matched_users


def filter_users_by_feature_access(users, target_feature):
    if not target_feature:
        return []

    target_feature_normalized = normalize_text(target_feature)
    matched_users = []

    for user in users:
        granted_features = []

        for feature in user.get("features", []):
            if isinstance(feature, dict):
                feature_name = extract_feature_name(feature)
                granted = feature.get("granted") if feature.get("granted") is not None else feature.get("permission")

                if feature_name and normalize_text(feature_name) == target_feature_normalized and is_granted_yes(granted):
                    granted_features.append(feature_name)

            elif isinstance(feature, str):
                if normalize_text(feature) == target_feature_normalized:
                    granted_features.append(feature)

        if granted_features:
            matched_users.append({
                "name": user.get("name", ""),
                "email": user.get("email", ""),
                "matched_feature": sorted(list(set(granted_features)))
            })

    return matched_users


def get_user_access_assets_tool(access_token: str, target_name: str = None, access_level: str = "both"):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not target_name:
        return {
            "success": False,
            "error": "User name is required for access lookup."
        }

    if access_level not in ["asset", "feature", "both"]:
        access_level = "both"

    try:
        payload = get_access_api_payload(access_token)
        print("Raw /admin/users/access payload:", payload)

        normalized_users = normalize_user_access_payload(payload)
        filtered_users = filter_user_access_by_name(normalized_users, target_name)

        final_users = [
            shape_user_access_output(user, access_level)
            for user in filtered_users
        ]

        return {
            "success": True,
            "data": final_users,
            "total_count": len(final_users),
            "display_type": "user_access_assets"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def get_users_by_asset_access_tool(access_token: str, asset_name: str = None):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not asset_name:
        return {
            "success": False,
            "error": "Asset name is required."
        }

    try:
        payload = get_access_api_payload(access_token)
        normalized_users = normalize_user_access_payload(payload)
        matched_users = filter_users_by_asset_access(normalized_users, asset_name)

        return {
            "success": True,
            "data": matched_users,
            "total_count": len(matched_users),
            "display_type": "users_by_asset_access"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def get_users_by_feature_access_tool(access_token: str, feature_name: str = None):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not feature_name:
        return {
            "success": False,
            "error": "Feature name is required."
        }

    try:
        payload = get_access_api_payload(access_token)
        normalized_users = normalize_user_access_payload(payload)
        matched_users = filter_users_by_feature_access(normalized_users, feature_name)

        return {
            "success": True,
            "data": matched_users,
            "total_count": len(matched_users),
            "display_type": "users_by_feature_access"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }
    
def check_user_specific_access_tool(access_token: str, name: str = None, access_type: str = None, access_name: str = None):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not name:
        return {
            "success": False,
            "error": "User name is required."
        }

    if access_type not in ["asset", "feature"]:
        return {
            "success": False,
            "error": "Access type must be either 'asset' or 'feature'."
        }

    if not access_name:
        return {
            "success": False,
            "error": "Access name is required."
        }

    try:
        payload = get_access_api_payload(access_token)
        normalized_users = normalize_user_access_payload(payload)
        matched_users = filter_user_access_by_name(normalized_users, name)

        if not matched_users:
            return {
                "success": True,
                "data": [],
                "display_type": "specific_access_check"
            }

        results = []

        for user in matched_users:
            has_access = False
            matched_value = None

            if access_type == "asset":
                for asset in user.get("assets", []):
                    if isinstance(asset, dict):
                        asset_name = extract_asset_name(asset)
                        granted = asset.get("granted")
                        if normalize_text(asset_name) == normalize_text(access_name) and is_granted_yes(granted):
                            has_access = True
                            matched_value = asset_name
                            break
                    elif isinstance(asset, str):
                        if normalize_text(asset) == normalize_text(access_name):
                            has_access = True
                            matched_value = asset
                            break

            elif access_type == "feature":
                for feature in user.get("features", []):
                    if isinstance(feature, dict):
                        feature_name = extract_feature_name(feature)
                        granted = feature.get("granted") if feature.get("granted") is not None else feature.get("permission")
                        if normalize_text(feature_name) == normalize_text(access_name) and is_granted_yes(granted):
                            has_access = True
                            matched_value = feature_name
                            break
                    elif isinstance(feature, str):
                        if normalize_text(feature) == normalize_text(access_name):
                            has_access = True
                            matched_value = feature
                            break

            results.append({
                "name": user.get("name", ""),
                "email": user.get("email", ""),
                "access_type": access_type,
                "access_name": access_name,
                "has_access": has_access,
                "matched_value": matched_value
            })

        return {
            "success": True,
            "data": results,
            "display_type": "specific_access_check"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }
    
def normalize_cycle_scenario_payload(payload):
    if not isinstance(payload, dict):
        return []

    # First preference: submissions
    if isinstance(payload.get("submissions"), list):
        return payload.get("submissions", [])

    # Fallbacks
    if isinstance(payload.get("submission_breakdown"), list):
        return payload.get("submission_breakdown", [])

    if isinstance(payload.get("cycle_metadata"), list):
        return payload.get("cycle_metadata", [])

    if isinstance(payload.get("submission_metadata"), list):
        return payload.get("submission_metadata", [])

    return []
    
from datetime import datetime, timezone
def safe_lower(value):
    return str(value or "").strip().lower()


def contains_text(value, target):
    return safe_lower(target) in safe_lower(value)


def parse_date(value):
    if not value:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except Exception:
        return datetime.min.replace(tzinfo=timezone.utc)
FORBIDDEN_TOKENS = [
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

ALLOWED_GENERATED_CALLS = {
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

CYCLE_SCENARIO_SCHEMA_FIELDS = {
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

MODEL_LIBRARY_SCHEMA_FIELDS = {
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

DATE_SCHEMA_FIELDS = (
    "start_date",
    "due_date",
    "forecast_last_updated"
)

MODEL_LIBRARY_DATE_FIELDS = (
    "upload_date",
)

FORBIDDEN_GENERATED_REFERENCES = [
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

DATAFRAME_STYLE_PATTERNS = [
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


def extract_bare_function_calls(code: str):
    return set(re.findall(r"(?<!\.)\b([A-Za-z_][A-Za-z0-9_]*)\s*\(", code or ""))


def extract_field_references(code: str):
    references = set()
    references.update(re.findall(r"\.\s*get\(\s*['\"]([^'\"]+)['\"]", code or ""))
    references.update(re.findall(r"\[\s*['\"]([^'\"]+)['\"]\s*\]", code or ""))
    return references


def find_dataframe_style_issue(code: str):
    lowered = (code or "").lower()

    if any(pattern in lowered for pattern in DATAFRAME_STYLE_PATTERNS):
        return "Generated code contains DataFrame-style syntax, but the runtime data is a Python list of dictionaries."

    if re.search(r"\b(?:data|filtered|rows|matches)\s*\[\s*['\"]", code or ""):
        return "Generated code indexes a list variable like a DataFrame/Series using a string key, but the runtime data is a Python list of dictionaries."

    return None


def validate_generated_python(code: str, allowed_fields=None, schema_label: str = "dataset"):
    if not code or not isinstance(code, str):
        return False, "Generated code is missing."

    allowed_fields = allowed_fields or CYCLE_SCENARIO_SCHEMA_FIELDS

    lowered = code.lower()

    for token in FORBIDDEN_TOKENS:
        if token.lower() in lowered:
            return False, f"Forbidden token found in generated code: {token}"

    if any(pattern in lowered for pattern in FORBIDDEN_GENERATED_REFERENCES):
        return False, "Generated code contains unsupported fetch/database or SQL-style references."

    dataframe_issue = find_dataframe_style_issue(code)
    if dataframe_issue:
        return False, dataframe_issue.replace(
            "the runtime data",
            f"the {schema_label} runtime"
        )

    if "data" not in code:
        return False, "Generated code must use the provided data variable directly."

    referenced_fields = extract_field_references(code)
    unknown_fields = sorted([
        field for field in referenced_fields
        if field not in allowed_fields
    ])
    if unknown_fields:
        return False, f"Generated code contains fields not present in the {schema_label} schema: {', '.join(unknown_fields)}"

    bare_calls = extract_bare_function_calls(code)
    unknown_calls = sorted([
        name for name in bare_calls
        if name not in ALLOWED_GENERATED_CALLS
    ])
    if unknown_calls:
        return False, f"Generated code contains unsupported function calls: {', '.join(unknown_calls)}"

    if "result =" not in code:
        return False, "Generated code must assign output to variable 'result'."

    return True, None 

def fix_generated_filter_code(python_code: str, date_fields=DATE_SCHEMA_FIELDS):
    """
    Post-process the generated code to ensure helper usage is applied consistently.
    Fixes patterns like: item['field'] == safe_lower('value')
    to: safe_lower(item['field']) == safe_lower('value')
    """
    fixed_code = python_code

    # Convert common DataFrame-style count patterns to list-friendly Python.
    shape_count_pattern = r"\b([A-Za-z_][A-Za-z0-9_]*)\.shape\s*\[\s*0\s*\]"
    shape_count_replacement = r"len(\1)"
    fixed_code = re.sub(shape_count_pattern, shape_count_replacement, fixed_code)

    equality_pattern = r"([A-Za-z_][A-Za-z0-9_]*\[\s*'([^']+)'\s*\])\s*==\s*safe_lower\("
    equality_replacement = r"safe_lower(\1) == safe_lower("
    fixed_code = re.sub(equality_pattern, equality_replacement, fixed_code)

    if not date_fields:
        return fixed_code

    date_field_pattern = "|".join(date_fields)

    # Wrap raw date field comparisons like:
    # cycle.get('start_date') > parse_date(...)
    # item['due_date'] <= parse_date(...)
    left_date_get_pattern = rf"([A-Za-z_][A-Za-z0-9_]*\.get\(\s*['\"](?:{date_field_pattern})['\"]\s*\))\s*(>=|<=|>|<)\s*parse_date\("
    left_date_get_replacement = r"parse_date(\1) \2 parse_date("
    fixed_code = re.sub(left_date_get_pattern, left_date_get_replacement, fixed_code)

    left_date_index_pattern = rf"([A-Za-z_][A-Za-z0-9_]*\[\s*['\"](?:{date_field_pattern})['\"]\s*\])\s*(>=|<=|>|<)\s*parse_date\("
    left_date_index_replacement = r"parse_date(\1) \2 parse_date("
    fixed_code = re.sub(left_date_index_pattern, left_date_index_replacement, fixed_code)

    # Also fix the reverse form:
    # parse_date(...) < cycle.get('start_date')
    right_date_get_pattern = rf"parse_date\(([^)]*)\)\s*(>=|<=|>|<)\s*([A-Za-z_][A-Za-z0-9_]*\.get\(\s*['\"](?:{date_field_pattern})['\"]\s*\))"
    right_date_get_replacement = r"parse_date(\1) \2 parse_date(\3)"
    fixed_code = re.sub(right_date_get_pattern, right_date_get_replacement, fixed_code)

    right_date_index_pattern = rf"parse_date\(([^)]*)\)\s*(>=|<=|>|<)\s*([A-Za-z_][A-Za-z0-9_]*\[\s*['\"](?:{date_field_pattern})['\"]\s*\])"
    right_date_index_replacement = r"parse_date(\1) \2 parse_date(\3)"
    fixed_code = re.sub(right_date_index_pattern, right_date_index_replacement, fixed_code)

    return fixed_code


def run_generated_query_code(data, python_code: str, allowed_fields=None, schema_label: str = "dataset", date_fields=DATE_SCHEMA_FIELDS):
    python_code = fix_generated_filter_code(python_code, date_fields=date_fields)

    is_valid, error = validate_generated_python(
        python_code,
        allowed_fields=allowed_fields,
        schema_label=schema_label
    )
    if not is_valid:
        raise Exception(error)
    
    print("FIXED PYTHON CODE:", python_code)

    safe_globals = {
        "__builtins__": {},
        "data": data,
        "safe_lower": safe_lower,
        "contains_text": contains_text,
        "parse_date": parse_date,
        "next": next,
        "sorted": sorted,
        "len": len,
        "list": list,
        "set": set,
        "min": min,
        "max": max,
        "sum": sum,
        "any": any,
        "all": all
    }

    safe_locals = {}

    exec(python_code, safe_globals, safe_locals)

    result = safe_locals.get("result")
    
    # Debug output: if result is empty, print sample data structure
    if not result and data:
        print("DEBUG: No results found. Sample data structure:")
        print("First record keys:", list(data[0].keys()) if data else "No data")
        print("First record:", data[0] if data else "No data")
    
    return result   


def run_generated_cycle_code(data, python_code: str):
    return run_generated_query_code(
        data,
        python_code,
        allowed_fields=CYCLE_SCENARIO_SCHEMA_FIELDS,
        schema_label="cycle/scenario",
        date_fields=DATE_SCHEMA_FIELDS
    )


def run_generated_model_code(data, python_code: str):
    return run_generated_query_code(
        data,
        python_code,
        allowed_fields=MODEL_LIBRARY_SCHEMA_FIELDS,
        schema_label="model library",
        date_fields=MODEL_LIBRARY_DATE_FIELDS
    )


def resolve_model_library_user_id(access_token: str, user_id: str):
    normalized_user_id = str(user_id or "").strip()
    if not normalized_user_id:
        return None

    if normalized_user_id.isdigit():
        return normalized_user_id

    if "@" not in normalized_user_id:
        return normalized_user_id

    payload = get_access_api_payload(access_token)
    normalized_users = normalize_user_access_payload(payload)
    target_email = normalize_text(normalized_user_id)

    for user in normalized_users:
        if normalize_text(user.get("email")) == target_email and user.get("user_id"):
            return str(user.get("user_id"))

    return normalized_user_id


def fetch_model_library_models(access_token: str, user_id: str):
    if not access_token:
        return {"success": False, "error": "Access token missing"}

    if not user_id:
        return {"success": False, "error": "User ID missing"}

    try:
        resolved_user_id = resolve_model_library_user_id(access_token, user_id)
        if not resolved_user_id:
            return {"success": False, "error": "Could not resolve a valid user ID for model library."}

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }

        payload = {
            "user_id": resolved_user_id,
            "operation": "FETCH_MODELS"
        }

        response = requests.post(
            MODEL_LIBRARY_API_URL,
            headers=headers,
            json=payload,
            timeout=60
        )

        if response.status_code != 200:
            return {"success": False, "error": response.text}

        response_payload = response.json()
        models = response_payload.get("models", [])

        return {
            "success": True,
            "data": models,
            "resolved_user_id": resolved_user_id
        }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


def normalize_model_library_match_text(value):
    cleaned = str(value or "").strip().lower().replace("_", " ").replace("|", " ")
    return " ".join(cleaned.split())


def find_matching_model_library_rows(models, model_name: str):
    target = normalize_model_library_match_text(model_name)
    if not target:
        return []

    def candidate_values(model):
        return [
            model.get("model_name", ""),
            model.get("file_name", ""),
            model.get("model_uuid", ""),
            model.get("model_id", "")
        ]

    exact_matches = [
        model for model in models
        if any(normalize_model_library_match_text(value) == target for value in candidate_values(model))
    ]
    if exact_matches:
        return exact_matches

    partial_matches = [
        model for model in models
        if any(target in normalize_model_library_match_text(value) for value in candidate_values(model))
    ]
    return partial_matches


def normalize_model_download_type(value):
    normalized = normalize_model_library_match_text(str(value or "").replace("_", " "))

    if not normalized:
        return ""

    if normalized in ["forecast library", "forecastlibrary"]:
        return "forecast_library"

    return normalized


def extract_model_download_field_value(model: dict, parameter_name: str):
    if parameter_name == "asset":
        return model.get("asset") or ""

    if parameter_name == "sub_indication":
        return model.get("sub_indication") or model.get("indication") or ""

    if parameter_name == "model_type":
        return model.get("model_type") or ""

    return ""


def get_model_download_option_values(models, parameter_name: str, selected_parameters: dict = None):
    if parameter_name not in ["asset", "sub_indication", "model_type"]:
        return []

    selected_parameters = selected_parameters or {}
    selected_asset = normalize_model_library_match_text(selected_parameters.get("asset"))
    selected_sub_indication = normalize_model_library_match_text(selected_parameters.get("sub_indication"))
    selected_model_type = normalize_model_download_type(selected_parameters.get("model_type"))

    filtered_models = []

    for model in models or []:
        model_asset = normalize_model_library_match_text(extract_model_download_field_value(model, "asset"))
        model_sub_indication = normalize_model_library_match_text(extract_model_download_field_value(model, "sub_indication"))
        model_type = normalize_model_download_type(extract_model_download_field_value(model, "model_type"))

        if parameter_name != "asset" and selected_asset and model_asset != selected_asset:
            continue

        if parameter_name != "sub_indication" and selected_sub_indication and model_sub_indication != selected_sub_indication:
            continue

        if parameter_name != "model_type" and selected_model_type and model_type != selected_model_type:
            continue

        filtered_models.append(model)

    option_map = {}

    for model in filtered_models:
        raw_value = str(extract_model_download_field_value(model, parameter_name) or "").strip()
        if not raw_value:
            continue

        normalized_key = (
            normalize_model_download_type(raw_value)
            if parameter_name == "model_type"
            else normalize_model_library_match_text(raw_value)
        )

        if normalized_key and normalized_key not in option_map:
            option_map[normalized_key] = raw_value

    return sorted(
        option_map.values(),
        key=lambda value: (
            normalize_model_download_type(value)
            if parameter_name == "model_type"
            else normalize_model_library_match_text(value)
        )
    )


def find_matching_model_library_rows_for_download(
    models,
    asset: str = None,
    sub_indication: str = None,
    model_type: str = None
):
    target_asset = normalize_model_library_match_text(asset)
    target_sub_indication = normalize_model_library_match_text(sub_indication)
    target_model_type = normalize_model_download_type(model_type)

    if not any([target_asset, target_sub_indication, target_model_type]):
        return []

    def normalize_candidate(model, field_name: str):
        if field_name == "sub_indication":
            value = model.get("sub_indication") or model.get("indication") or ""
        else:
            value = model.get(field_name) or ""

        if field_name == "model_type":
            return normalize_model_download_type(value)

        return normalize_model_library_match_text(value)

    def exact_match(model):
        return (
            (not target_asset or normalize_candidate(model, "asset") == target_asset) and
            (not target_sub_indication or normalize_candidate(model, "sub_indication") == target_sub_indication) and
            (not target_model_type or normalize_candidate(model, "model_type") == target_model_type)
        )

    exact_matches = [model for model in models if exact_match(model)]
    if exact_matches:
        return exact_matches

    def partial_field_match(candidate_value: str, target_value: str):
        if not target_value:
            return True
        if not candidate_value:
            return False
        return candidate_value == target_value or target_value in candidate_value or candidate_value in target_value

    partial_matches = [
        model for model in models
        if partial_field_match(normalize_candidate(model, "asset"), target_asset)
        and partial_field_match(normalize_candidate(model, "sub_indication"), target_sub_indication)
        and (not target_model_type or normalize_candidate(model, "model_type") == target_model_type)
    ]
    return partial_matches


def get_model_download_extension(model: dict, download_url: str = ""):
    file_name = str(model.get("file_name") or "").strip()
    if "." in file_name:
        return file_name[file_name.rfind("."):]

    if download_url and "." in download_url:
        last_dot = download_url.rfind(".")
        last_query = download_url.find("?", last_dot)
        if last_query == -1:
            return download_url[last_dot:]
        return download_url[last_dot:last_query]

    return ".xlsx"


def to_download_title_case(value):
    cleaned = re.sub(r'[|\\/:*?"<>]', "", str(value or "")).strip()
    if not cleaned:
        return "Unknown"
    return " ".join(word[:1].upper() + word[1:].lower() for word in cleaned.split())


def build_model_download_filename(model: dict, download_url: str = ""):
    extension = get_model_download_extension(model, download_url)
    model_type = str(model.get("model_type") or "FORECAST").strip()

    if model_type == "FORECAST_LIBRARY":
        return f"Forecast_Library{extension}"

    asset = to_download_title_case(model.get("asset") or "Unknown")
    sub_indication = to_download_title_case(model.get("sub_indication") or model.get("indication") or "Unknown")
    normalized_model_type = to_download_title_case(model_type or "Forecast")

    file_name = f"{asset}_{sub_indication}_{normalized_model_type}{extension}"
    return re.sub(r"_+", "_", re.sub(r"\s+", "_", file_name))


def shape_model_download_candidate(model: dict):
    return {
        "model_name": model.get("model_name") or "-",
        "model_uuid": model.get("model_uuid") or model.get("model_id") or "",
        "asset": model.get("asset") or "",
        "sub_indication": model.get("sub_indication") or model.get("indication") or "",
        "model_type": model.get("model_type") or "",
        "file_name": model.get("file_name") or ""
    }


def shape_model_download_debug_candidate(model: dict):
    sub_indication = model.get("sub_indication") or model.get("indication") or ""
    model_type = model.get("model_type") or ""
    synthetic_label = "Forecast Library" if model_type == "FORECAST_LIBRARY" else " | ".join(
        [part for part in [sub_indication, model_type] if part]
    )

    return {
        "model_name": model.get("model_name") or "",
        "file_name": model.get("file_name") or "",
        "model_uuid": model.get("model_uuid") or model.get("model_id") or "",
        "model_id": model.get("model_id") or "",
        "asset": model.get("asset") or "",
        "sub_indication": sub_indication,
        "model_type": model_type,
        "synthetic_label": synthetic_label
    }


def query_cycle_scenarios_tool(
    access_token: str,
    email: str,
    user_query: str = None,
    python_code: str = None,
    output_mode: str = None
):
    if not access_token:
        return {
            "success": False,
            "error": "Access token is missing."
        }

    if not email:
        return {
            "success": False,
            "error": "Email is required for cycle/scenario query."
        }

    if not user_query:
        return {
            "success": False,
            "error": "User query is required."
        }

    if not python_code:
        return {
            "success": False,
            "error": "Generated query script is missing."
        }

    encoded_email = requests.utils.quote(email, safe="")
    url = f"{PORTAL_API_BASE_URL}/admin/users/{encoded_email}/submissions"

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    try:
        response = requests.get(url, headers=headers, timeout=60)

        if response.status_code != 200:
            return {
                "success": False,
                "error": f"API failed with status {response.status_code}: {response.text}"
            }

        payload = response.json()
        raw_rows = normalize_cycle_scenario_payload(payload)

        print("CYCLE TOOL USER QUERY:", user_query)
        print("NORMALIZED ROW COUNT:", len(raw_rows))
        print("GENERATED PYTHON CODE:", python_code)
        print("OUTPUT MODE:", output_mode)

        result = run_generated_cycle_code(raw_rows, python_code)
        return {
            "success": True,
            "data": result if result is not None else [],
            "total_count": len(result) if isinstance(result, list) else 1,
            "display_type": "cycle_query_result"
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }
def query_model_library_tool(
    access_token: str,
    user_id: str,
    user_query: str = None,
    python_code: str = None,
    output_mode: str = None
):
    if not access_token:
        return {"success": False, "error": "Access token missing"}

    if not user_id:
        return {"success": False, "error": "User ID missing"}

    if not python_code:
        return {"success": False, "error": "Python code missing"}

    try:
        resolved_user_id = resolve_model_library_user_id(access_token, user_id)
        if not resolved_user_id:
            return {"success": False, "error": "Could not resolve a valid user ID for model library."}

        url = f"{MODEL_LIBRARY_API_URL}"
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }

        payload = {
            "user_id": resolved_user_id,
            "operation": "FETCH_MODELS"
        }

        response = requests.post(url, headers=headers, json=payload, timeout=60)

        if response.status_code != 200:
            return {"success": False, "error": response.text}

        data = response.json().get("models", [])

        print("MODEL TOOL USER QUERY:", user_query)
        print("MODEL DATA COUNT:", len(data))
        print("GENERATED CODE:", python_code)
        print("OUTPUT MODE:", output_mode)
        print("RESOLVED USER ID:", resolved_user_id)

        result = run_generated_model_code(data, python_code)

        return {
            "success": True,
            "data": result if result is not None else [],
            "total_count": len(result) if isinstance(result, list) else 1,
            "display_type": "model_query_result"
        }

    except Exception as e:
        return {"success": False, "error": str(e)}


def download_model_library_model_tool(
    access_token: str,
    user_id: str,
    asset: str = None,
    sub_indication: str = None,
    model_type: str = None,
    confirm_download: str = None
):
    if not access_token:
        return {"success": False, "error": "Access token missing"}

    if not user_id:
        return {"success": False, "error": "User ID missing"}

    if not asset:
        return {"success": False, "error": "Asset is required"}

    if not sub_indication:
        return {"success": False, "error": "Sub-indication is required"}

    if not model_type:
        return {"success": False, "error": "Model type is required"}

    normalized_model_type = normalize_model_download_type(model_type)

    confirmation = normalize_text(confirm_download)
    if confirmation in ["no", "n", "cancel"]:
        return {
            "success": True,
            "data": {
                "asset": asset,
                "sub_indication": sub_indication,
                "model_type": model_type,
                "confirmed": False
            },
            "display_type": "model_download_cancelled"
        }

    if confirmation not in ["yes", "y", "confirm"]:
        return {"success": False, "error": "Download confirmation is required"}

    try:
        print("MODEL DOWNLOAD REQUEST ASSET:", asset)
        print("MODEL DOWNLOAD REQUEST SUB INDICATION:", sub_indication)
        print("MODEL DOWNLOAD REQUEST MODEL TYPE:", normalized_model_type)
        print("MODEL DOWNLOAD CONFIRMATION:", confirmation)
        print("MODEL DOWNLOAD REQUEST USER ID:", user_id)

        resolved_user_id = resolve_model_library_user_id(access_token, user_id)
        if not resolved_user_id:
            return {"success": False, "error": "Could not resolve a valid user ID for model download."}

        print("MODEL DOWNLOAD RESOLVED USER ID:", resolved_user_id)

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }

        fetch_payload = {
            "user_id": resolved_user_id,
            "operation": "FETCH_MODELS"
        }

        fetch_response = requests.post(
            MODEL_LIBRARY_API_URL,
            headers=headers,
            json=fetch_payload,
            timeout=60
        )

        print("MODEL DOWNLOAD FETCH STATUS:", fetch_response.status_code)

        if fetch_response.status_code != 200:
            return {"success": False, "error": fetch_response.text}

        fetch_response_payload = fetch_response.json()
        print(
            "MODEL DOWNLOAD FETCH RESPONSE KEYS:",
            list(fetch_response_payload.keys()) if isinstance(fetch_response_payload, dict) else type(fetch_response_payload).__name__
        )

        models = fetch_response_payload.get("models", [])
        print("MODEL DOWNLOAD MODEL COUNT:", len(models))

        if models:
            print("MODEL DOWNLOAD FIRST MODEL KEYS:", list(models[0].keys()))
            print(
                "MODEL DOWNLOAD FIRST 5 CANDIDATES:",
                [shape_model_download_debug_candidate(model) for model in models[:5]]
            )

        matched_models = find_matching_model_library_rows_for_download(
            models,
            asset=asset,
            sub_indication=sub_indication,
            model_type=normalized_model_type
        )
        print("MODEL DOWNLOAD MATCHED MODEL COUNT:", len(matched_models))

        if matched_models:
            print(
                "MODEL DOWNLOAD MATCHED MODELS:",
                [shape_model_download_debug_candidate(model) for model in matched_models[:5]]
            )

        if not matched_models:
            return {
                "success": True,
                "data": [],
                "display_type": "model_download_ready"
            }

        if len(matched_models) > 1:
            return {
                "success": True,
                "data": [shape_model_download_candidate(model) for model in matched_models[:5]],
                "total_count": len(matched_models),
                "display_type": "model_download_candidates"
            }

        matched_model = matched_models[0]
        model_uuid = matched_model.get("model_uuid") or matched_model.get("model_id")

        download_payload = {
            "user_id": resolved_user_id,
            "operation": "GENERATE_DOWNLOAD_URL",
            "model_uuid": model_uuid
        }

        download_response = requests.post(
            MODEL_LIBRARY_API_URL,
            headers=headers,
            json=download_payload,
            timeout=60
        )

        print("MODEL DOWNLOAD URL STATUS:", download_response.status_code)

        if download_response.status_code != 200:
            return {"success": False, "error": download_response.text}

        download_response_payload = download_response.json()
        print(
            "MODEL DOWNLOAD URL RESPONSE KEYS:",
            list(download_response_payload.keys()) if isinstance(download_response_payload, dict) else type(download_response_payload).__name__
        )

        download_url = (
            download_response_payload.get("download_url")
            or download_response_payload.get("url")
            or download_response_payload.get("presigned_url")
        )

        if not download_url:
            return {"success": False, "error": "Download URL was not returned by the API."}

        model_payload = {
            "model_name": matched_model.get("model_name") or "",
            "model_uuid": model_uuid,
            "download_url": download_url,
            "download_filename": build_model_download_filename(matched_model, download_url),
            "file_name": matched_model.get("file_name") or "",
            "asset": matched_model.get("asset") or "",
            "sub_indication": matched_model.get("sub_indication") or matched_model.get("indication") or "",
            "model_type": matched_model.get("model_type") or ""
        }

        return {
            "success": True,
            "data": model_payload,
            "display_type": "model_download_ready"
        }

    except Exception as e:
        return {"success": False, "error": str(e)}
