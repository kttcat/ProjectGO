# social_crafting_v1 — conversion profile proposal (provisional)

Status: proposal only. This profile is not registered in the-seed yet;
registration is the maintainer's decision (asked in registration PR #3).
Until registered, cross-world conversion does not run.

## Inbound (other world → Townplace)
- Avatar identity and display name carry over.
- Skill proficiency scales by preserve_skill_proficiency_ratio 0.85,
  capped at skill_proficiency_cap 1000.
- World-exclusive items are stripped (strip_world_exclusive_items: true);
  generic materials convert at face value into settlement_tokens.
- Combat stats do not convert: Townplace ruleset is social_crafting,
  magic none, permadeath none. Inbound combat levels map to reputation
  tiers only, provisional mapping table to be agreed with maintainer.

## Outbound (Townplace → other world)
- settlement_tokens convert out at the receiving world's rate; unspent
  balance stays in Townplace, no forced liquidation.
- Crafted items carry provenance (maker, city pack, licence) so
  CC-BY-SA attribution survives the move.

## Currency
settlement_tokens: provisional name. Earned by settlement building,
crafting and city-pack contribution; spent on plots, materials and
system modules. No real-money purchase path declared.

## Open questions for maintainer
1. Register social_crafting_v1, or fold into an existing profile?
2. Reputation-tier mapping for inbound combat levels acceptable?
3. Currency name final, or rename to match ecosystem convention?

## Player framing

Inbound avatars arrive as outsiders and witnesses (see player.md): identity carries over, combat power does not convert into settlement standing, witness log starts empty. Outbound, witness log and world flags stay local; only the Nexus packet subset travels.
