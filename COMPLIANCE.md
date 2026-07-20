# Aiuto — Compliance Status & Roadmap

> **Current status: NOT audited / NOT certified.**
> Aiuto has not undergone a SOC 2 examination, ISO 27001 certification audit,
> or any other third-party compliance attestation. This document tracks our
> honest current state and the path to readiness. Nothing in this repository
> constitutes a compliance claim.

_Last updated: 2026-07-20_

## Status summary

| Standard | Applies to us? | Status | What it actually requires |
|---|---|---|---|
| SOC 2 (Type I / II) | Yes — B2B SaaS buyers expect it | ❌ Not started | Independent CPA-firm audit of controls against the AICPA Trust Services Criteria. Type II observes controls operating over 3–12 months. |
| ISO/IEC 27001 | Optional — common for EU/enterprise deals | ❌ Not started | Certification audit of an operating ISMS by an accredited body, plus surveillance audits. |
| GDPR | Yes, if we have EU users/customers | ❌ Not assessed | Lawful basis for processing, DPAs with processors, data-subject rights handling, breach notification. Legal obligation — no certificate exists. |
| CCPA/CPRA | Yes, if we meet California thresholds | ❌ Not assessed | Privacy notice, opt-out rights, data inventory. |
| HIPAA | Only if we handle US health data (PHI) | ⬜ Likely N/A | BAAs, safeguards for PHI. Confirm we never touch PHI; document that determination. |
| PCI DSS | Only if we touch cardholder data | ⬜ Likely N/A | Use a payment processor (Stripe etc.) so card data never hits our systems; then only SAQ A applies. |

## Why files alone don't make us compliant

Compliance = **written policies** + **controls actually operating** + (for SOC 2 /
ISO 27001) **independent audit evidence**. This repo can hold the first part and
point to evidence for the second; the third requires engaging an audit firm.

## SOC 2 roadmap

1. **Scope** — decide Trust Services Criteria: Security (mandatory) + likely
   Availability and Confidentiality. Type I first, then Type II.
2. **Adopt policies** — see [`docs/policies/`](docs/policies/). All are DRAFTS
   until formally approved by leadership with an owner and review date.
3. **Implement controls** — work the gap checklist:
   [`docs/compliance/soc2-readiness-checklist.md`](docs/compliance/soc2-readiness-checklist.md).
4. **Collect evidence** — access reviews, change management via PRs, logging,
   vendor reviews. A compliance automation platform (Vanta, Drata, Secureframe,
   Oneleaf, etc.) can automate most evidence collection.
5. **Engage an auditor** — a licensed CPA firm performs the examination and
   issues the report. Budget roughly 3–6 months from start to a Type I report.

## Repository contents

- [`SECURITY.md`](SECURITY.md) — vulnerability disclosure policy
- [`docs/compliance/soc2-readiness-checklist.md`](docs/compliance/soc2-readiness-checklist.md) — gap checklist mapped to Trust Services Criteria
- [`docs/compliance/gdpr-readiness-checklist.md`](docs/compliance/gdpr-readiness-checklist.md) — GDPR obligations checklist
- [`docs/policies/`](docs/policies/) — draft security policy set (require formal adoption)
