import json
import sqlite3

import sqlite_vec

from config import DB_PATH, EMBEDDING_DIM
from tools_registry import TOOLS
from embedding_services import build_tool_embedding_text, create_embedding


def get_db_connection():
    db = sqlite3.connect(DB_PATH)
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.enable_load_extension(False)
    return db


def create_tables(db: sqlite3.Connection):
    db.execute("""
        CREATE TABLE IF NOT EXISTS tools (
            id INTEGER PRIMARY KEY,
            tool_name TEXT UNIQUE NOT NULL,
            description TEXT NOT NULL,
            parameters TEXT NOT NULL,
            tags TEXT NOT NULL,
            embedding_text TEXT NOT NULL
        )
    """)

    db.execute(f"""
        CREATE VIRTUAL TABLE IF NOT EXISTS tool_embeddings
        USING vec0(
            embedding float[{EMBEDDING_DIM}]
        )
    """)

    db.commit()


def clear_existing_data(db: sqlite3.Connection):
    db.execute("DELETE FROM tools")
    db.execute("DELETE FROM tool_embeddings")
    db.commit()


def index_tools():
    db = get_db_connection()
    create_tables(db)
    clear_existing_data(db)

    for idx, tool in enumerate(TOOLS, start=1):
        embedding_text = build_tool_embedding_text(tool)
        embedding = create_embedding(embedding_text)

        db.execute(
            """
            INSERT INTO tools (id, tool_name, description, parameters, tags, embedding_text)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                idx,
                tool["tool_name"],
                tool["description"],
                json.dumps(tool.get("parameters", [])),
                json.dumps(tool.get("tags", [])),
                embedding_text,
            )
        )

        db.execute(
            """
            INSERT INTO tool_embeddings (rowid, embedding)
            VALUES (?, ?)
            """,
            (idx, embedding)
        )

    db.commit()
    db.close()
    print(f"Indexed {len(TOOLS)} tools into {DB_PATH}")


if __name__ == "__main__":
    index_tools()