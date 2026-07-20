# Incident Response Plan (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual (with at least one tabletop exercise)

## Definitions
A **security incident** is any event that compromises, or credibly threatens,
the confidentiality, integrity, or availability of Aiuto systems or data —
e.g. leaked credentials, unauthorized access, malware, data exposure.

## Roles
- **Incident Commander (IC):** TODO (backup: TODO) — coordinates response, owns communication.
- All staff: report suspected incidents immediately to TODO-channel/email.

## Process
1. **Detect & report** — anyone who suspects an incident reports it immediately. No blame for false alarms.
2. **Triage** — IC assesses severity:
   - SEV1: customer data exposure or production compromise
   - SEV2: credible threat, no confirmed exposure
   - SEV3: minor, contained
3. **Contain** — revoke credentials, isolate systems, block access as needed. Preserve logs/evidence before destroying anything.
4. **Eradicate & recover** — remove the cause, restore from known-good state, verify.
5. **Notify** — assess legal notification duties (e.g. GDPR: supervisory authority within 72h where required; contractual duties to customers). Legal counsel: TODO.
6. **Post-mortem** — blameless write-up within 5 business days: timeline, root cause, corrective actions with owners and due dates.

## Records
Every incident (including SEV3 and near-misses) is logged in the incident
register: TODO-location.
