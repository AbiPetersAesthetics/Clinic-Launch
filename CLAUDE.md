# Clinic-Launch (ALFRED)

## ANS access (owner, 15 Dec 2026)

Every chat and scheduled task uses the ANS connector (custom MCP "Ans-mcp") for anything in
Aesthetic Nurse Software, not Chrome. Chrome only if the connector is unavailable, and say so.
Full access, changes save straight away when David orders them. Prescriptions are never touched.
The connector's code lives in `services/ans-mcp` (README for set-up, redeploy and switch-off).

## Treatment plan app access (owner, 15 Dec 2026)

The plan app is reached through the Plans connector (custom MCP "Plans"), not Chrome. Chrome only
if the connector is unavailable, and say so. No deleting through it, and it never emails a patient.
Code, set-up, rotate and switch-off: `services/plans-mcp` (README).

British English. No em dashes or en dashes.
