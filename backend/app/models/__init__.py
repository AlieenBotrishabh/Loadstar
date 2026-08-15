"""Pydantic request and response schemas.

These are the contract between the API and the frontend. They exist for three
reasons: FastAPI turns them into the OpenAPI docs at /docs, they fail loudly on
a bad request instead of passing nonsense into a query, and they keep the shape
the browser receives stable even if a Cypher RETURN clause is reordered.
"""
