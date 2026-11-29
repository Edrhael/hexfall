import { describe, expect, it } from 'vitest';
import { BASE_MODS, TALENTS, type TalentId, addXp, computeMods, newProgress, rollTalentChoices, xpToNext } from '../../src/core/progression';

describe('progresión', () => {
  it('la curva de experiencia crece', () => {
    for (let l = 1; l < 20; l++) expect(xpToNext(l + 1)).toBeGreaterThan(xpToNext(l));
  });

  it('addXp sube varios niveles de golpe y acumula elecciones pendientes', () => {
    const p = newProgress();
    const ups = addXp(p, xpToNext(1) + xpToNext(2) + 5);
    expect(ups).toBe(2);
    expect(p.level).toBe(3);
    expect(p.xp).toBe(5);
    expect(p.pendingChoices).toBe(2);
  });

  it('los talentos modifican las estadísticas y respetan el rango máximo', () => {
    const m = computeMods({ vigor: 2, pyromancy: 99, haste: 1 });
    expect(m.maxHp).toBe(BASE_MODS.maxHp + 40);
    expect(m.damageMult.fire).toBeCloseTo(1 + 0.2 * TALENTS.pyromancy.maxRank);
    expect(m.cooldownMult).toBeCloseTo(0.9);
    // computeMods no muta la base compartida
    expect(BASE_MODS.damageMult.fire).toBe(1);
  });

  it('ofrece tres talentos distintos, deterministas y sin los completos', () => {
    const ranks = { vigor: TALENTS.vigor.maxRank };
    const a = rollTalentChoices(42, 3, ranks);
    const b = rollTalentChoices(42, 3, ranks);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(3);
    expect(a).not.toContain('vigor');
  });

  it('cuando todo está al máximo no ofrece nada', () => {
    const all = Object.fromEntries(Object.values(TALENTS).map((t) => [t.id, t.maxRank])) as Record<TalentId, number>;
    expect(rollTalentChoices(1, 10, all)).toEqual([]);
  });
});
