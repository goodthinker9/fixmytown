/**
 * aiHelpers.js — All Claude API calls, plus their deterministic fallbacks.
 *
 * Changes (Backend-2):
 *   - Removed Promise.race timeout wrapper.
 *   - Each claude.messages.create() call now passes `signal: AbortSignal.timeout(TIMEOUT_MS)`
 *     directly to the Anthropic SDK. This actually cancels the in-flight HTTP
 *     request when the timeout fires; Promise.race only cancelled the JS promise,
 *     leaving the underlying request running and consuming Anthropic quota.
 *   - AbortSignal.timeout() is built-in from Node 17.3+. We keep a manual
 *     AbortController fallback for older environments.
 *
 * Changes (rule-based mode):
 *   - Every helper now reports which method decided: `source: 'ai' | 'rules'`
 *     (classification, summary) or `source: 'ai' | 'text'` (duplicate check).
 *   - When Claude is missing or fails, keyword rules classify the report and
 *     fill a summary template, and word overlap decides duplicates.
 */
const { getClient } = require('../config/claude');
const env = require('../config/env');

const TIMEOUT_MS = 10_000;
const MODEL      = env.AI_MODEL;

/** Returns an AbortSignal that fires after `ms` milliseconds. */
function timeoutSignal(ms) {
  if (typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  // Fallback for Node < 17.3
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error('Claude timeout')), ms);
  return controller.signal;
}

// ── 1. CLASSIFY REPORT ───────────────────────────────────────────────────────
const VALID_CATEGORIES = ['water', 'electricity', 'roads', 'garbage', 'safety', 'other'];
const VALID_PRIORITIES = ['low', 'medium', 'high'];

async function classifyReport({ title, description }) {
  const useRules = () => ({ ...ruleBasedClassify({ title, description }), source: 'rules' });
  const claude = getClient();
  if (!claude) return useRules();

  try {
    const response = await claude.messages.create({
      model: MODEL,
      max_tokens: 80,
      signal: timeoutSignal(TIMEOUT_MS),
      messages: [
        {
          role: 'user',
          content:
`You are classifying community issue reports for a town management app.

Respond with ONLY a JSON object on a single line — no markdown, no explanation.
JSON schema: {"category":"<one of: water|electricity|roads|garbage|safety|other>","priority":"<one of: low|medium|high>"}

Rules:
- category: pick the best fit for the issue.
- priority: high = immediate danger or affects many people; medium = significant inconvenience; low = minor.

Report title: ${JSON.stringify(title)}
Report description: ${JSON.stringify(description)}`,
        },
      ],
    });

    const text  = response.content[0]?.text?.trim() ?? '';
    const clean = text.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '').trim();
    const parsed = JSON.parse(clean);

    const category = VALID_CATEGORIES.includes(parsed.category) ? parsed.category : null;
    const priority = VALID_PRIORITIES.includes(parsed.priority) ? parsed.priority : 'medium';
    return { category, priority, source: 'ai' };
  } catch (err) {
    console.warn('[AI classify] failed:', err.message);
    return useRules();
  }
}

// ── TEXT SIMILARITY (fallback when Claude is unavailable) ────────────────────
// Words shorter than 3 characters and common English words carry no signal
// about *what* the problem is, so they are dropped before comparing.
const STOPWORDS = new Set([
  'the', 'and', 'but', 'for', 'are', 'was', 'were', 'been', 'being', 'has', 'have', 'had',
  'this', 'that', 'these', 'those', 'with', 'from', 'into', 'onto', 'over', 'under', 'near',
  'they', 'them', 'their', 'there', 'here', 'when', 'where', 'which', 'who', 'whom', 'why',
  'how', 'all', 'any', 'some', 'can', 'could', 'would', 'should', 'will', 'shall', 'may',
  'might', 'must', 'not', 'yes', 'you', 'your', 'our', 'its', 'his', 'her', 'she', 'him',
  'one', 'also', 'just', 'very', 'too', 'about', 'after', 'before', 'again', 'still',
  'than', 'then', 'because', 'while', 'through', 'during', 'between', 'both', 'each', 'more',
  'most', 'other', 'same', 'such', 'only', 'own', 'off', 'now', 'get', 'got',
]);

/** Meaningful words of a text: lowercase, punctuation stripped, stopwords removed. */
function words(text) {
  return new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  );
}

