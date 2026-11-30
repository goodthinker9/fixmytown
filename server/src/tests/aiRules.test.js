// Unit tests for the deterministic AI fallbacks (no database, no network).
const {
  textSimilarity,
  ruleBasedClassify,
  ruleBasedSummary,
} = require('../utils/aiHelpers');

describe('textSimilarity', () => {
  it('scores identical text 1 and unrelated text below 0.2', () => {
    expect(
      textSimilarity('Broken street light on Market Road', 'Broken street light on Market Road')
    ).toBe(1);
    expect(
      textSimilarity('Broken street light on Market Road', 'Rubbish piled behind the clinic')
    ).toBeLessThan(0.2);
  });

  it('ignores stopwords and words shorter than three characters', () => {
    expect(textSimilarity('pothole on the road', 'a pothole near the road')).toBe(1);
  });
});

describe('ruleBasedClassify', () => {
  it('classifies an open manhole near a school as safety and high priority', () => {
    expect(
      ruleBasedClassify({ title: 'Open manhole', description: 'Open manhole near the school' })
    ).toEqual({ category: 'safety', priority: 'high' });
  });

  it('treats a faded road sign as roads with low priority', () => {
    expect(
      ruleBasedClassify({ title: 'Faded road sign', description: 'The sign at the corner is faded' })
    ).toEqual({ category: 'roads', priority: 'low' });
  });

  it('falls back to no category and medium priority when nothing matches', () => {
    expect(
      ruleBasedClassify({ title: 'Something odd happened', description: 'Yesterday afternoon by the field' })
    ).toEqual({ category: null, priority: 'medium' });
  });
});

describe('ruleBasedSummary', () => {
  it('builds a three-to-four sentence summary from the stats', () => {
    const text = ruleBasedSummary({
      total_reports: 42,
      by_category: { water: 5, electricity: 3, roads: 20, garbage: 8, safety: 4, other: 2 },
      by_status: { reported: 20, in_progress: 10, resolved: 12 },
      by_week: [
        { week: '2026-11-16', count: 3 },
        { week: '2026-11-23', count: 7 },
      ],
      avg_hours_to_resolve: 36.5,
    });

    expect(text).toContain('42 reports');
    expect(text).toContain('12 of which are resolved (29%)');
    expect(text).toContain('busiest category is roads');
    expect(text).toContain('2026-11-23 brought 7 new');
    expect(text).toContain('36.5 hours');

    const sentences = text.split(/\.\s+/).length;
    expect(sentences).toBeGreaterThanOrEqual(3);
    expect(sentences).toBeLessThanOrEqual(4);
  });

  it('stays readable when there are no reports yet', () => {
    const text = ruleBasedSummary({
      total_reports: 0,
      by_category: {},
      by_status: {},
      by_week: [],
      avg_hours_to_resolve: null,
    });
    expect(text).toContain('No reports have been filed yet');
  });
});
