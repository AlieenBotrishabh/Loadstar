"""Service layer.

Routers handle HTTP, services handle meaning. Everything between "a request
arrived" and "here is a typed answer" lives here: choosing query parameters,
running the Cypher, shaping rows into models, and deciding what to say when the
answer is empty. Keeping it out of the routers is what makes these behaviours
testable without an HTTP client and reusable between endpoints — route search,
for instance, is called directly by the disruption comparison endpoint.
"""
