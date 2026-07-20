# Vendor Management Policy (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual

## Policy
1. A vendor register is maintained (TODO-location) listing every third party,
   the data it accesses, its criticality, and its compliance posture
   (SOC 2 report / ISO 27001 cert / DPA on file).
2. Before adopting a vendor that will touch Restricted or Confidential data:
   - review its security documentation (SOC 2 report or equivalent),
   - sign a DPA if it processes personal data,
   - record the assessment in the register.
3. Vendors handling Restricted data are re-reviewed annually.
4. Offboarded vendors: access revoked, data return/deletion confirmed.

## Vendor register (starter)
| Vendor | Purpose | Data accessed | SOC 2 / ISO? | DPA? | Last review |
|---|---|---|---|---|---|
| GitHub | Source control | Code, internal docs | ✅ SOC 2 | TODO | TODO |
| TODO (hosting) | Production infra | Customer data | | | |
| TODO (email) | Business email | Confidential comms | | | |
