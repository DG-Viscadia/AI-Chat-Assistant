import requests

PORTAL_API_BASE_URL = "https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default"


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