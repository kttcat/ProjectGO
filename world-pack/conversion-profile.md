# social_crafting_v1 — conversion profile (provisional)

Status: registered in the-seed as a provisional profile
(seed/profiles/social_crafting_v1.yaml, status: provisional; merged
2026-12-16). `status` is only a label: no conversion step depends on
it, so a world that loads this profile already converts with it.

## Inbound (other world → Townplace)
- Avatar identity and display name carry over.
- Skill proficiency scales by preserve_skill_proficiency_ratio 0.85,
  capped at skill_proficiency_cap 1000.
- Currency, materials and world-exclusive items stay in the origin
  world. The Nexus packet carries none of them, only a reference to
  where they are kept, so nothing turns into settlement_tokens.
- Combat skills do not convert: Townplace ruleset is social_crafting,
  magic none, permadeath none. Rule only, not enforced yet: at the-seed
  aab5a89 the profile suspends magic alone, so the 11 melee, defense
  and ranged domains still arrive active at 0.85. Decided 2027-01-02:
  suspend those three categories upstream.
- Inbound combat levels map to reputation tiers only. This is a
  Townplace rule that no converter implements; the mapping table is
  still to be agreed with the maintainer.

## Outbound (Townplace → other world)
- settlement_tokens stay in Townplace. There is no exchange rate and no
  forced liquidation.
- Crafted items stay too. Their provenance (maker, city pack, licence)
  is kept inside Townplace.

## Currency
settlement_tokens: provisional name. Earned by settlement building,
crafting and city-pack contribution; spent on plots, materials and
system modules. No real-money purchase path declared.

## Open questions for maintainer
1. What criteria promote social_crafting_v1 from provisional to stable?
2. Reputation-tier mapping for inbound combat levels acceptable?
3. Currency name final, or rename to match ecosystem convention?

## Player framing

Inbound avatars arrive as outsiders and witnesses (see player.md): identity carries over, combat power does not convert into settlement standing, witness log starts empty. Outbound, witness log and world flags stay local; only the Nexus packet subset travels.
