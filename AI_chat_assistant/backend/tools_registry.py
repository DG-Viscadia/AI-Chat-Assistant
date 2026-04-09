TOOLS = [
    {
        "tool_name": "get_favourites",
        "description": "Fetch favorite reports or views for a user",
        "parameters": [],
        "tags": ["favourites", "favorites", "favorite reports", "my favourites"],
        "tool_instructions": [
            "Use this tool when the user asks for favourites or favorite items.",
            "This tool does not require the LLM to ask for any parameter.",
            "If the user mentions 'my favourites' or 'my favorite reports', this tool is usually enough.",
            "Do not ask for email in follow-up because the system can inject the logged-in user email during execution."
        ],
        "tool_examples": [
            {
                "query": "show my favourites",
                "output": {
                    "selected_tool": "get_favourites",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {}
                }
            }
        ]
    },
    {
        "tool_name": "get_recent_activity",
        "description": "Fetch recent activity feed for a user",
        "parameters": [],
        "tags": ["recent activity", "activity", "latest activity", "dashboard activity"],
        "tool_instructions": [
            "Use this tool when the user asks for recent activity, latest activity, or dashboard activity.",
            "This tool does not require the LLM to ask for any parameter.",
            "If the user says 'my recent activity', this tool is enough.",
            "Do not ask for email in follow-up because the system can inject the logged-in user email during execution."
        ],
        "tool_examples": [
            {
                "query": "show my recent activity",
                "output": {
                    "selected_tool": "get_recent_activity",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {}
                }
            }
        ]
    },
    {
        "tool_name": "get_users",
        "description": "Fetch user details or list all users",
        "parameters": ["name"],
        "tags": ["view users", "user details", "list users", "show users"],
        "tool_instructions": [
            "Use this tool when the user wants user details or the user list.",
            "If the user says all users, list users, everyone, or show users, no filter is required.",
            "If a specific person name is mentioned, extract it as 'name'.",
            "If the user asks for a single user's info or details but does not specify who, set enough_information to false and ask which user they mean.",
            "Do not ask for name when the user clearly wants the full list."
        ],
        "tool_examples": [
            {
                "query": "get all users",
                "output": {
                    "selected_tool": "get_users",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {}
                }
            },
            {
                "query": "get Rahul Mittal's info",
                "output": {
                    "selected_tool": "get_users",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "name": "Rahul Mittal"
                    }
                }
            },
            {
                "query": "i want to get the user info",
                "output": {
                    "selected_tool": "get_users",
                    "enough_information": False,
                    "missing_parameters": ["name"],
                    "follow_up_questions": [
                        {
                            "parameter": "name",
                            "question": "Which user's info do you want to see?"
                        }
                    ],
                    "extracted_parameters": {}
                }
            }
        ]
    },
    {
        "tool_name": "get_user_access",
        "description": "Fetch asset-level access, feature-level access, or both for a specific user",
        "parameters": ["name", "access_level"],
        "tags": ["user access", "asset access", "feature access", "permissions", "access management"],
        "tool_instructions": [
            "Use this tool when the user asks what access a specific user has.",
            "This is a forward access lookup: user first, then access details.",
            "Extract 'name' if a person is mentioned.",
            "Extract 'access_level' as exactly one of: asset, feature, both.",
            "If the user asks for access but does not make access level clear, set enough_information to false.",
            "If access_level is unclear, ask: Do you want asset-level access, feature-level access, or both?",
            "Do not use this tool for reverse lookup questions like 'Who has access to Datroway?' or 'Who can use Model Builder?'. Those should go to reverse access tools instead."
        ],
        "tool_examples": [
            {
                "query": "check Rahul's access",
                "output": {
                    "selected_tool": "get_user_access",
                    "enough_information": False,
                    "missing_parameters": ["access_level"],
                    "follow_up_questions": [
                        {
                            "parameter": "access_level",
                            "question": "Do you want asset-level access, feature-level access, or both?"
                        }
                    ],
                    "extracted_parameters": {
                        "name": "Rahul"
                    }
                }
            },
            {
                "query": "show feature access for Rahul Mittal",
                "output": {
                    "selected_tool": "get_user_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "name": "Rahul Mittal",
                        "access_level": "feature"
                    }
                }
            }
        ]
    },
    {
        "tool_name": "get_known_access_catalog",
        "description": "Fetch the catalog of all known asset names and feature names from access management data",
        "parameters": [],
        "tags": ["access catalog", "known assets", "known features", "asset list", "feature list"],
        "tool_instructions": [
            "Use this tool when the user asks for the list of known assets, known features, or the access catalog.",
            "This tool needs no required parameter.",
            "Do not ask follow-up questions for this tool."
        ],
        "tool_examples": [
            {
                "query": "show me all known assets and features",
                "output": {
                    "selected_tool": "get_known_access_catalog",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {}
                }
            }
        ]
    }
    ,
    {
        "tool_name": "get_users_by_asset_access",
        "description": "Fetch all users who have granted access to a specific asset",
        "parameters": ["asset_name"],
        "tags": [
            "who has access to datroway",
            "who has access to enhertu",
            "who has access to i-dxd",
            "users by asset access",
            "asset reverse lookup"
        ],
        "tool_instructions": [
            "Use this tool for reverse asset access lookup.",
            "This means the user is asking which users have access to a named asset.",
            "Extract 'asset_name' directly from the user query if the asset is mentioned.",
            "Queries like 'Who has access to Datroway?' and 'Who can access Enhertu?' belong here.",
            "Do not ask for asset_name if the asset is already present in the query.",
            "Ask a follow-up only if the asset itself is genuinely missing or unclear.",
            "Do not use this tool for feature names like Knowledge Hub or Model Builder."
        ],
        "tool_examples": [
            {
                "query": "Who has access to Datroway?",
                "output": {
                    "selected_tool": "get_users_by_asset_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "asset_name": "Datroway"
                    }
                }
            }
        ]
    },
    {
        "tool_name": "get_users_by_feature_access",
        "description": "Fetch all users who have granted access to a specific feature",
        "parameters": ["feature_name"],
        "tags": [
            "who has access to knowledge hub",
            "who has access to model builder",
            "who has access to powerpoint storyboards",
            "users by feature access",
            "feature reverse lookup"
        ],
        "tool_instructions": [
            "Use this tool for reverse feature access lookup.",
            "This means the user is asking which users have access to a named feature.",
            "Extract 'feature_name' directly from the user query if the feature is mentioned.",
            "Queries like 'Who has access to Knowledge Hub?' and 'Who can use Model Builder?' belong here.",
            "Do not ask for feature_name if the feature is already present in the query.",
            "Ask a follow-up only if the feature itself is genuinely missing or unclear.",
            "Do not use this tool for asset names like Datroway, Enhertu, or I-DXd."
        ],
        "tool_examples": [
            {
                "query": "Who has access to Knowledge Hub?",
                "output": {
                    "selected_tool": "get_users_by_feature_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "feature_name": "Knowledge Hub"
                    }
                }
            }
        ]
    },
    {
        "tool_name": "check_user_specific_access",
        "description": "Check whether a specific user has access to a specific asset or feature",
        "parameters": ["name", "access_type", "access_name"],
        "tags": [
            "does user have access",
            "check user asset access",
            "check user feature access",
            "does deepit have access to knowledge hub",
            "does user have access to knowledge hub"
        ],
        "tool_instructions": [
            "Use this tool when both a user name and a specific asset or feature are present in the query.",
            "Extract 'name' as the user name.",
            "Extract 'access_type' as either 'asset' or 'feature'.",
            "Extract 'access_name' as the exact asset or feature name being checked.",
            "If the named item is an asset, set access_type to 'asset'.",
            "If the named item is a feature, set access_type to 'feature'.",
            "If the query asks whether a user has access to a named item, prefer this tool over broad get_user_access."
        ],
        "tool_examples": [
            {
                "query": "Does Harshit have access to I-DXd?",
                "output": {
                    "selected_tool": "check_user_specific_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "name": "Harshit",
                        "access_type": "asset",
                        "access_name": "I-DXd"
                    }
                }
            },
            {
                "query": "Does Harshit have access to Locked Dashboards?",
                "output": {
                    "selected_tool": "check_user_specific_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "name": "Harshit",
                        "access_type": "feature",
                        "access_name": "Locked Dashboards"
                    }
                }
            },
            {
                "query": "Does Deepit have access to Knowledge Hub?",
                "output": {
                    "selected_tool": "check_user_specific_access",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "name": "Deepit",
                        "access_type": "feature",
                        "access_name": "Knowledge Hub"
                    }
                }
            }
        ]
    }
    ,
    {
        "tool_name": "query_cycle_scenarios",
        "description": "Answer natural language questions about cycle and scenario data by generating a restricted Python filtering script over the cycle JSON dataset.",
        "parameters": ["user_query"],
        "tags": [
            "cycle management",
            "cycles",
            "scenarios",
            "cycle query",
            "scenario query",
            "cycle data",
            "scenario data",
            "created by",
            "saved by",
            "status",
            "scenario name",
            "asset",
            "sub indication",
            "model type"
        ],
        "tool_instructions": [
            "Use this tool for any natural language question about cycle or scenario data on the Cycles page.",
            "Select this tool when the user asks about cycles, scenarios, cycle names, scenario names, created_by, saved_by, status, asset, sub_indication, model_type, region, start_date, due_date, forecast_last_updated, forecast_id, model_id, asset_id, or gcm_id.",
            "Do not use this tool for portal access, permissions, or entitlement questions such as 'Does Deepit have access to Knowledge Hub?' or 'Who has access to Datroway?'. Those belong to the access tools.",
            "This tool is for both filtering and retrieval. The generated python_code must not stop at filtering rows; it must also shape the final result requested by the user.",
            "The only extracted parameter for this tool is user_query.",
            "Always copy the full original user message into extracted_parameters.user_query exactly as the user wrote it.",
            "Never ask a follow-up question for user_query.",
            "Do not extract separate tool parameters such as created_by, asset, status, cycle_name, scenario_name, or saved_by. Those must be interpreted later from the full user_query inside the generated python_code.",
            "If the user asks a cycle or scenario question and the request is understandable, set enough_information to true.",
            "For this tool, also return query_plan.output_mode and query_plan.python_code.",
            "Before generating python_code, first identify the requested output field or output shape from the user query, then identify the filter conditions, and only then write the final code.",
            "The model must internally derive three things from the query: requested_output, filter_conditions, and output_mode.",
            "requested_output means the exact field, fields, or aggregate the user wants back. filter_conditions means the fields used only to narrow the rows.",
            "The python_code must first apply the filter_conditions on data and then return the requested_output from the filtered rows.",
            "Never treat the requested output field as only another filter. The final result must explicitly return the field or aggregate the user asked for.",
            "The python_code must assign the final answer to a variable named result.",
            "The python_code must use only the variable data and the allowed helper functions: safe_lower, contains_text, parse_date.",
            "The python_code must not use import, open, eval, exec, file access, network access, class definitions, or function definitions.",
            "The variable data is already a fully loaded list of dictionaries. Never fetch rows again and never call any helper to load cycles, scenarios, or database records.",
            "The generated code must be fully self-sufficient and executable as-is using only these runtime names: data, safe_lower, contains_text, parse_date, next, sorted, len, list, set, min, max, sum, any, all.",
            "Never use DataFrame or pandas-style syntax such as data['field'], .apply(...), .str.contains(...), .isin(...), .shape, .iloc, .loc, or .query(...). The runtime data is a Python list of dictionaries.",
            "The query_plan.output_mode must be exactly one of these values: row_list, unique_cycle_names, unique_scenario_names, count, single_value.",
            "Never generate code that calls fetch_cycles, query_cycles, get_cycles, query_database, execute_sql, cursor.execute, requests, pandas, db, session, engine, ORM helpers, SELECT statements, FROM clauses, WHERE clauses, or any external datasource access.",
            "Generate only direct inline Python statements such as filtered = [...] followed by result = .... Do not wrap the logic in helper functions.",
            "Use only exact schema field names from the dataset. Never invent aliases or substitute field names.",
            "Never use creator, creation_date, name, updated_at, cycle_id, scenario_id, or any other alias that is not explicitly present in the schema.",
            "The generated code should use case-insensitive text comparison unless the user explicitly asks for exact matching.",
            "The generated code should use parse_date for date comparisons on fields such as start_date, due_date, and forecast_last_updated.",
            "When comparing dates, always wrap the row field with parse_date as well. Example: parse_date(cycle.get('start_date')) > parse_date('2026-01-01T00:00:00Z'). Never compare a raw date string from the dataset directly with a parsed datetime value.",
            "For generic cycle date filters like after a date, before a date, since a date, or between dates, default to start_date unless the user explicitly asks for due_date or forecast_last_updated.",
            "If the user asks what cycles, which cycles, or cycle names, requested_output is cycle_name. If the user asks what scenarios, which scenarios, or scenario names, requested_output is scenario_name.",
            "If the user asks who created, created by, made by, or made whom, requested_output is created_by. If the user asks who saved, saved by, who updated, or updated by, requested_output is saved_by.",
            "If the user asks for status, requested_output is status. If the user asks for due date, requested_output is due_date. If the user asks for start date or started after or before, requested_output is cycle_name unless the user explicitly asks for the date value itself.",
            "If the user asks how many, count, total, or number of records, requested_output is a count aggregate over the filtered rows.",
            "Brand or asset names such as Enhertu, Datroway, and I-DXd must be matched against the asset field, not scenario_name.",
            "If the query says 'Enhertu scenarios', 'Datroway scenarios', or similar, interpret that as a filter on asset plus a scenario-level result, not as a scenario_name match.",
            "Use scenario_name only when the user explicitly asks for scenario names, gives a specific scenario title, or refers to a scenario or version label.",
            "When the user asks to list matching records, result should contain the matching rows shaped to the fields needed for the answer, not just boolean filter output.",
            "When the user asks for names only, return a deduplicated list of the requested names such as cycle_name, scenario_name, created_by, or saved_by.",
            "When the user asks who created, who saved, who updated, or similar person-based questions, return the relevant people field values from the matched data.",
            "When the user asks who, whom, made by, created by, saved by, updated by, scenario names, cycle names, status, due date, or start date, do not return raw matched rows unless the user explicitly asked to see the rows. Return the requested field values instead.",
            "When the user asks how many or requests totals, result should be a count value, not a row list.",
            "When the user asks for latest, earliest, newest, oldest, first, or last, the code should sort using the most relevant date field and return the requested record or value.",
            "Choose query_plan.output_mode based on user intent: use row_list for matching rows, unique_cycle_names for deduplicated cycle names, unique_scenario_names for deduplicated scenario names, count for totals, and single_value for a single returned value such as one person, one status, one date, or one selected record-derived value.",
            "Understand the dataset schema as one row per cycle or scenario submission record.",
            "The runtime type is: data = list[dict]. Each item in data is one cycle or scenario row.",
            "Typical record schema example: {'gcm_id': '83', 'cycle_name': 'FY26 Plan', 'created_by': 'Rahul Mittal', 'start_date': '2026-02-02T00:00:00.000Z', 'due_date': '2026-03-13T00:00:00.000Z', 'region': 'US', 'asset': 'Datroway', 'sub_indication': 'HER2- HR+ mBC', 'model_type': 'FORECAST', 'status': 'Interim + BI', 'scenario_name': 'Testing - NG', 'forecast_last_updated': '2026-03-16T03:25:10.650Z', 'forecast_id': 'forecast_8449f786-6924-4584-b3ff-97f63964d196', 'saved_by': 'Rishabh Yadav', 'model_id': 'aa029cf5-94b5-4270-8dc3-9069d39266b2', 'asset_id': '2'}.",
            "Use these common query interpretations: 'what cycles are created by Rishabh' means requested_output = cycle_name and filter_conditions include created_by = Rishabh.",
            "Use these common query interpretations: 'who created Pre FY26 Plan' means requested_output = created_by and filter_conditions include cycle_name = Pre FY26 Plan.",
            "Use these common query interpretations: 'what are the scenario names in FY26 Plan' means requested_output = scenario_name and filter_conditions include cycle_name = FY26 Plan.",
            "Use these common query interpretations: 'Show Enhertu scenarios in FY26 Plan' means filter_conditions include asset = Enhertu and cycle_name = FY26 Plan. Do not filter scenario_name by Enhertu.",
            "Use these common query interpretations: 'What are the scenario names for Enhertu in FY26 Plan' means requested_output = scenario_name and filter_conditions include asset = Enhertu and cycle_name = FY26 Plan.",
            "Use these common query interpretations: 'which cycles started after 8/1/2027' means requested_output = cycle_name and filter_conditions include start_date > 2027-08-01.",
            "Use these common query interpretations: 'how many Datroway scenarios are locked' means requested_output = count and filter_conditions include asset = Datroway and status matching locked."
        ],
        "tool_examples": [
            {
                "query": "Pre FY26 Plan cycle was made by whom?",
                "output": {
                    "selected_tool": "query_cycle_scenarios",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "Pre FY26 Plan cycle was made by whom?"
                    },
                    "query_plan": {
                        "output_mode": "single_value",
                        "python_code": "filtered = [cycle for cycle in data if safe_lower(cycle.get('cycle_name')) == safe_lower('Pre FY26 Plan')]\nresult = sorted(list(set([cycle.get('created_by') for cycle in filtered if cycle.get('created_by')])))"
                    }
                }
            },
            {
                "query": "can i get the cycles made by Rishabh Yadav",
                "output": {
                    "selected_tool": "query_cycle_scenarios",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "can i get the cycles made by Rishabh Yadav"
                    },
                    "query_plan": {
                        "output_mode": "unique_cycle_names",
                        "python_code": "filtered = [cycle for cycle in data if safe_lower(cycle.get('created_by')) == safe_lower('Rishabh Yadav')]\nresult = sorted(list(set([cycle.get('cycle_name') for cycle in filtered if cycle.get('cycle_name')])))"
                    }
                }
            },
            {
                "query": "Show Enhertu scenarios in FY26 Plan",
                "output": {
                    "selected_tool": "query_cycle_scenarios",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "Show Enhertu scenarios in FY26 Plan"
                    },
                    "query_plan": {
                        "output_mode": "row_list",
                        "python_code": "filtered = [cycle for cycle in data if contains_text(cycle.get('asset'), 'Enhertu') and contains_text(cycle.get('cycle_name'), 'FY26 Plan')]\nresult = [{'cycle_name': cycle.get('cycle_name'), 'scenario_name': cycle.get('scenario_name'), 'asset': cycle.get('asset'), 'status': cycle.get('status'), 'saved_by': cycle.get('saved_by'), 'forecast_last_updated': cycle.get('forecast_last_updated')} for cycle in filtered]"
                    }
                }
            },
            {
                "query": "What are the scenario names for Enhertu in FY26 Plan",
                "output": {
                    "selected_tool": "query_cycle_scenarios",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "What are the scenario names for Enhertu in FY26 Plan"
                    },
                    "query_plan": {
                        "output_mode": "unique_scenario_names",
                        "python_code": "filtered = [cycle for cycle in data if contains_text(cycle.get('asset'), 'Enhertu') and contains_text(cycle.get('cycle_name'), 'FY26 Plan')]\nresult = sorted(list(set([cycle.get('scenario_name') for cycle in filtered if cycle.get('scenario_name')])))"
                    }
                }
            },
            {
                "query": "How many Datroway scenarios are due after March 1 2026?",
                "output": {
                    "selected_tool": "query_cycle_scenarios",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "How many Datroway scenarios are due after March 1 2026?"
                    },
                    "query_plan": {
                        "output_mode": "count",
                        "python_code": "filtered = [cycle for cycle in data if contains_text(cycle.get('asset'), 'Datroway') and parse_date(cycle.get('due_date')) > parse_date('2026-03-01T00:00:00Z')]\nresult = len(filtered)"
                    }
                }
            }
        ]
    }
    ,
    {
        "tool_name": "download_model_library_model",
        "description": "Generate a download link for a specific model from the Model Library using asset, sub_indication, and model_type after user confirmation",
        "parameters": ["asset", "sub_indication", "model_type", "confirm_download"],
        "tags": [
            "download model",
            "download model library file",
            "download forecast model",
            "get model download url",
            "download excel model",
            "asset indication type download"
        ],
        "tool_instructions": [
            "Use this tool when the user wants to download a specific model or model file from the Model Library page.",
            "The required structured inputs for download are asset, sub_indication, and model_type.",
            "Use sub_indication as the indication field for this tool.",
            "Extract asset, sub_indication, and model_type from the query whenever the user states them clearly, even if they are mentioned in natural language order.",
            "If one or more of asset, sub_indication, or model_type are missing, set enough_information to false and ask follow-up questions for only the missing fields.",
            "Only ask for confirm_download after asset, sub_indication, and model_type are all available.",
            "Ask confirm_download with a yes/no question like: Do you want to download the model with Asset '<asset>', Sub-indication '<sub_indication>', and Type '<model_type>'? Reply yes to confirm or no to cancel.",
            "Set confirm_download only when the user explicitly confirms or declines the download.",
            "Do not use query_model_library for download requests. Download requests belong to this tool.",
            "Do not rely on UI card labels or synthetic labels alone when the user is providing the structured download inputs."
        ],
        "tool_examples": [
            {
                "query": "download the Datroway HER2+ mEC forecast model",
                "output": {
                    "selected_tool": "download_model_library_model",
                    "enough_information": False,
                    "missing_parameters": ["confirm_download"],
                    "follow_up_questions": [
                        {
                            "parameter": "confirm_download",
                            "question": "Do you want to download the model with Asset 'Datroway', Sub-indication 'HER2+ mEC', and Type 'FORECAST'? Reply yes to confirm or no to cancel."
                        }
                    ],
                    "extracted_parameters": {
                        "asset": "Datroway",
                        "sub_indication": "HER2+ mEC",
                        "model_type": "FORECAST"
                    }
                }
            },
            {
                "query": "download a Datroway model for me",
                "output": {
                    "selected_tool": "download_model_library_model",
                    "enough_information": False,
                    "missing_parameters": ["sub_indication", "model_type"],
                    "follow_up_questions": [
                        {
                            "parameter": "sub_indication",
                            "question": "Which sub-indication do you want to download?"
                        },
                        {
                            "parameter": "model_type",
                            "question": "Which model type do you want to download?"
                        }
                    ],
                    "extracted_parameters": {
                        "asset": "Datroway"
                    }
                }
            },
            {
                "query": "yes, download the Datroway HER2+ mEC forecast model",
                "output": {
                    "selected_tool": "download_model_library_model",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "asset": "Datroway",
                        "sub_indication": "HER2+ mEC",
                        "model_type": "FORECAST",
                        "confirm_download": "yes"
                    }
                }
            }
        ]
    }
    ,
    {
        "tool_name": "query_model_library",
        "description": "Answer natural language questions about model library data by generating a restricted Python filtering script over the model library dataset.",
        "parameters": ["user_query"],
        "tags": [
            "model library",
            "models",
            "model query",
            "model search",
            "model filters",
            "model names",
            "model phase",
            "active models",
            "mapped models",
            "forecast library"
        ],
        "tool_instructions": [
            "Use this tool for any natural language question about model library data on the Model Library page.",
            "Do not use this tool when the user wants to download a model or file. Download requests belong to download_model_library_model.",
            "Do not use this tool for portal access, permissions, or entitlement questions about features or assets, even if the query mentions Forecast Library, Model Builder, or another feature name.",
            "The only extracted parameter for this tool is user_query.",
            "Always copy the full original user message into extracted_parameters.user_query exactly as the user wrote it.",
            "Never ask a follow-up question for user_query.",
            "Do not extract separate tool parameters such as asset, region, model_type, model_phase, is_active, or is_mapped. Those must be interpreted later from the full user_query inside the generated python_code.",
            "If the user asks a model-library question and the request is understandable, set enough_information to true.",
            "For this tool, also return query_plan.output_mode and query_plan.python_code.",
            "Before generating python_code, first identify the requested output field or output shape from the user query, then identify the filter conditions, and only then write the final code.",
            "The model must internally derive three things from the query: requested_output, filter_conditions, and output_mode.",
            "requested_output means the exact field, fields, or aggregate the user wants back. filter_conditions means the fields used only to narrow the rows.",
            "The python_code must first apply the filter_conditions on data and then return the requested_output from the filtered rows.",
            "Never treat the requested output field as only another filter. The final result must explicitly return the field or aggregate the user asked for.",
            "The python_code must assign the final answer to a variable named result.",
            "The python_code must use only the variable data and the allowed helper functions: safe_lower, contains_text, parse_date.",
            "The python_code must not use import, open, eval, exec, file access, network access, class definitions, or function definitions.",
            "The variable data is already a fully loaded list of dictionaries. Never fetch rows again and never call any helper to load models, files, or database records.",
            "The runtime type is plain Python: data = list[dict]. It is not a pandas DataFrame.",
            "The generated code must be fully self-sufficient and executable as-is using only these runtime names: data, safe_lower, contains_text, parse_date, next, sorted, len, list, set, min, max, sum, any, all.",
            "Never use DataFrame or pandas-style syntax such as data['field'], .apply(...), .str.contains(...), .isin(...), .shape, .iloc, .loc, or .query(...). The runtime data is a Python list of dictionaries.",
            "The query_plan.output_mode must be exactly one of these values: row_list, unique_values, count, single_value.",
            "Never generate code that calls fetch_models, query_models, get_models, query_database, execute_sql, cursor.execute, requests, pandas, db, session, engine, ORM helpers, SELECT statements, FROM clauses, WHERE clauses, or any external datasource access.",
            "Generate only direct inline Python statements such as filtered = [...] followed by result = .... Do not wrap the logic in helper functions.",
            "Never use DataFrame-style syntax such as .shape, .iloc, .loc, .columns, or .query because data is a list, not a DataFrame.",
            "Use only exact schema field names from the dataset. Never invent aliases or substitute field names.",
            "Never use name, asset_name, phase, created_at, updated_at, or any other alias that is not explicitly present in the schema.",
            "The generated code should use case-insensitive text comparison unless the user explicitly asks for exact matching.",
            "The generated code should use parse_date for date comparisons on upload_date.",
            "When comparing dates, always wrap the row field with parse_date as well. Example: parse_date(model.get('upload_date')) > parse_date('2026-01-01T00:00:00Z'). Never compare a raw date string from the dataset directly with a parsed datetime value.",
            "For generic model-library date filters like after a date, before a date, or uploaded after a date, default to upload_date.",
            "If the user asks what models, which models, or model names, requested_output is model_name.",
            "If the user asks how many, count, total, or number of models, requested_output is a count aggregate over the filtered rows.",
            "For count queries, use len(data) or len(filtered). Never use data.shape[0] or filtered.shape[0].",
            "If the user asks for asset, region, model type, or model phase values, requested_output is that field from the filtered rows.",
            "Brand or asset names such as Enhertu, Datroway, I-DXd, and Forecast Library must be matched against the asset field unless the query explicitly asks for model_name.",
            "Active means is_active equals Yes. Inactive means is_active equals No.",
            "Mapped means is_mapped equals Yes. Unmapped means is_mapped equals No.",
            "Use model_name only when the user explicitly asks for model names or refers to a specific model title.",
            "When the user asks to list matching records, result should contain the matching rows shaped to the fields needed for the answer, not raw rows with every field.",
            "When the user asks for names only, return a deduplicated list of the requested values such as model_name, asset, region, model_type, or model_phase.",
            "When the user asks how many or requests totals, result should be a count value, not a row list.",
            "When the user asks for latest, earliest, newest, oldest, first, or last, the code should sort using upload_date and return the requested record or value.",
            "Choose query_plan.output_mode based on user intent: use row_list for matching rows, unique_values for deduplicated field values such as model_name or asset, count for totals, and single_value for a single returned value such as one phase, one region, or one selected record-derived value.",
            "Understand the dataset schema as one row per model record.",
            "The runtime type is: data = list[dict]. Each item in data is one model row.",
            "Typical record schema example: {'model_id': 'aa029cf5-94b5-4270-8dc3-9069d39266b2', 'model_uuid': 'aa029cf5-94b5-4270-8dc3-9069d39266b2', 'model_name': 'HER2 Breast Forecast', 'asset': 'Enhertu', 'region': 'US', 'indication': 'Breast Cancer', 'sub_indication': 'HER2+ mBC', 'model_type': 'FORECAST', 'model_phase': 'Phase 3', 'upload_date': '2026-02-04T10:15:00.000Z', 'file_name': 'Enhertu_HER2_mBC_Forecast.xlsx', 'is_active': 'Yes', 'is_mapped': 'Yes', 'status': 'Ready'}.",
            "Use these common query interpretations: 'show models for Enhertu' means filter_conditions include asset = Enhertu and output_mode = row_list.",
            "Use these common query interpretations: 'how many active models' means requested_output = count and filter_conditions include is_active = Yes.",
            "Use these common query interpretations: 'list model names in US' means requested_output = model_name and filter_conditions include region = US.",
            "Use these common query interpretations: 'which mapped models were uploaded after January 1 2026' means requested_output = model_name and filter_conditions include is_mapped = Yes and upload_date > 2026-01-01.",
            "Use these common query interpretations: 'show forecast library models' means filter_conditions include asset = Forecast Library or model_type = FORECAST_LIBRARY."
        ],
        "tool_examples": [
            {
                "query": "total number of models in the model library",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "total number of models in the model library"
                    },
                    "query_plan": {
                        "output_mode": "count",
                        "python_code": "result = len(data)"
                    }
                }
            },
            {
                "query": "show models for Enhertu",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "show models for Enhertu"
                    },
                    "query_plan": {
                        "output_mode": "row_list",
                        "python_code": "filtered = [model for model in data if contains_text(model.get('asset'), 'Enhertu')]\nresult = [{'model_name': model.get('model_name'), 'asset': model.get('asset'), 'region': model.get('region'), 'model_type': model.get('model_type'), 'model_phase': model.get('model_phase'), 'upload_date': model.get('upload_date')} for model in filtered]"
                    }
                }
            },
            {
                "query": "how many active models",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "how many active models"
                    },
                    "query_plan": {
                        "output_mode": "count",
                        "python_code": "filtered = [model for model in data if safe_lower(model.get('is_active')) == safe_lower('Yes')]\nresult = len(filtered)"
                    }
                }
            },
            {
                "query": "list model names in US",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "list model names in US"
                    },
                    "query_plan": {
                        "output_mode": "unique_values",
                        "python_code": "filtered = [model for model in data if safe_lower(model.get('region')) == safe_lower('US')]\nresult = sorted(list(set([model.get('model_name') for model in filtered if model.get('model_name')])))"
                    }
                }
            },
            {
                "query": "which mapped models were uploaded after January 1 2026",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "which mapped models were uploaded after January 1 2026"
                    },
                    "query_plan": {
                        "output_mode": "unique_values",
                        "python_code": "filtered = [model for model in data if safe_lower(model.get('is_mapped')) == safe_lower('Yes') and parse_date(model.get('upload_date')) > parse_date('2026-01-01T00:00:00Z')]\nresult = sorted(list(set([model.get('model_name') for model in filtered if model.get('model_name')])))"
                    }
                }
            },
            {
                "query": "show forecast library models",
                "output": {
                    "selected_tool": "query_model_library",
                    "enough_information": True,
                    "missing_parameters": [],
                    "follow_up_questions": [],
                    "extracted_parameters": {
                        "user_query": "show forecast library models"
                    },
                    "query_plan": {
                        "output_mode": "row_list",
                        "python_code": "filtered = [model for model in data if contains_text(model.get('asset'), 'Forecast Library') or safe_lower(model.get('model_type')) == safe_lower('FORECAST_LIBRARY')]\nresult = [{'model_name': model.get('model_name'), 'asset': model.get('asset'), 'model_type': model.get('model_type'), 'model_phase': model.get('model_phase'), 'upload_date': model.get('upload_date')} for model in filtered]"
                    }
                }
            }
        ]
    }
]
