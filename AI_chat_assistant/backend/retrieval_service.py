import json
import sqlite3

import numpy as np
import sqlite_vec

from config import DB_PATH, TOP_K_TOOLS
from embedding_services import create_embedding


def get_db_connection():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.enable_load_extension(False)
    return db


def retrieve_top_k_tools(user_query: str, top_k: int = TOP_K_TOOLS):
    db = get_db_connection()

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

    results = []
    for row in rows:
        results.append({
            "id": row["id"],
            "tool_name": row["tool_name"],
            "description": row["description"],
            "parameters": json.loads(row["parameters"]),
            "tags": json.loads(row["tags"]),
            "embedding_text": row["embedding_text"],
            "distance": float(row["distance"])
        })

    db.close()
    return results