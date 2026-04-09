from user_tools import (
    get_users_tool,
    get_recent_activity_tool,
    get_favourites_tool,
    get_user_access_assets_tool,
    get_known_access_catalog_tool,
    get_users_by_asset_access_tool,
    get_users_by_feature_access_tool,
    check_user_specific_access_tool,
    query_cycle_scenarios_tool,
    query_model_library_tool,
    download_model_library_model_tool
)

def execute_tool(selected_tool: str, params: dict, access_token: str):
    if selected_tool == "get_users":
        target_name = params.get("target_user") or params.get("name")
        return get_users_tool(access_token, target_name)

    elif selected_tool == "get_recent_activity":
        email = params.get("email")
        return get_recent_activity_tool(access_token, email)

    elif selected_tool == "get_favourites":
        email = params.get("email")
        return get_favourites_tool(access_token, email)

    elif selected_tool == "get_user_access":
        target_name = params.get("target_user") or params.get("name")
        access_level = params.get("access_level")
        return get_user_access_assets_tool(access_token, target_name, access_level)

    elif selected_tool == "get_known_access_catalog":
        return get_known_access_catalog_tool(access_token)

    elif selected_tool == "get_users_by_asset_access":
        asset_name = params.get("asset_name")
        return get_users_by_asset_access_tool(access_token, asset_name)

    elif selected_tool == "get_users_by_feature_access":
        feature_name = params.get("feature_name")
        return get_users_by_feature_access_tool(access_token, feature_name)
    
    elif selected_tool == "check_user_specific_access":
        return check_user_specific_access_tool(
            access_token=access_token,
            name=params.get("name"),
            access_type=params.get("access_type"),
            access_name=params.get("access_name")
        )
    elif selected_tool == "query_cycle_scenarios":
        user_query = params.get("user_query")
        email = params.get("email")
        python_code = params.get("python_code")
        output_mode = params.get("output_mode")
        return query_cycle_scenarios_tool(
            access_token=access_token,
            email=email,
            user_query=user_query,
            python_code=python_code,
            output_mode=output_mode
        )
    elif selected_tool == "query_model_library":
        user_query = params.get("user_query")
        user_id = params.get("user_id")
        python_code = params.get("python_code")
        output_mode = params.get("output_mode")

        return query_model_library_tool(
            access_token=access_token,
            user_id=user_id,
            user_query=user_query,
            python_code=python_code,
            output_mode=output_mode
        )
    elif selected_tool == "download_model_library_model":
        return download_model_library_model_tool(
            access_token=access_token,
            user_id=params.get("user_id"),
            asset=params.get("asset"),
            sub_indication=params.get("sub_indication"),
            model_type=params.get("model_type"),
            confirm_download=params.get("confirm_download")
        )
    return {
        "success": False,
        "error": f"Unknown or unimplemented tool: {selected_tool}"
    }
