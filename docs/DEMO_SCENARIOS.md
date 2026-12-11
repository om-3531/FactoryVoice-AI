# Synthetic demonstration scenarios

Use a freshly initialized database. Seed inserts do not overwrite existing records, so an older seeded database retains its earlier data. All records and documents are synthetic and are not industrial safety guidance.

1. Recurring motor: canonical ID `m1` (display name `Demo motor 1`) has historical overheating and vibration, open incident `i1`, and work order `wo1`. A worker can submit a new `m1` incident with symptoms `overheating vibration`; a supervisor can retrieve deterministic duplicate candidates.
2. Conveyor: `m2` (display name `Demo conveyor 2`) has belt-noise history and no seeded incident. A report can be created and a supervisor can propose an action. No automated agent proposal exists yet.
3. Ambiguous: “machine is making noise” does not identify a machine. The existing incident API requires a valid machine ID; a conversational clarification agent is not yet implemented.
