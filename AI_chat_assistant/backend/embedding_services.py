import numpy as np
from sentence_transformers import SentenceTransformer
from config import EMBEDDING_MODEL_NAME

_model = None


def get_embedding_model():
    global _model
    if _model is None:
        _model = SentenceTransformer(EMBEDDING_MODEL_NAME)
    return _model


def build_tool_embedding_text(tool: dict) -> str:
    params = ", ".join(tool.get("parameters", [])) if tool.get("parameters") else "None"
    tags = ", ".join(tool.get("tags", [])) if tool.get("tags") else "None"
    instructions = tool.get("tool_instructions", []) or []
    examples = tool.get("tool_examples", []) or []

    instruction_text = " | ".join(instructions[:8]) if instructions else "None"
    example_queries = " | ".join([
        example.get("query", "")
        for example in examples[:5]
        if example.get("query")
    ]) if examples else "None"

    return (
        f"Tool Name: {tool['tool_name']}\n"
        f"Description: {tool['description']}\n"
        f"Parameters: {params}\n"
        f"Tags: {tags}\n"
        f"Instructions: {instruction_text}\n"
        f"Example Queries: {example_queries}"
    )


def create_embedding(text: str) -> np.ndarray:
    model = get_embedding_model()
    embedding = model.encode(text, normalize_embeddings=True)
    return np.asarray(embedding, dtype=np.float32)
