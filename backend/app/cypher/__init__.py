"""Every Cypher statement the application runs, kept together and named.

Two rules hold across this package:

1. **Queries are module-level constants.** They are never assembled at runtime,
   which means the full set of statements the service can issue is enumerable by
   reading four files — and is what the /model page in the UI displays verbatim.

2. **All values arrive as parameters.** There is not one f-string, `.format()` or
   `+` in a query anywhere here. Besides being the only safe way to accept user
   input, it lets the database cache a single execution plan per statement
   instead of recompiling for every distinct origin and destination.

One consequence worth calling out: Cypher does not accept a parameter as the
upper bound of a variable-length pattern, so `-[:LEG*1..4]->` keeps a literal
bound and the caller's hop limit is applied by the parameterised
`length(path) <= $max_hops` predicate. Generating the bound into the string
would have been the easy way to do it and the wrong one.

A second constraint shapes every traversal here: CognoDB does not let you bind
a variable to a variable-length pattern the way Neo4j does. See the note at the
top of `routing.py` for the portable form and why it is used throughout.
"""
