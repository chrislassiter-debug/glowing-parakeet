# Access Control Policy (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual

## Provisioning
- Access is requested and approved before being granted; approvals are recorded.
- Default access for a new hire is defined per role (role matrix: TODO).
- Administrative/production access requires explicit approval by TODO.

## Authentication
- SSO via the company identity provider wherever supported.
- MFA mandatory for all accounts that can reach production systems or customer data.
- Shared accounts are prohibited; where a vendor forces one, credentials live in
  the password manager and use is logged.

## Reviews
- Quarterly access reviews of production systems, cloud console, and source
  control; results and remediations are recorded.

## Offboarding
- All access revoked within 24 hours of departure, using the offboarding
  checklist (identity provider, cloud, source control, email, SaaS tools).

## Production access
- Production data access is limited to those who need it for operations or
  support, is logged, and is never used for testing or development.