/** Jaccard similarity (0-1) of the two texts' meaningful word sets. */
function textSimilarity(a, b) {
  const setA = words(a);
  const setB = words(b);
  const union = new Set([...setA, ...setB]);
  if (union.size === 0) return 0;
  let shared = 0;
  for (const w of setA) if (setB.has(w)) shared += 1;
  return shared / union.size;
}

// ── RULE-BASED CLASSIFICATION (fallback when Claude is unavailable) ──────────
// Small, obvious keyword lists: the words residents actually use are a decent
// signal for the five broad categories the app supports.
const CATEGORY_KEYWORDS = {
  water:       ['water', 'tap', 'pipe', 'leak', 'borehole', 'sewage', 'drain', 'flood'],
  electricity: ['power', 'electric', 'wire', 'cable', 'transformer', 'street light', 'outage'],
  roads:       ['road', 'pothole', 'bridge', 'junction', 'sign', 'pavement', 'footpath'],
  garbage:     ['garbage', 'rubbish', 'trash', 'waste', 'dump', 'bin', 'litter'],
  safety:      ['manhole', 'unsafe', 'danger', 'accident', 'fire', 'collapse', 'crime', 'school'],
};

const URGENT_KEYWORDS = [
  'manhole', 'exposed wire', 'electrocution', 'fire', 'gas leak', 'collapse',
  'accident', 'flood', 'sewage overflow', 'danger', 'children', 'school', 'hospital',
];

const MINOR_KEYWORDS = ['faded', 'minor', 'small', 'paint', 'cosmetic', 'sign'];

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** How many times `keyword` appears in `text` (whole word, case-insensitive). */
function countKeyword(text, keyword) {
  const re = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'gi');
  return (text.match(re) || []).length;
}

/**
 * Deterministic classification used when Claude cannot answer.
 * Keyword hits in the title count double; urgency words win over minor ones.
 */
function ruleBasedClassify({ title, description }) {
  const titleText = String(title ?? '').toLowerCase();
  const descText  = String(description ?? '').toLowerCase();
  const fullText  = `${titleText} ${descText}`;

  let category = null;
  let bestHits = 0;
  for (const [name, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    let hits = 0;
    for (const keyword of keywords) {
      hits += countKeyword(titleText, keyword) * 2 + countKeyword(descText, keyword);
    }
    if (hits > bestHits) {
      bestHits = hits;
      category = name;
    }
  }

  let priority = 'medium';
  if (URGENT_KEYWORDS.some((keyword) => countKeyword(fullText, keyword) > 0)) {
    priority = 'high';
  } else if (MINOR_KEYWORDS.some((keyword) => countKeyword(fullText, keyword) > 0)) {
    priority = 'low';
  }

  return { category, priority };
}

// ── 2. DUPLICATE DETECTION ───────────────────────────────────────────────────
/** Word-overlap duplicate check over the same confirmed nearby candidates. */
function textDuplicate({ title, description, candidates }) {
  const newTitle = String(title ?? '');
  const newText  = `${title ?? ''} ${description ?? ''}`;
  let matchId    = null;
  let bestScore  = 0;

  for (const candidate of candidates) {
    const candidateTitle = String(candidate.title ?? '');
    const candidateText  = `${candidateTitle} ${candidate.description ?? ''}`;
    const titleSim = textSimilarity(newTitle, candidateTitle);
    const textSim  = textSimilarity(newText, candidateText);
    const score    = Math.max(titleSim, textSim);

    if ((titleSim >= 0.5 || textSim >= 0.4) && score > bestScore) {
      matchId  = candidate.id;
      bestScore = score;
    }
  }

  return { isDuplicate: Boolean(matchId), matchId, source: 'text' };
}

async function detectDuplicate({ title, description, category, candidates }) {
  if (!candidates.length) return { isDuplicate: false, matchId: null, source: 'ai' };
  const claude = getClient();
  if (!claude) return textDuplicate({ title, description, candidates });

  const candidateList = candidates
    .map((c, i) => `${i + 1}. id:${c.id} — "${c.title}": ${c.description.slice(0, 120)}`)
    .join('\n');

  try {
    const response = await claude.messages.create({
      model: MODEL,
      max_tokens: 80,
      signal: timeoutSignal(TIMEOUT_MS),
      messages: [
        {
          role: 'user',
          content:
`You are helping detect duplicate community issue reports.

A new report has been submitted. Decide if it is LIKELY describing the same physical issue as any of the existing nearby reports.
"Likely" means same location, same problem — not just the same category.

Respond with ONLY a JSON object on a single line — no markdown, no explanation.
JSON schema: {"is_duplicate":true|false,"match_id":"<id from the list, or null>"}

New report (category: ${category}):
Title: ${JSON.stringify(title)}
Description: ${JSON.stringify(description)}

Existing nearby reports (same category, within 200 m, last 30 days):
${candidateList}`,
        },
      ],
    });

    const text  = response.content[0]?.text?.trim() ?? '';
    const clean = text.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '').trim();
    const parsed = JSON.parse(clean);

    if (parsed.is_duplicate === true && typeof parsed.match_id === 'string') {
      const valid = candidates.some((c) => c.id === parsed.match_id);
      if (valid) return { isDuplicate: true, matchId: parsed.match_id, source: 'ai' };
    }
    return { isDuplicate: false, matchId: null, source: 'ai' };
  } catch (err) {
    console.warn('[AI duplicate] failed:', err.message);
    return textDuplicate({ title, description, candidates });
  }
}

