# Change Management Policy (DRAFT)

**Status:** Draft — pending formal adoption · **Owner:** TODO · **Review cycle:** Annual

## Policy
1. All production code changes go through a pull request; direct pushes to the
   default branch are blocked by branch protection.
2. Every PR requires at least one review by someone other than the author
   (solo-developer exception: automated checks must pass and the change is
   documented — record this as a compensating control).
3. CI (tests, lint, dependency/security scanning) must pass before merge.
4. Deploys are automated from merged commits, so every production change is
   traceable to a commit, author, and approval.
5. Emergency changes may bypass review only with approval from TODO, and must
   be retroactively reviewed within 2 business days.
6. Infrastructure changes follow the same PR flow (infrastructure-as-code) or
   are recorded in the change log: TODO-location.
