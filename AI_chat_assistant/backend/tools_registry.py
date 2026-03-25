TOOLS = [
    {
        "tool_name": "get_cycles",
        "description": "Fetch all forecast cycles",
        "parameters": ["cycle name"],
        "tags": ["cycles", "forecast cycles", "cycle list", "show cycles"]
    },
    {
        "tool_name": "get_archived_cycles",
        "description": "Fetch archived forecast cycles",
        "parameters": ["cycle name"],
        "tags": ["archived cycles", "archive", "old cycles", "past cycles"]
    },
    {
        "tool_name": "get_favourites",
        "description": "Fetch favorite reports or views for a user",
        "parameters": ["email"],
        "tags": ["favourites", "favorites","favorite reports"]
    },
    {
        "tool_name": "get_recent_activity",
        "description": "Fetch recent activity feed for a user",
        "parameters": ["email"],
        "tags": ["recent activity", "activity", "latest activity", "dashboard activity"]
    },
    {
        "tool_name": "create_user",
        "description": "Create a new user in the system",
        "parameters": ["name", "email", "role"],
        "tags": ["add user", "create user", "new user", "user creation"]
    },
    {
        "tool_name": "get_users",
        "description": "Fetch user details or list all users",
        "parameters": ["name"],
        "tags": ["view users", "user details", "list users", "show users"]
    },
    {
        "tool_name": "delete_user",
        "description": "Delete a user from the system",
        "parameters": ["name"],
        "tags": ["delete user", "remove user", "drop user"]
    }
]