// ── 3. WEEKLY SUMMARY ────────────────────────────────────────────────────────
/** Three or four plain sentences built from the same stats Claude receives. */
function ruleBasedSummary(stats) {
  const s           = stats || {};
  const total       = Number(s.total_reports) || 0;
  const byCategory  = s.by_category || {};
  const byStatus    = s.by_status || {};
  const byWeek      = Array.isArray(s.by_week) ? s.by_week : [];
  const resolved    = Number(byStatus.resolved) || 0;
  const avgHours    = s.avg_hours_to_resolve;

  if (total === 0) {
    return 'No reports have been filed yet, so there is nothing to summarise this week. ' +
      'Once residents start reporting issues, this summary will describe the totals, the busiest category and the recent trend.';
  }

  const sentences = [];
  const rate = Math.round((resolved / total) * 100);
  sentences.push(
    `The town has ${total} report${total === 1 ? '' : 's'} on record, ` +
    `${resolved} of which ${resolved === 1 ? 'is' : 'are'} resolved (${rate}%).`
  );

  const top = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] > 0) {
    sentences.push(
      `The busiest category is ${top[0]}, with ${top[1]} report${top[1] === 1 ? '' : 's'}.`
    );
  }

  const lastWeek = byWeek[byWeek.length - 1];
  if (lastWeek) {
    sentences.push(
      `The week starting ${lastWeek.week} brought ${lastWeek.count} new report${lastWeek.count === 1 ? '' : 's'}.`
    );
  }

  if (typeof avgHours === 'number' && Number.isFinite(avgHours)) {
    sentences.push(`Reports are resolved in ${avgHours} hours on average.`);
  }

  return sentences.join(' ');
}

async function generateWeeklySummary(stats) {
  const claude = getClient();
  if (!claude) return { text: ruleBasedSummary(stats), source: 'rules' };

  const { total_reports, by_category, by_status, avg_hours_to_resolve, by_week } = stats;
  const lastWeekCount = by_week.at(-1)?.count ?? 0;

  try {
    const response = await claude.messages.create({
      model: MODEL,
      max_tokens: 400,
      signal: timeoutSignal(TIMEOUT_MS),
      messages: [
        {
          role: 'user',
          content:
`You are a town administrator assistant. Write a concise plain-language summary (3-4 short paragraphs) of this week's community issue reports for a weekly briefing email.

Do NOT use markdown. Just plain prose.

Stats:
- Total reports in the system: ${total_reports}
- New reports this week: ${lastWeekCount}
- By category: ${JSON.stringify(by_category)}
- By status: ${JSON.stringify(by_status)}
- Average hours to resolve (all time): ${avg_hours_to_resolve ?? 'not available'}`,
        },
      ],
    });

    const text = response.content[0]?.text?.trim();
    if (!text) return { text: ruleBasedSummary(stats), source: 'rules' };
    return { text, source: 'ai' };
  } catch (err) {
    console.warn('[AI summary] failed:', err.message);
    return { text: ruleBasedSummary(stats), source: 'rules' };
  }
}

module.exports = {
  classifyReport,
  detectDuplicate,
  generateWeeklySummary,
  ruleBasedClassify,
  ruleBasedSummary,
  textSimilarity,
};
