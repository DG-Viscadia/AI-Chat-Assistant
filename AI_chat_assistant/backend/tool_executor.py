from user_tools import get_users_tool


def execute_tool(selected_tool: str, params: dict, access_token: str):
    if selected_tool == "get_users":
        target_name = params.get("target_user") or params.get("name")
        return get_users_tool(access_token, target_name)

    return {
        "success": False,
        "error": f"Unknown or unimplemented tool: {selected_tool}"
    }