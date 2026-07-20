# Data Classification & Retention Policy (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual

## Classification levels
| Level | Examples | Handling |
|---|---|---|
| **Restricted** | Customer personal data, credentials, secrets | Encrypted at rest & in transit; access logged; least privilege; never in dev/test environments |
| **Confidential** | Internal business data, contracts, non-public metrics | Access limited to staff with a need; not shared externally without approval |
| **Internal** | Internal docs, runbooks | Staff-only by default |
| **Public** | Marketing site, published docs | No restrictions |

## Retention
- Customer data: retained while the account is active; deleted within TODO days
  of account closure or verified deletion request.
- Logs: TODO days (long enough for incident investigation, short enough to
  minimize data held; 90–365 days is typical).
- Backups: retained TODO days; deletion requests propagate as backups expire.

## Disposal
- Data past retention is deleted via automated jobs where possible.
- Decommissioned devices are wiped (full-disk-encrypted devices: key destruction suffices).
