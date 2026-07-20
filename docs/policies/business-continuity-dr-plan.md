# Business Continuity & Disaster Recovery Plan (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual (with a restore test at least annually)

## Objectives
- **RTO (recovery time objective):** TODO hours — how long until service is restored.
- **RPO (recovery point objective):** TODO hours — maximum acceptable data loss.

## Backups
- Production databases: automated backups every TODO hours, encrypted, stored in
  a separate region/account from production.
- Backup restores are **tested at least annually**, and the test is documented
  (an untested backup is not a control).

## Disaster scenarios & response
| Scenario | Response |
|---|---|
| Region/provider outage | Restore from backup to alternate region (runbook: TODO) |
| Data corruption/deletion | Point-in-time restore; verify integrity before switching traffic |
| Loss of key personnel | Credentials in shared password manager; runbooks in TODO-location; no single person is the only one with production access |
| Ransomware / account compromise | Follow Incident Response Plan; restore from offline/immutable backups |

## Communication
- Status page / customer communication owner: TODO.
- Internal coordination channel: TODO.
