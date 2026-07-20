# Information Security Policy (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual

## Purpose
Define how Aiuto protects the confidentiality, integrity, and availability of
company and customer data.

## Scope
All employees, contractors, systems, and data owned or processed by Aiuto.

## Policy
1. **Accountability.** TODO-name is accountable for information security.
   Every policy has a named owner and is reviewed at least annually.
2. **Least privilege.** Access to systems and data is granted only as needed for
   a role and revoked when no longer needed (see Access Control Policy).
3. **Authentication.** MFA is required on all business-critical systems
   (identity provider, cloud console, source control, email).
4. **Encryption.** Customer data is encrypted in transit (TLS 1.2+) and at rest.
5. **Endpoints.** Work devices use full-disk encryption, screen lock, and
   automatic OS updates.
6. **Secrets.** Credentials and API keys live in a secret manager, never in
   source code, tickets, or chat.
7. **Training.** All staff complete security awareness training at onboarding
   and annually thereafter.
8. **Incidents.** Suspected security incidents are reported immediately per the
   Incident Response Plan.
9. **Exceptions.** Any exception to this policy requires written approval from
   the policy owner, with an expiry date.

## Enforcement
Violations may result in disciplinary action up to termination.
