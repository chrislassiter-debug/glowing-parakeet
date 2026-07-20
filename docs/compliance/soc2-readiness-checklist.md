# SOC 2 Readiness Checklist

Gap checklist mapped to the AICPA Trust Services Criteria (2017, revised 2022).
Check items off only when the control is **actually operating**, with evidence.
Status legend: ⬜ not started · 🟡 in progress · ✅ operating with evidence

## CC1 — Control environment
- ⬜ Security policies formally adopted, with named owners and annual review (see `docs/policies/`)
- ⬜ Security responsibilities assigned (who is accountable for security?)
- ⬜ Background checks / screening process for new hires
- ⬜ Security awareness training at onboarding and annually

## CC2 — Communication & information
- ⬜ Policies communicated to all staff (acknowledgment tracked)
- ⬜ Customer-facing security page / trust center
- ⬜ Internal channel for reporting security concerns

## CC3 — Risk assessment
- ⬜ Annual risk assessment performed and documented
- ⬜ Vendor/third-party risk review process (list all vendors + data they access)
- ⬜ Fraud risk considered (abuse of access, insider risk)

## CC4 — Monitoring
- ⬜ Centralized logging for production systems
- ⬜ Alerting on security-relevant events (auth failures, config changes)
- ⬜ Periodic control review (internal audit or automated platform checks)

## CC5 — Control activities
- ⬜ Controls mapped to risks from CC3
- ⬜ Segregation of duties where team size allows (or documented compensating controls)

## CC6 — Logical & physical access
- ⬜ SSO / centralized identity for all production and SaaS tools
- ⬜ MFA enforced everywhere (Git hosting, cloud console, email)
- ⬜ Role-based access; least privilege documented
- ⬜ Quarterly access reviews with recorded results
- ⬜ Offboarding checklist — access revoked within 24h of departure
- ⬜ Encryption at rest (managed DB encryption) and in transit (TLS 1.2+)
- ⬜ Secrets in a secret manager — never in code or env files committed to git
- ⬜ Company laptops: disk encryption + screen lock enforced (MDM if feasible)

## CC7 — System operations
- ⬜ Vulnerability scanning (dependency scanning enabled on this repo: Dependabot/Renovate)
- ⬜ Incident response plan adopted and tested (tabletop at least annually)
- ⬜ Incident log maintained (even "no incidents" needs a record)
- ⬜ Backups configured, encrypted, and **restore-tested** at least annually

## CC8 — Change management
- ⬜ All production changes via pull request with review (branch protection on `main`)
- ⬜ CI runs tests/lint before merge
- ⬜ Production deploys traceable to commits (who/what/when)

## CC9 — Risk mitigation
- ⬜ Vendor contracts / DPAs on file for processors handling customer data
- ⬜ Cyber insurance evaluated

## A1 — Availability (if in scope)
- ⬜ Uptime monitoring + status page
- ⬜ Capacity planning / autoscaling documented
- ⬜ Disaster recovery plan with RTO/RPO targets, tested annually

## C1 — Confidentiality (if in scope)
- ⬜ Data classification policy (what's confidential, how it's handled)
- ⬜ Data retention and secure disposal procedures

## Path to the report
1. Close the gaps above (a compliance automation platform accelerates evidence collection).
2. Optional but recommended: readiness assessment / gap audit.
3. Engage a licensed CPA firm for a Type I examination, then run a 3–12 month
   Type II observation window.
