import {
  allophonyEntries,
  allophonyRules,
  chartPhonemeList,
  getLineage,
  normalizeAllophonyDomain,
  normalizeAllophonyRepeatLimit,
  normalizeRuleRate,
  ruleExceptsGloss,
  ruleGroups,
  ruleNumberMap,
} from "./model.js";
import { compileClasses } from "./categories.js";
import { buildClassIndex, classForText } from "./naturalclasses.js";
import { joinSegments, normalizeForm, sameJunctures, sameTokens, stripLevelMarks } from "./notation.js";
import { compilePhonotactics, syllabifyTokens } from "./phonotactics.js";
import {
  normalizeStressScope,
  normalizeStressSystem,
  normalizeWordStress,
  normalizeWeightStress,
  prosodyFallback,
  prosodyFromSyllables,
  remapStressToSyllables,
  syllableOrigins,
} from "./prosody.js";
import {
  applyFeatureTerms,
  classifyFeatureWords,
  createFeatureResolver,
  describeTerms,
  featureDistance,
  featureMembers,
  isExplicitFeatureSyntax,
  isFeatureBundleText,
  matchFeatureTerms,
  normalizeFeatureOverrides,
  parseFeatureBundleText,
  resolveFeatureBundle,
  synthesizeFeatureSound,
} from "./features.js";

const VOWEL_FALLBACK = new Set([
  "a", "e", "i", "o", "u", "y", "æ", "ɑ", "ɒ", "ɐ", "ə", "ɘ", "ɛ", "ɜ", "ɞ", "ɤ", "ɔ", "ø", "œ", "ɵ",
  "ɨ", "ɪ", "ʉ", "ʏ", "ʊ", "ɯ", "ʌ", "ɚ", "ɝ", "ɶ", "ᵻ", "ᵿ",
]);

const COMBINING = /\p{M}/u;
const TIE_BARS = new Set(["\u0361", "\u035c"]);

// Spacing modifier letters such as length ː, aspiration ʰ, labialization ʷ,
// and velarization ˠ are part of the segment before them. Stress marks share
// the same Unicode block but are handled as separate, zero-width tokens, so
// they must not be absorbed. Release letters (ˡ, ⁿ) and the modifier
// apostrophe are included too.
function isSegmentModifier(char) {
  if (!char) return false;
  const code = char.codePointAt(0);
  if (code === 0x02bc || code === 0x207f) return true;
  if (code === 0x02d8) return true; // spacing breve (extra-short), past the ˑ block
  if (code >= 0x02e0 && code <= 0x02e4) return true;
  return code >= 0x02b0 && code <= 0x02d1 && code !== 0x02c8 && code !== 0x02cc;
}

function stripMarks(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

// The first letter of a segment ignores both combining marks and spacing
// modifiers: `aː` is an `a` for vowel classification even when the charted
// phoneme is the long form and the short one is unlisted.
function firstBase(text) {
  const stripped = Array.from(stripMarks(text));
  let index = 0;
  while (index < stripped.length && isSegmentModifier(stripped[index])) index += 1;
  return stripped[index] || "";
}

// Combining marks belong to the segment before them. A tie bar also pulls in
// the following base, so an uncharted `t͡ʃ` stays one segment even when `t`
// and `ʃ` are charted separately. Spacing modifiers likewise attach to the
// preceding segment so an uncharted `aː` or `pʰ` is not split into a base and
// a stray mark. Without this, the tokenizer's known-symbol branch would match
// `t`, then start the next token at the stray tie bar.
function absorbSegmentEnd(source, end, hasTie = false) {
  while (end < source.length) {
    const next = source.codePointAt(end);
    if (next === undefined) break;
    const nextChar = String.fromCodePoint(next);
    if (COMBINING.test(nextChar)) {
      if (TIE_BARS.has(nextChar)) hasTie = true;
      end += nextChar.length;
      continue;
    }
    if (isSegmentModifier(nextChar)) {
      end += nextChar.length;
      continue;
    }
    if (hasTie) {
      end += nextChar.length;
      hasTie = false;
      continue;
    }
    break;
  }
  return end;
}

class SegmentContext {
  constructor({
    known = [],
    vowels = [],
    consonants = [],
    classIndex = [],
    categories = new Map(),
    categoryErrors = new Map(),
    chart = [],
    featurePhonemes = [],
    featureOverrides = null,
    allowSyntheticOutputs = false,
    stressSystem = "none",
    stressScope = "phonetic",
    weightStress = null,
    stressVisible = true,
    phonotactics = null,
  } = {}) {
    this.vowels = new Set(vowels);
    this.consonants = new Set(consonants);
    // Stress is assigned from this language's grammar rather than stored as a
    // segment. `phonotactics` supplies the syllable template used to place it;
    // the compiled forms are cached on first use.
    this.stressSystem = normalizeStressSystem(stressSystem);
    this.stressScope = normalizeStressScope(stressScope);
    this.weightStress = normalizeWeightStress(weightStress);
    // Sound-change rules see stress only in phonemic scope. Allophony and the
    // vocabulary checker always need it for the surface display, so they leave
    // this on even when the language stores stress phonetically.
    this.stressVisible = stressVisible !== false;
    this.phonotactics = phonotactics;
    this._compiledPhonotactics = undefined;
    this._prosodyCache = new Map();
    // Chart-derived natural classes ( labeled hierarchies from the phonology
    // tables): a reference like plosive.plain or V.back expands against
    // these. Kept per-language or per-lineage by the context builders.
    this.classIndex = classIndex;
    // Custom categories from the current language's Phonotactics tab. They
    // use the same syntax as templates (N, G, OBS, …) and expand to a fixed
    // member list here; categoryErrors keeps broken definitions loud.
    this.categories = categories;
    this.categoryErrors = categoryErrors;
    // Feature lookup covers every sound the rule may mention in its input or
    // environment: the current chart plus ancestral sounds. Output resolution
    // starts from the narrower `chart`, because a sound change must land on a
    // phoneme this generation contrasts. Allophony may opt into synthesis.
    this.features = createFeatureResolver(normalizeFeatureOverrides(featureOverrides));
    this.chart = [...new Set(chart.filter(Boolean))];
    // Sound changes must land on a phoneme this generation contrasts.
    // Allophony may use the surface-symbol synthesizer for an off-chart bundle.
    this.allowSyntheticOutputs = allowSyntheticOutputs === true;
    this.featurePhonemes = [
      ...new Set((featurePhonemes.length ? featurePhonemes : [...vowels, ...consonants]).filter(Boolean)),
    ];
    this.known = [...new Set(known.filter(Boolean))].sort((a, b) => b.length - a.length);
  }

  bundleFor(token) {
    return this.features.bundleFor(token);
  }

  featureMembers(terms) {
    return featureMembers(this.featurePhonemes, this.features, terms);
  }

  resolveBundle(bundle, baseSound = null) {
    // A no-op delta keeps the existing spelling. This also avoids turning a
    // duplicate chart glyph into an ambiguity error when nothing changed.
    if (baseSound) {
      const current = this.features.bundleFor(baseSound);
      if (current && featureDistance(current, bundle) === 0) {
        return { ok: true, sound: baseSound, bundle };
      }
    }
    const resolved = resolveFeatureBundle(bundle, this.chart, this.features);
    if (resolved.ok || resolved.ambiguity || !this.allowSyntheticOutputs) return resolved;
    const synthesized = synthesizeFeatureSound(baseSound, bundle, this.features);
    if (synthesized) return { ok: true, sound: synthesized, bundle, synthetic: true };
    return {
      ...resolved,
      error: `${resolved.error.replace(/ Add the sound to the chart or change the rule\\.?$/u, "")} No IPA symbol could be synthesized for this bundle; add an override or restrict the rule.`,
    };
  }

  isVowel(token) {
    if (this.vowels.has(token)) return true;
    return VOWEL_FALLBACK.has(firstBase(token)) && !this.consonants.has(token);
  }

  isConsonant(token) {
    if (this.consonants.has(token)) return true;
    // A stranded modifier mark has no base and is not a consonant of its own.
    if (!firstBase(token)) return false;
    return !this.isVowel(token);
  }

  // Stress marks belong to the syllable that follows them. They are never
  // tokens: `ˈkasa` still has four segments, and comparisons, alignment, and
  // phonotactics see `k a s a`. `stress[i]` records the mark on token i so the
  // rule engine can condition on it. Morpheme cuts are zero-width too:
  // `kat+ta` tokenizes as `k a t t a`, with a cut recorded at index 3.
  tokenizeWithStress(text) {
    const source = normalizeForm(text);
    const tokens = [];
    const stress = [];
    const junctures = new Set();
    let pending = "";
    let explicit = false;
    let index = 0;
    while (index < source.length) {
      const char = source[index];
      if (char === "ˈ" || char === "ˌ") {
        pending = char;
        explicit = true;
        index += 1;
        continue;
      }
      if (char === "+") {
        junctures.add(tokens.length);
        index += 1;
        continue;
      }
      if (/\s/.test(char) || char === "." || char === "-" || char === "·") {
        index += 1;
        continue;
      }
      let match = null;
      for (const candidate of this.known) {
        if (candidate && source.startsWith(candidate, index)) {
          match = candidate;
          break;
        }
      }
      if (match) {
        // A charted base can still be the first half of an uncharted tied
        // segment (`t` in `t͡ʃ`); absorb the tie bar and the next base rather
        // than letting the combining mark begin a token of its own.
        const end = absorbSegmentEnd(source, index + match.length, TIE_BARS.has(source[index + match.length - 1]));
        tokens.push(source.slice(index, end));
        stress.push(pending);
        pending = "";
        index = end;
        continue;
      }

      const end = absorbSegmentEnd(source, index + char.length, TIE_BARS.has(char));
      tokens.push(source.slice(index, end));
      stress.push(pending);
      pending = "";
      index = end;
    }
    // A cut at either word edge adds nothing: it would duplicate the `#`
    // boundary every form already has.
    junctures.delete(0);
    junctures.delete(tokens.length);
    return { tokens, stress, explicit, junctures };
  }

  tokenize(text) {
    return this.tokenizeWithStress(text).tokens;
  }

  compiledPhonotactics() {
    if (this._compiledPhonotactics === undefined) {
      this._compiledPhonotactics = this.phonotactics
        ? compilePhonotactics(this.phonotactics, this)
        : null;
    }
    return this._compiledPhonotactics;
  }

  // Stress and syllable boundaries for a token list. The language's own
  // template is used when it parses the word; otherwise a maximal-onset
  // fallback still gives a useful preview. Results are cached because the
  // same form is often tested by several rules in a row.
  prosodyFor(tokens, junctures = null, wordStress = null) {
    const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
    const cutKey = [...cuts].sort((a, b) => a - b).join(",");
    const storedStress = normalizeWordStress(wordStress);
    const stressKey = storedStress
      ? `${storedStress.primary ?? ""}:${storedStress.secondary.join(",")}`
      : "";
    const key = `${tokens.join("\u0000")}\u0000${cutKey}\u0000${stressKey}`;
    const cached = this._prosodyCache.get(key);
    if (cached) return cached;

    let prosody = null;
    const compiled = this.compiledPhonotactics();
    if (compiled?.ok) {
      const parse = syllabifyTokens(tokens, compiled.shapes, this);
      if (parse.ok) {
        prosody = prosodyFromSyllables(
          tokens,
          parse.syllables,
          this.stressSystem,
          cuts,
          storedStress,
          this.weightStress
        );
      }
    }
    if (!prosody) {
      prosody = prosodyFallback(
        tokens,
        (token) => this.isVowel(token),
        this.stressSystem,
        cuts,
        storedStress,
        this.weightStress
      );
    }
    if (!this.stressVisible) {
      prosody = {
        ...prosody,
        stressIndex: -1,
        secondaryIndices: [],
        stress: new Array(tokens.length).fill(""),
      };
    }
    this._prosodyCache.set(key, prosody);
    return prosody;
  }
}

export function contextForInventory(
  inventory,
  featureOverrides = null,
  { stress = "none", stressScope = "phonemic", weightStress = null } = {}
) {
  const known = new Set();
  const vowels = new Set();
  const consonants = new Set();
  for (const phoneme of chartPhonemeList(inventory.vowels)) {
    vowels.add(phoneme);
    known.add(phoneme);
    const base = firstBase(phoneme);
    if (base) known.add(base);
  }
  for (const phoneme of chartPhonemeList(inventory.consonants)) {
    consonants.add(phoneme);
    known.add(phoneme);
    const base = firstBase(phoneme);
    if (base) known.add(base);
  }
  const classIndex = buildClassIndex([
    { chart: inventory.consonants, kind: "consonant" },
    { chart: inventory.vowels, kind: "vowel" },
  ]);
  const chart = [...new Set([...vowels, ...consonants])];
  return new SegmentContext({
    known: [...known],
    vowels: [...vowels],
    consonants: [...consonants],
    classIndex,
    chart,
    featurePhonemes: chart,
    featureOverrides,
    stressSystem: stress,
    stressScope,
    weightStress,
    // The inventory context backs the vocabulary checker, which needs stress
    // for display even when the language keeps it out of the phonemic form.
    stressVisible: true,
  });
}

// Rule application reads the whole lineage because an ancestral sound may
// still be a valid environment in a later language. Phonotactic checks are
// about the language's own synchronic inventory, so they use this narrower
// context instead.
function buildLanguageContext(
  project,
  languageId,
  extraKnown = [],
  { allowSyntheticOutputs = false } = {}
) {
  const lineage = getLineage(project, languageId);
  const known = new Set(extraKnown);
  const vowels = new Set();
  const consonants = new Set();
  for (const language of lineage) {
    for (const phoneme of chartPhonemeList(language.inventory.vowels)) {
      vowels.add(phoneme);
      known.add(phoneme);
      const base = firstBase(phoneme);
      if (base) known.add(base);
    }
    for (const phoneme of chartPhonemeList(language.inventory.consonants)) {
      consonants.add(phoneme);
      known.add(phoneme);
      const base = firstBase(phoneme);
      if (base) known.add(base);
    }
  }
  // Classes read the whole lineage: a class keeps meaning the same sounds
  // while a chart changes, because each generation contributes its own
  // labelled cells.
  const classIndex = buildClassIndex(
    lineage.flatMap((language) => [
      { chart: language.inventory.consonants, kind: "consonant" },
      { chart: language.inventory.vowels, kind: "vowel" },
    ])
  );
  const language = lineage.at(-1);
  const chart = language
    ? [
        ...new Set([
          ...chartPhonemeList(language.inventory.vowels),
          ...chartPhonemeList(language.inventory.consonants),
        ]),
      ]
    : [...new Set([...vowels, ...consonants])];
  // Extra known symbols are the literal surface allophones written in rules.
  // They must be visible to feature queries too, or a rule targeting [+spread
  // glottis] cannot see the pʰ that an earlier rule produces.
  const featurePhonemes = [...new Set([...vowels, ...consonants, ...extraKnown])];
  const featureOverrides = language?.featureOverrides || null;
  const base = new SegmentContext({
    known: [...known],
    vowels: [...vowels],
    consonants: [...consonants],
    classIndex,
    chart,
    featurePhonemes,
    featureOverrides,
    allowSyntheticOutputs,
  });
  // Categories are authored on the current language's Phonotactics tab. They
  // are resolved against the lineage context so a rule can still name an
  // ancestral sound that the current chart no longer lists.
  const compiled = compileClasses(language?.phonotactics?.classes, base);
  const categories = new Map();
  for (const [name, entry] of compiled.map) categories.set(name, entry.values);
  const categoryErrors = new Map();
  for (const entry of compiled.entries) {
    if (!entry.name || compiled.map.has(entry.name)) continue;
    if (entry.errors.length && !categoryErrors.has(entry.name)) {
      categoryErrors.set(entry.name, entry.errors[0]);
    }
  }
  return new SegmentContext({
    known: [...known],
    vowels: [...vowels],
    consonants: [...consonants],
    classIndex,
    categories,
    categoryErrors,
    chart,
    featurePhonemes,
    featureOverrides,
    allowSyntheticOutputs,
    stressSystem: language?.phonotactics?.stress,
    stressScope: language?.phonotactics?.stressScope,
    weightStress: language?.phonotactics?.weightStress,
    // Sound-change contexts hide stress in phonetic scope. Allophony opts in
    // again below, since the surface form always shows predicted stress.
    stressVisible: language?.phonotactics?.stressScope === "phonemic",
    phonotactics: language?.phonotactics || null,
  });
}

export function contextForLanguage(project, languageId) {
  return buildLanguageContext(project, languageId);
}

// ---------------------------------------------------------------------------
// Allophony
//
// Sound changes are diachronic: they run from a parent's phonemic form to a
// daughter's phonemic form and feed the cognate chain. Allophony is
// synchronic: it takes the current language's phonemic form and produces the
// surface form. The two use the same matching primitives but are stored and
// applied separately, so a daughter never inherits its parent's allophony as
// if it were a historical law.

function stripOuterMark(text, open, close) {
  const source = String(text ?? "").trim();
  return source.startsWith(open) && source.endsWith(close) && source.length >= 2
    ? source.slice(1, -1).trim()
    : source;
}

// Accept the linguist's standard form as well as the compact form:
//   /p/ → [pʰ] / # _ V
//   p > pʰ / # _ V
// The allophony section tells the parser that the output is a surface form,
// so outer square brackets are stripped rather than read as a sound set.
export function normalizeAllophonyNotation(notation) {
  const source = String(notation || "").trim();
  if (!source) return source;
  const arrow = source.match(/→|->|>/);
  if (!arrow) return source;
  const index = arrow.index;
  let target = stripOuterMark(source.slice(0, index), "/", "/");
  let rightSide = source.slice(index + arrow[0].length).trim();
  // A feature output is written in brackets too, but those brackets are part
  // of the notation. Only strip them when the content is a concrete surface
  // form like [pʰ].
  const stripOutput = (text) => {
    const trimmed = String(text || "").trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]") && isFeatureBundleText(trimmed)) return trimmed;
    return stripOuterMark(trimmed, "[", "]");
  };
  const slashIndex = rightSide.indexOf("/");
  if (slashIndex === -1) {
    rightSide = stripOutput(rightSide);
    return `${target} ${arrow[0]} ${rightSide}`;
  }
  const output = stripOutput(rightSide.slice(0, slashIndex));
  const environment = rightSide.slice(slashIndex + 1).trim();
  return `${target} ${arrow[0]} ${output} / ${environment}`;
}

// The tokenizer needs to know non-charted allophone symbols so [pʰ] is one
// segment, not p + ʰ. Collect output chunks from the rules lexically; this
// must work before the rules have been compiled. Only a chunk that reads as a
// single segment is taught: an unspaced `ea` is two sounds, not one, and must
// be tokenized as such when the rule applies.
function isSingleSegment(chunk) {
  const first = Array.from(chunk)[0] || "";
  if (!first || COMBINING.test(first) || isSegmentModifier(first)) return false;
  return absorbSegmentEnd(chunk, first.length, TIE_BARS.has(first)) === chunk.length;
}

export function allophoneCandidates(rules) {
  const candidates = [];
  for (const rule of rules || []) {
    const source = String(rule?.notation || "").trim();
    const arrow = source.match(/→|->|>/);
    if (!arrow) continue;
    let output = source.slice(arrow.index + arrow[0].length).trim();
    const slashIndex = output.indexOf("/");
    if (slashIndex !== -1) output = output.slice(0, slashIndex).trim();
    const pieces = [];
    const trimmed = output.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]") && isFeatureBundleText(trimmed)) {
      // A feature output is not a surface symbol: keep its brackets and do
      // not teach the tokenizer to read +voice as one segment.
    } else {
      output = stripOuterMark(output, "[", "]");
      for (const chunk of output.split(/[\s,;]+/u)) {
        if (chunk && chunk !== "∅" && chunk !== "0") pieces.push(chunk);
      }
    }
    for (const chunk of pieces) {
      if (chunk && chunk !== "∅" && chunk !== "0" && isSingleSegment(chunk)) candidates.push(chunk);
    }
  }
  return [...new Set(candidates)];
}

export function contextForAllophony(project, languageId) {
  const language = getLineage(project, languageId).at(-1);
  const surface = allophoneCandidates(allophonyRules(language?.allophony || []));
  // Surface symbols join the tokenizer before categories are compiled, so a
  // category that names an uncharted allophone still reads it as one segment.
  const context = buildLanguageContext(project, languageId, surface, { allowSyntheticOutputs: true });
  // Allophony is surface grammar: it always sees stress, even when the
  // language treats stress as phonetic-only.
  context.stressVisible = true;
  return context;
}

export function compileAllophonyRule(notation, context) {
  const source = String(notation || "").trim();
  if (!source) return compileRule("", context);
  const normalized = normalizeAllophonyNotation(source);
  const result = compileRule(normalized, context);
  if (!result.ok) return result;
  return {
    ...result,
    rule: {
      ...result.rule,
      source,
      allophony: true,
    },
  };
}

export function compileAllophonyRules(rules, context) {
  return allophonyEntries(rules || []).map((entry) => {
    const rule = entry.rule;
    const result = compileAllophonyRule(rule.notation, context);
    const meta = {
      number: entry.number,
      group: entry.group,
      groupDisabled: entry.group?.enabled === false,
    };
    const options = {
      iterative: rule.iterative === true,
      repeatLimit: normalizeAllophonyRepeatLimit(rule.repeatLimit),
      domain: normalizeAllophonyDomain(rule.domain),
    };
    // Keep the stored rule (id, note, enabled) alongside the compiled target
    // and replacement. compileRule's successful result has its own `rule`
    // object, so merging in the stored fields is what preserves `enabled`.
    if (!result.ok) return { ...result, ...meta, ...options, rule };
    return {
      ...result,
      ...meta,
      ...options,
      rule: {
        ...result.rule,
        ...rule,
        ...options,
        // A widened domain needs progress records even when the notation
        // itself has no stress or syllable atom.
        needsProsody: result.rule.needsProsody || options.domain !== "adjacent",
        source: rule.notation,
      },
    };
  });
}

function forcedRuleIds(value) {
  if (value instanceof Set) return value;
  if (Array.isArray(value)) return new Set(value);
  return new Set();
}

export function applyAllophony(tokens, compiledRules, context, options = {}) {
  let current = [...tokens];
  let currentJunctures = new Set(options.junctures || []);
  const steps = [];
  const errors = [];
  const warnings = [];
  const optionalRuleIds = forcedRuleIds(options.optionalRuleIds);
  const wordStress = options.wordStress || null;
  for (const [index, compiled] of (compiledRules || []).entries()) {
    if (compiled.rule?.enabled === false || compiled.groupDisabled) continue;
    const label = compiled.number || String(index + 1);
    if (compiled.rule?.optional === true && !optionalRuleIds.has(compiled.rule.id)) {
      steps.push({
        kind: "allophony",
        label,
        rule: compiled.rule,
        compiled,
        before: [...current],
        after: [...current],
        beforeJunctures: new Set(currentJunctures),
        afterJunctures: new Set(currentJunctures),
        changed: false,
        iterative: false,
        passes: 0,
        runaway: false,
        warning: "",
        optional: true,
        optionalSkipped: true,
        languageName: "",
      });
      continue;
    }
    if (ruleExceptsGloss(compiled.rule, options.gloss)) {
      steps.push({
        kind: "allophony",
        label,
        rule: compiled.rule,
        compiled,
        before: [...current],
        after: [...current],
        beforeJunctures: new Set(currentJunctures),
        afterJunctures: new Set(currentJunctures),
        changed: false,
        iterative: false,
        passes: 0,
        runaway: false,
        warning: "",
        excepted: true,
        optional: compiled.rule?.optional === true,
        languageName: "",
      });
      continue;
    }
    if (!compiled.ok) {
      if (!compiled.empty) errors.push(compiled.error);
      steps.push({
        kind: "allophony-error",
        label,
        rule: compiled.rule || { notation: "" },
        compiled,
        error: compiled.error,
        before: [...current],
        after: [...current],
        beforeJunctures: new Set(currentJunctures),
        afterJunctures: new Set(currentJunctures),
        changed: false,
      });
      continue;
    }

    const iterative = compiled.iterative === true;
    const repeatLimit = normalizeAllophonyRepeatLimit(compiled.repeatLimit);
    const maxPasses = iterative ? repeatLimit : 1;
    const before = [...current];
    const beforeJunctures = new Set(currentJunctures);
    let after = before;
    let afterJunctures = beforeJunctures;
    let changed = false;
    let passes = 0;
    let failure = "";

    for (let pass = 0; pass < maxPasses; pass += 1) {
      const result = applyRule(after, compiled.rule, context, afterJunctures, wordStress);
      if (result.error) {
        failure = result.error;
        break;
      }
      if (!result.changed) break;
      changed = true;
      after = result.tokens;
      afterJunctures = result.junctures;
      passes += 1;
    }

    if (failure) {
      errors.push(failure);
      steps.push({
        kind: "allophony-error",
        label,
        rule: compiled.rule,
        compiled,
        error: failure,
        before,
        after: before,
        beforeJunctures,
        afterJunctures: beforeJunctures,
        changed: false,
      });
      // A failed feature resolution is a hard stop: continuing would derive
      // a surface form from a rule that cannot be interpreted.
      break;
    }

    // The cap is a safety valve, not a convergence claim. Probe once more so a
    // rule that is still changing after the last allowed pass is reported as
    // runaway instead of looking finished.
    let runaway = false;
    if (iterative && changed) {
      const probe = applyRule(after, compiled.rule, context, afterJunctures, wordStress);
      runaway = !probe.error && probe.changed;
    }
    let warning = "";
    if (runaway) {
      warning = `Stopped after ${repeatLimit} passes, but the rule still changes the form. It may never converge; raise the pass limit or narrow the rule.`;
      warnings.push(warning);
    }

    steps.push({
      kind: "allophony",
      label,
      rule: compiled.rule,
      compiled,
      before,
      after,
      beforeJunctures,
      afterJunctures,
      changed,
      iterative,
      passes,
      runaway,
      warning,
      optional: compiled.rule?.optional === true,
    });
    current = after;
    currentJunctures = afterJunctures;
  }
  return {
    tokens: current,
    junctures: currentJunctures,
    steps,
    errors,
    warnings,
    text: joinSegments(current, currentJunctures),
  };
}

// Summarize the optional rules a derivation skipped. Views use this to explain
// why a predicted form follows the primary path, and to offer a variant.
export function optionalSkippedRulesFromSteps(steps) {
  const rules = [];
  for (const step of steps || []) {
    if (step?.kind === "parallel") {
      for (const entry of step.entries || []) {
        if (entry.optionalSkipped) {
          rules.push({
            id: entry.id || "",
            label: entry.label || "",
            notation: entry.notation || "",
            rate: normalizeRuleRate(entry.rate),
          });
        }
      }
      continue;
    }
    // A mandatory child skipped only because its optional parent was skipped
    // is covered by the parent entry; do not list it twice.
    if (step?.optionalSkipped && !step.optionalParentSkipped) {
      rules.push({
        id: step.rule?.id || "",
        label: step.label || "",
        notation: step.rule?.notation || "",
        rate: normalizeRuleRate(step.rule?.rate),
      });
    }
  }
  return rules;
}

// Describe the optional rules available in a compiled stage list. The engine
// skips them by default; a UI variant can force selected ids through
// `optionalRuleIds`. Disabled rules are left out unless explicitly requested.
export function optionalRulesInStages(stages, { includeDisabled = false } = {}) {
  const rules = [];
  for (const stage of stages || []) {
    const languageName = stage.language?.name || "";
    for (const group of stage.groups || []) {
      const parentOptional = group.rule?.optional === true;
      const parentDisabled = group.rule?.enabled === false;
      if (parentOptional && (includeDisabled || !parentDisabled)) {
        rules.push({
          id: group.rule.id,
          label: group.label || "",
          notation: group.rule.notation || "",
          rate: normalizeRuleRate(group.rule.rate),
          languageName,
          kind: "top",
          parentId: null,
          parentOptional: false,
        });
      }
      if (parentDisabled && !includeDisabled) continue;
      for (const child of group.children || []) {
        if (child.rule?.optional !== true) continue;
        if (!includeDisabled && child.rule.enabled === false) continue;
        rules.push({
          id: child.rule.id,
          label: child.label || "",
          notation: child.rule.notation || "",
          rate: normalizeRuleRate(child.rule.rate),
          languageName,
          kind: "child",
          parentId: group.rule?.id || null,
          parentOptional,
        });
      }
    }
  }
  return rules;
}

// Summarize the rules a derivation skipped because of lexical exceptions.
// Views use this to explain a predicted form without re-walking the steps.
export function exceptionRulesFromSteps(steps) {
  const rules = [];
  for (const step of steps || []) {
    if (step?.kind === "parallel") {
      for (const entry of step.entries || []) {
        if (entry.excepted) rules.push({ label: entry.label || "", notation: entry.notation || "" });
      }
      continue;
    }
    if (step?.excepted) rules.push({ label: step.label || "", notation: step.rule?.notation || "" });
  }
  return rules;
}

// Surface notation is useful when there is something to show: allophony
// output, predicted stress, or both. Views use this to decide whether a
// surface column appears at all.
export function hasSurfaceDisplay(language) {
  return (
    allophonyRules(language?.allophony || []).length > 0 ||
    normalizeStressSystem(language?.phonotactics?.stress) !== "none" ||
    (language?.vocabulary || []).some((word) => normalizeWordStress(word.stress))
  );
}

// Surface form of a phonemic form in the current language. The input is the
// lexical/phonemic level; only this language's allophony (not its ancestors')
// applies.
export function surfaceForForm(form, project, languageId, options = {}) {
  const context = contextForAllophony(project, languageId);
  const language = getLineage(project, languageId).at(-1);
  const compiled = compileAllophonyRules(language?.allophony || [], context);
  const parsed = context.tokenizeWithStress(stripLevelMarks(form));
  const input = parsed.tokens;
  const result = applyAllophony(input, compiled, context, {
    gloss: options.gloss,
    junctures: parsed.junctures,
    optionalRuleIds: options.optionalRuleIds,
    wordStress: options.wordStress,
  });
  // Surface display adds the language's predicted stress and syllable dots.
  // Keeping it separate from `text` means every existing comparison and export
  // still sees the plain token string.
  const prosody = context.prosodyFor(result.tokens, result.junctures, options.wordStress);
  return {
    ...result,
    input,
    inputJunctures: parsed.junctures,
    context,
    compiled,
    language,
    display: prosody.display,
    marked: prosody.marked,
    syllables: prosody.syllables,
    stress: prosody.stress,
    stressIndex: prosody.stressIndex,
    secondaryIndices: prosody.secondaryIndices,
    boundaries: prosody.boundaries,
  };
}

// A flat table of phoneme → allophone rows derived from the rules. Rules are
// the source of truth; the table is a view, so it cannot drift from them.
export function allophoneTable(project, languageId, options = {}) {
  const context = contextForAllophony(project, languageId);
  const language = getLineage(project, languageId).at(-1);
  const compiled = compileAllophonyRules(language?.allophony || [], context);
  const optionalRuleIds = forcedRuleIds(options.optionalRuleIds);
  const rows = [];
  const seen = new Set();
  compiled.forEach((entry, index) => {
    if (!entry.ok || entry.rule?.enabled === false || entry.groupDisabled) return;
    if (entry.rule?.optional === true && !optionalRuleIds.has(entry.rule.id)) return;
    // Echo rules copy matched segments, so the table previews one only when
    // every echo binds the rule's single input atom (V > Vː). A metathesis
    // echo needs the whole matched span; the tester demonstrates those, and
    // the derived table says nothing that could mislead.
    if (entry.rule.echoOutput) {
      const single = (entry.rule.target || []).length === 1;
      const previewable =
        single && (entry.rule.echoes || []).every((item) => !item.echo || item.inputIndex === 0);
      if (!previewable) return;
    }
    const phonemes = new Set();
    for (const atom of entry.rule.target || []) {
      if (atom.type === "literal") phonemes.add(atom.value);
      else if (atom.type === "class") {
        const values = atom.value === "V" ? context.vowels : context.consonants;
        for (const value of values) phonemes.add(value);
      } else if (atom.type === "set") {
        for (const value of atom.values) phonemes.add(value);
      } else if (atom.type === "feature") {
        // α-variables describe a relation between two segments; they cannot
        // be enumerated as a plain phoneme list here.
        if (atom.terms.some((term) => term.kind === "var")) continue;
        for (const value of context.featureMembers(atom.terms)) phonemes.add(value);
      }
    }
    for (const phoneme of phonemes) {
      let allophone;
      if (entry.rule.echoOutput) {
        const resolved = replacementForMatch(
          [phoneme],
          { start: 0, end: 1, replacement: [], bindings: {} },
          entry.rule,
          context
        );
        if (!resolved.ok) continue;
        allophone = resolved.replacement.join("") || "∅";
      } else if (entry.rule.featureOutput) {
        const bundle = context.features.bundleFor(phoneme);
        const applied = bundle
          ? applyFeatureTerms(bundle, entry.rule.featureOutput.terms, {})
          : { ok: false };
        const resolved = applied.ok ? context.resolveBundle(applied.bundle, phoneme) : { ok: false };
        allophone = resolved.ok
          ? resolved.sound
          : `[${describeTerms(entry.rule.featureOutput.terms)}]`;
      } else {
        allophone = (entry.rule.replacement || []).join("") || "∅";
      }
      const key = `${phoneme}\u0000${allophone}\u0000${entry.rule.environment}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        phoneme,
        allophone,
        environment: entry.rule.environment || "",
        notation: entry.rule.source || entry.rule.notation || "",
        label: entry.number || String(index + 1),
        optional: entry.rule.optional === true,
        rate: normalizeRuleRate(entry.rule.rate),
      });
    }
  });
  return { rows, compiled, context, language };
}

function chunksOf(text) {
  const chunks = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "[") {
      const end = text.indexOf("]", index + 1);
      if (end === -1) {
        chunks.push(text.slice(index));
        break;
      }
      chunks.push(text.slice(index, end + 1));
      index = end + 1;
      continue;
    }
    if (char === "#") {
      chunks.push("#");
      index += 1;
      continue;
    }
    if (char === "ˈ" || char === "ˌ") {
      chunks.push(char);
      index += 1;
      continue;
    }
    let end = index;
    while (
      end < text.length &&
      !/\s/.test(text[end]) &&
      text[end] !== "[" &&
      text[end] !== "#" &&
      text[end] !== "ˈ" &&
      text[end] !== "ˌ"
    ) {
      end += 1;
    }
    if (end === index) end += 1;
    const raw = text.slice(index, end);
    // A leading “+” is feature syntax ([+voice] is already handled as one
    // bracket chunk), while a “+” elsewhere in a run is a morpheme cut. That
    // keeps `a+ta` compact without breaking `+nasal`.
    if (!raw.startsWith("+") && raw.includes("+")) {
      const parts = raw.split("+");
      parts.forEach((part, partIndex) => {
        if (partIndex > 0) chunks.push("+");
        if (part) chunks.push(part);
      });
    } else {
      chunks.push(raw);
    }
    index = end;
  }
  return chunks;
}

// Match one atom and return the bindings after a successful match, or null.
// Feature atoms may bind α-variables, and those bindings must travel through
// the target and both environment sides into the output.
function tokenMatcher(pattern, token, context, bindings = {}) {
  if (pattern.type === "literal") return token === pattern.value ? bindings : null;
  if (pattern.type === "class") {
    const matches = pattern.value === "V" ? context.isVowel(token) : context.isConsonant(token);
    return matches ? bindings : null;
  }
  if (pattern.type === "set") {
    const included = pattern.values.includes(token);
    const matches = pattern.negated ? !included : included;
    return matches ? bindings : null;
  }
  if (pattern.type === "feature") {
    const bundle = context.features.bundleFor(token);
    if (!bundle) return null;
    if (pattern.negated) {
      // A negated feature bundle is a query, not a variable binder.
      return matchFeatureTerms(bundle, pattern.terms, {}) ? null : bindings;
    }
    const next = { ...bindings };
    return matchFeatureTerms(bundle, pattern.terms, next) ? next : null;
  }
  return null;
}

// A custom category from the current language's Phonotactics tab. Valid
// categories expand to their members like a set; an invalid definition keeps
// its error so a rule that mentions it fails loudly instead of matching the
// literal letters.
function categoryForText(text, context) {
  const name = String(text || "");
  if (context.categories?.has(name)) {
    return { ok: true, source: name, members: context.categories.get(name) };
  }
  if (context.categoryErrors?.has(name)) {
    return { ok: false, source: name, error: context.categoryErrors.get(name) };
  }
  return null;
}

// A bare unspaced run of letters that is not a class or category falls back
// to literal sounds. That is useful for short sequences (`_nt`, `_ai`, and
// two-letter diphthongs like `aw`/`aj`), but it makes a mistyped class name
// look valid when every letter happens to be a charted phoneme. Warn only for
// word-like runs of three letters or more (both a vowel and a consonant) so
// short clusters, vowel sequences, and diphthongs stay quiet; a mistyped
// class or category name is almost always longer.
function literalWordWarning(chunk, segments, context) {
  if (segments.length < 2 || !/^\p{L}{3,}$/u.test(chunk)) return "";
  if (!segments.every((segment) => context.vowels.has(segment) || context.consonants.has(segment))) return "";
  const hasVowel = segments.some((segment) => context.isVowel(segment));
  const hasConsonant = segments.some((segment) => context.isConsonant(segment));
  if (!hasVowel || !hasConsonant) return "";
  return `“${chunk}” is not a chart label or category here, so it is read as the literal sounds ${segments
    .map((segment) => `“${segment}”`)
    .join(", ")}. If you meant a chart class, check its spelling; if you meant these sounds, separate them with spaces or a leading backslash.`;
}

// An echo chunk names a matched input segment by class (V, C), category, or
// chart class, and may glue diacritics onto the copy: the chunk `Vː` in the
// output emits the matched vowel with the length mark as ONE token. Only
// diacritic endings glue; letters end the echo, so no ordinary word of
// segment names turns into one by accident.
const isEchoSuffix = (suffix) =>
  [...suffix].every((char) => /\p{M}/u.test(char) || isSegmentModifier(char));

function echoKindLabel(atom) {
  return atom.kind === "set"
    ? `“${atom.name}”`
    : atom.kind === "V"
      ? "a vowel"
      : "a consonant";
}

function parseEchoChunk(chunk, context) {
  if (chunk === "V" || chunk === "C") {
    return { ok: true, atom: { type: "echo", kind: chunk, name: "", suffix: "" } };
  }
  if (/^[VC]/u.test(chunk) && isEchoSuffix(chunk.slice(1))) {
    return { ok: true, atom: { type: "echo", kind: chunk[0], name: "", suffix: chunk.slice(1) } };
  }
  // Named echoes are category or chart-class words (letters and dots). Feature
  // syntax ([+voice], [-back], αplace) and short literals like ɑ are handled
  // elsewhere; a single letter is never silently reinterpreted as an echo.
  if (!/^[\p{L}][\p{L}.]*$/u.test(chunk)) return { ok: false, hard: false };
  const category = categoryForText(chunk, context);
  if (category) {
    if (!category.ok) return { ok: false, hard: true, error: category.error };
    return { ok: true, atom: { type: "echo", kind: "set", name: chunk, suffix: "" } };
  }
  if (chunk.length < 2) return { ok: false, hard: false };
  const classRef = classForText(chunk, context.classIndex);
  if (classRef) {
    if (!classRef.ok) return { ok: false, hard: true, error: classRef.error };
    return { ok: true, atom: { type: "echo", kind: "set", name: chunk, suffix: "" } };
  }
  // A chunk that starts with V or C but is neither a diacritic echo nor a
  // named class is a confused echo; keep the explanatory error for it.
  if (/^[VC]/u.test(chunk)) {
    return {
      ok: false,
      hard: true,
      error: `“${chunk}” would echo the matched ${chunk[0] === "V" ? "vowel" : "consonant"}, but an echo may only carry diacritics (as in V > Vː). Write the other sounds as their own chunk, for example V > V ${chunk.slice(1)}.`,
    };
  }
  return { ok: false, hard: false };
}

function featureBracketFor(inner, context, { negated = false, allowVariables = true } = {}) {
  const words = String(inner || "").split(/[\s,;]+/u).filter(Boolean);
  const classified = classifyFeatureWords(words, {
    allowVariables,
    isReserved: (word) =>
      Boolean(categoryForText(word, context) || classForText(word, context.classIndex)),
  });
  if (classified.kind === "none") return null;
  if (classified.kind === "error") return { ok: false, error: classified.error };
  if (negated && classified.terms.some((term) => term.kind === "var")) {
    return {
      ok: false,
      error: "A negated feature bundle cannot use α-variables. Write the positive feature, or use [α…] in the input and environment.",
    };
  }
  return {
    ok: true,
    atom: { type: "feature", terms: classified.terms, source: classified.source, negated },
  };
}

function parsePattern(text, context, options = {}) {
  const {
    allowBoundary = false,
    allowClass = true,
    allowSet = true,
    allowVariables = true,
    allowProsody = false,
    allowStress = allowProsody,
    allowSyllable = allowProsody,
    allowEcho = false,
    role = "pattern",
  } = options;
  const chunks = chunksOf(text);
  if (!chunks.length) return { ok: false, error: `The ${role} is empty.` };
  const pattern = [];
  const warnings = [];

  // Set content reads as separated words: literal sounds, chart classes, or
  // sound sequences. `[u, o]`, `[^back]` and `[plosive.plain t]` all work.
  const setValues = (inner, negated) => {
    if (!inner.trim()) return { ok: false, error: "A bracketed set cannot be empty." };
    const values = [];
    const hadWords = [];
    for (const word of inner.split(/[\s,;]+/u)) {
      if (!word) continue;
      hadWords.push(word);
      const category = categoryForText(word, context);
      if (category && !category.ok) return category;
      if (category) {
        values.push(...category.members);
        continue;
      }
      const ref = classForText(word, context.classIndex);
      if (ref && !ref.ok) return ref;
      if (ref) {
        values.push(...ref.members);
        continue;
      }
      const segments = context.tokenize(word);
      values.push(...segments);
      if (allowClass) {
        const warning = literalWordWarning(word, segments, context);
        if (warning) warnings.push(warning);
      }
    }
    if (!values.length) {
      return {
        ok: false,
        error: negated
          ? `The negated set matches no sounds (its chart labels select nothing here): ${hadWords.map((word) => `“${word}”`).join(", ")}.`
          : `The bracketed set matches no sounds: ${hadWords.map((word) => `“${word}”`).join(", ")}.`,
      };
    }
    return { ok: true, values };
  };

  for (const chunk of chunks) {
    if (allowEcho) {
      // Echo atoms are an output-side shorthand: they copy a segment the input
      // matched. Anywhere echo parsing is off, the V/C branch below keeps its
      // "classes need spaces" teaching error.
      const echo = parseEchoChunk(chunk, context);
      if (echo.hard) return { ok: false, error: echo.error };
      if (echo.ok) {
        pattern.push(echo.atom);
        continue;
      }
    }
    if (chunk === "ˈ" || chunk === "ˌ") {
      if (!allowStress) {
        return {
          ok: false,
          error: "Stress marks (ˈ, ˌ) only work in the environment, after “/”.",
        };
      }
      pattern.push({ type: "stress", value: chunk });
      continue;
    }
    if (chunk === "." || chunk === "σ") {
      if (!allowSyllable) {
        return {
          ok: false,
          error: "Syllable edges (. or σ) only work in the environment, after “/”.",
        };
      }
      pattern.push({ type: "syllable" });
      continue;
    }
    if (chunk === "#" || chunk === "+") {
      if (!allowBoundary) {
        return {
          ok: false,
          error:
            chunk === "+"
              ? "A morpheme boundary (+) is only valid in the environment."
              : "A word boundary (#) is only valid in the environment.",
        };
      }
      pattern.push({ type: "boundary", value: chunk });
      continue;
    }
    if (chunk === "V" || chunk === "C") {
      if (!allowClass) return { ok: false, error: `The class “${chunk}” can only appear in the input or environment.` };
      pattern.push({ type: "class", value: chunk });
      continue;
    }
    if (chunk.startsWith("[") && chunk.endsWith("]")) {
      let inner = chunk.slice(1, -1);
      let negated = false;
      if (inner.startsWith("^")) {
        negated = true;
        inner = inner.slice(1);
      }
      // Feature bundles take precedence over an ordinary set only when the
      // content is feature-shaped; `[back]` stays a chart class when the chart
      // has a “Back” label, and literal sets like `[ptk]` stay sets.
      const feature = featureBracketFor(inner, context, { negated, allowVariables });
      if (feature && !feature.ok) return { ok: false, error: feature.error };
      if (feature) {
        pattern.push(feature.atom);
        continue;
      }
      if (!allowSet) return { ok: false, error: "Bracketed sets cannot appear in the output. Use a concrete sound." };
      const values = setValues(inner, negated);
      if (!values.ok) return { ok: false, error: values.error };
      pattern.push({ type: "set", values: values.values, negated });
      continue;
    }
    if (isExplicitFeatureSyntax(chunk)) {
      // `+nasal` and `αplace` work without brackets too. Bare feature names
      // stay bracket-only so an ordinary chunk is never reinterpreted.
      const parsedFeature = parseFeatureBundleText(chunk, { allowVariables });
      if (!parsedFeature) return { ok: false, error: `Could not read the feature bundle “${chunk}”.` };
      if (!parsedFeature.ok) return { ok: false, error: parsedFeature.error };
      pattern.push({
        type: "feature",
        terms: parsedFeature.terms,
        source: parsedFeature.source,
        negated: false,
      });
      continue;
    }
    if (chunk.startsWith("\\") && chunk.length > 1) {
      // An escape keeps the rest of the chunk literal, so a name that
      // happens to match a chart label can still be written as sounds.
      const segments = context.tokenize(chunk.slice(1));
      for (const segment of segments) pattern.push({ type: "literal", value: segment });
      continue;
    }
    if (chunk.includes("[") || chunk.includes("]")) {
      return { ok: false, error: "Unclosed or misplaced bracket in the rule." };
    }
    const category = categoryForText(chunk, context);
    if (category) {
      if (!category.ok) return { ok: false, error: category.error };
      if (!allowSet) {
        return {
          ok: false,
          error: `The output needs concrete sounds: “${category.source}” is a category, and categories work only in the input and the environment.`,
        };
      }
      pattern.push({ type: "set", values: category.members, negated: false, fromCategory: category.source });
      continue;
    }
    const classRef = classForText(chunk, context.classIndex);
    if (classRef) {
      if (!classRef.ok) return { ok: false, error: classRef.error };
      if (!allowSet) {
        return {
          ok: false,
          error: `The output needs concrete sounds: “${classRef.source}” is a chart class, and class references work only in the input and the environment.`,
        };
      }
      if (classRef.empty) {
        warnings.push(
          `The chart class “${classRef.source}” selects no sounds in the charted ancestry, so this rule cannot match.`
        );
      }
      pattern.push({ type: "set", values: classRef.members, negated: false, fromRef: classRef.source });
      continue;
    }
    const segments = context.tokenize(chunk);
    if (!segments.length) return { ok: false, error: `Could not read “${chunk}”.` };
    for (const segment of segments) pattern.push({ type: "literal", value: segment });
    if (allowClass) {
      const warning = literalWordWarning(chunk, segments, context);
      if (warning) warnings.push(warning);
    }
  }
  return { ok: true, pattern, warnings };
}

function matchTarget(tokens, start, pattern, context) {
  if (!pattern.length || start + pattern.length > tokens.length) return null;
  let bindings = {};
  for (let offset = 0; offset < pattern.length; offset += 1) {
    if (pattern[offset].type === "boundary") return null;
    bindings = tokenMatcher(pattern[offset], tokens[start + offset], context, bindings);
    if (!bindings) return null;
  }
  return bindings;
}

function matchesLeft(
  tokens,
  index,
  pattern,
  context,
  bindings,
  prosody = null,
  domain = "adjacent",
  limit = null,
  junctures = null
) {
  const floor = limit === null ? 0 : Math.max(0, limit);
  const walk = (cursor, offset, next) => {
    if (offset < 0) return next;
    const item = pattern[offset];
    if (item.type === "boundary") {
      if (item.value === "+" ? !junctures?.has(cursor) : cursor !== 0) return null;
      return walk(cursor, offset - 1, next);
    }
    if (item.type === "stress") {
      if (!prosody || prosody.stress[cursor] !== item.value) return null;
      return walk(cursor, offset - 1, next);
    }
    if (item.type === "syllable") {
      if (!prosody || !prosody.boundaries.has(cursor)) return null;
      return walk(cursor, offset - 1, next);
    }
    if (cursor <= floor) return null;
    if (domain === "adjacent") {
      const matched = tokenMatcher(item, tokens[cursor - 1], context, next);
      return matched ? walk(cursor - 1, offset - 1, matched) : null;
    }
    // A widened domain lets the environment skip segments. Try matches nearest
    // first, but on failure backtrack: the nearest token can bind an alpha
    // variable to a value no later atom can share, while a further token can
    // satisfy the whole side.
    for (let scan = cursor - 1; scan >= floor; scan -= 1) {
      const matched = tokenMatcher(item, tokens[scan], context, next);
      if (!matched) continue;
      const result = walk(scan, offset - 1, matched);
      if (result) return result;
    }
    return null;
  };
  return walk(index, pattern.length - 1, { ...bindings });
}

function matchesRight(
  tokens,
  index,
  pattern,
  context,
  bindings,
  prosody = null,
  domain = "adjacent",
  limit = null,
  junctures = null
) {
  const ceiling = limit === null ? tokens.length : Math.min(tokens.length, limit);
  const walk = (cursor, offset, next) => {
    if (offset >= pattern.length) return next;
    const item = pattern[offset];
    if (item.type === "boundary") {
      if (item.value === "+" ? !junctures?.has(cursor) : cursor !== tokens.length) return null;
      return walk(cursor, offset + 1, next);
    }
    if (item.type === "stress") {
      if (!prosody || prosody.stress[cursor] !== item.value) return null;
      return walk(cursor, offset + 1, next);
    }
    if (item.type === "syllable") {
      if (!prosody || !prosody.boundaries.has(cursor)) return null;
      return walk(cursor, offset + 1, next);
    }
    if (cursor >= ceiling) return null;
    if (domain === "adjacent") {
      const matched = tokenMatcher(item, tokens[cursor], context, next);
      return matched ? walk(cursor + 1, offset + 1, matched) : null;
    }
    for (let scan = cursor; scan < ceiling; scan += 1) {
      const matched = tokenMatcher(item, tokens[scan], context, next);
      if (!matched) continue;
      const result = walk(scan + 1, offset + 1, matched);
      if (result) return result;
    }
    return null;
  };
  return walk(index, 0, { ...bindings });
}

function targetCandidates(atom, context) {
  if (!atom) return [];
  if (atom.type === "literal") return [atom.value];
  if (atom.type === "class") return atom.value === "V" ? [...context.vowels] : [...context.consonants];
  if (atom.type === "set") return [...atom.values];
  if (atom.type === "feature") return context.featureMembers(atom.terms);
  return [];
}

export function compileRule(notation, context, options = {}) {
  const { allowStressChange = false } = options;
  const source = String(notation || "").trim();
  if (!source) return { ok: false, empty: true, error: "Empty rule." };
  const arrow = source.match(/→|->|>/);
  if (!arrow) return { ok: false, error: "Use “>” between the input and the output (for example p > f)." };
  const arrowIndex = arrow.index;
  const targetText = source.slice(0, arrowIndex).trim();
  const rightSide = source.slice(arrowIndex + arrow[0].length).trim();
  if (!targetText) return { ok: false, error: "The input side of the rule is empty." };
  // A second arrow is a chained rule, not part of the output. Without this
  // guard "a > b > c" compiles as the literal output "b → c" and silently
  // produces an uncharted segment in every test.
  if (/→|->|>/u.test(rightSide)) {
    return {
      ok: false,
      error:
        "Use exactly one arrow between the input and the output. Split chained changes into separate rules (a > b, then b > c), not a > b > c.",
    };
  }

  let outputText = rightSide;
  let environment = null;
  const slashIndex = rightSide.indexOf("/");
  if (slashIndex !== -1) {
    outputText = rightSide.slice(0, slashIndex).trim();
    environment = rightSide.slice(slashIndex + 1).trim();
    if (!environment) return { ok: false, error: "The environment after “/” is empty." };
    if (!environment.includes("_")) {
      return { ok: false, error: "The environment needs an underscore, for example / V _ V." };
    }
    if ((environment.match(/_/g) || []).length > 1) {
      return { ok: false, error: "Use exactly one underscore to mark the focus of the change." };
    }
  }

  // ∅ (or 0) on the input side is an insertion: the rule adds the output at
  // a zero-width point in the environment instead of rewriting a segment.
  const warnings = [];
  const isInsertion = targetText === "∅" || targetText === "0";
  const target = isInsertion
    ? { ok: true, pattern: [] }
    : parsePattern(targetText, context, {
        role: "input",
        allowStress: allowStressChange,
        allowSyllable: false,
      });
  if (!target.ok) return target;
  warnings.push(...(target.warnings || []));

  // A stress mark on the input side is a condition on the segment that follows
  // it. Pull those atoms out so the rest of the compiler still sees a pattern
  // of segments only; `stressInput` is aligned with the cleaned target atoms.
  const stressInput = [];
  const cleanTarget = [];
  let pendingInputStress = null;
  for (const atom of target.pattern) {
    if (atom.type === "stress") {
      pendingInputStress = atom.value;
      continue;
    }
    cleanTarget.push(atom);
    stressInput.push(pendingInputStress);
    pendingInputStress = null;
  }
  if (pendingInputStress) {
    return { ok: false, error: "A stress mark on the input must be followed by a segment." };
  }
  target.pattern = cleanTarget;

  let replacement = [];
  let outputPattern = [];
  const stressOutput = [];
  let featureOutput = null;
  let echoOutput = false;
  if (outputText && outputText !== "∅" && outputText !== "0") {
    const parsedOutput = parsePattern(outputText, context, {
      allowBoundary: false,
      allowClass: false,
      allowSet: false,
      allowVariables: true,
      allowEcho: true,
      allowStress: allowStressChange,
      allowSyllable: false,
      role: "output",
    });
    if (!parsedOutput.ok) return parsedOutput;
    const cleanOutput = [];
    let pendingOutputStress = null;
    for (const atom of parsedOutput.pattern) {
      if (atom.type === "stress") {
        pendingOutputStress = atom.value;
        continue;
      }
      cleanOutput.push(atom);
      stressOutput.push(pendingOutputStress);
      pendingOutputStress = null;
    }
    if (pendingOutputStress) {
      return { ok: false, error: "A stress mark on the output must be followed by a segment." };
    }
    if (stressOutput.filter((value) => value === "ˈ").length > 1) {
      return { ok: false, error: "A rule can assign primary stress to only one output segment." };
    }
    parsedOutput.pattern = cleanOutput;
    const featureAtoms = parsedOutput.pattern.filter((item) => item.type === "feature");
    if (featureAtoms.length) {
      if (featureAtoms.length !== 1 || parsedOutput.pattern.length !== 1) {
        return {
          ok: false,
          error:
            "A feature change must be the whole output. Write one bundle like [+voice] or [αplace]; sounds, echoed classes, and feature changes cannot be combined.",
        };
      }
      if (featureAtoms[0].negated) {
        return {
          ok: false,
          error: "A feature output lists the features to set, not a negated set. Write [+voice], not [^+voice].",
        };
      }
      if (isInsertion) {
        return {
          ok: false,
          error: "A feature change needs a segment to change. Insertions still need a concrete sound like Ə.",
        };
      }
      if (target.pattern.length !== 1) {
        return {
          ok: false,
          error:
            "A feature change applies to exactly one matched segment. Write the rule so its input is a single sound, class, category, or feature bundle.",
        };
      }
      featureOutput = featureAtoms[0];
    } else {
      outputPattern = parsedOutput.pattern;
      // Echo atoms resolve per match from the tokens their paired input atoms
      // matched, so a constant replacement exists only for echo-free rules.
      echoOutput = outputPattern.some((item) => item.type === "echo");
      if (!echoOutput) replacement = outputPattern.map((item) => item.value);
    }
  }

  let left = [];
  let right = [];
  if (environment) {
    const [leftText, rightText] = environment.split("_");
    if (leftText.trim()) {
      const parsedLeft = parsePattern(leftText, context, { allowBoundary: true, allowClass: true, allowProsody: true, role: "left environment" });
      if (!parsedLeft.ok) return parsedLeft;
      left = parsedLeft.pattern;
      warnings.push(...(parsedLeft.warnings || []));
    }
    if (rightText.trim()) {
      const parsedRight = parsePattern(rightText, context, { allowBoundary: true, allowClass: true, allowProsody: true, role: "right environment" });
      if (!parsedRight.ok) return parsedRight;
      right = parsedRight.pattern;
      warnings.push(...(parsedRight.warnings || []));
    }
  }

  // α-variables are shared across the input, both environment sides, and the
  // output. A variable must always name the same feature, and an output
  // variable must be bound by something the rule matches.
  const termsOf = (pattern) =>
    pattern.filter((atom) => atom.type === "feature").flatMap((atom) => atom.terms);
  const variableFeatures = new Map();
  const boundVariables = new Set();
  let variableError = "";
  const noteVariable = (term, bound) => {
    if (variableError || term.kind !== "var") return;
    const existing = variableFeatures.get(term.variable);
    if (existing && existing !== term.feature) {
      variableError = `The variable ${term.variable} is used for both ${existing} and ${term.feature}. A variable must always name the same feature.`;
      return;
    }
    variableFeatures.set(term.variable, term.feature);
    if (bound) boundVariables.add(term.variable);
  };
  for (const term of [...termsOf(target.pattern), ...termsOf(left), ...termsOf(right)]) {
    noteVariable(term, true);
  }
  if (featureOutput) {
    for (const term of featureOutput.terms) noteVariable(term, false);
    if (!variableError) {
      for (const term of featureOutput.terms) {
        if (term.kind === "var" && !boundVariables.has(term.variable)) {
          variableError = `The variable ${term.variable} is not bound anywhere in the input or environment, so the output has nothing to copy.`;
          break;
        }
      }
    }
  }
  if (variableError) return { ok: false, error: variableError };

  // Echo outputs pair with the input: the k-th output echo of one class,
  // category, or chart class copies the segment matched by the k-th input atom
  // of the same kind. Every echo needs an input atom to point at, and a rule
  // that echoes each match into its own place changes nothing, which is
  // almost always a confusion worth failing loudly on.
  const echoes = outputPattern.map((atom) =>
    atom.type === "echo"
      ? { echo: atom.kind, name: atom.name || "", suffix: atom.suffix || "", inputIndex: -1 }
      : { echo: null, value: atom.value }
  );
  if (echoOutput) {
    if (isInsertion) {
      return {
        ok: false,
        error: "An insertion adds segments nothing in the input matched, so it cannot echo. Write the output sounds out instead (∅ > aː).",
      };
    }
    const sourcesByKind = new Map();
    target.pattern.forEach((atom, index) => {
      const kind =
        atom.type === "class"
          ? atom.value === "V"
            ? "V"
            : "C"
          : atom.type === "set" && (atom.fromCategory || atom.fromRef)
            ? String(atom.fromCategory || atom.fromRef).toLowerCase()
            : "";
      if (!kind) return;
      if (!sourcesByKind.has(kind)) sourcesByKind.set(kind, []);
      sourcesByKind.get(kind).push(index);
    });
    const cursorByKind = new Map();
    let previous = -1;
    let identity = echoes.length === target.pattern.length;
    for (const [index, atom] of outputPattern.entries()) {
      if (atom.type !== "echo") {
        identity = false;
        continue;
      }
      if (atom.suffix) identity = false;
      const kind = atom.kind === "set" ? (atom.name || "").toLowerCase() : atom.kind;
      const sources = sourcesByKind.get(kind) || [];
      if (!sources.length) {
        return {
          ok: false,
          error: `The output echoes ${echoKindLabel(atom)}, but the input never matches one. An echo copies a segment the input matched — write a concrete sound when there is nothing to copy.`,
        };
      }
      const used = cursorByKind.get(kind) || 0;
      if (used >= sources.length) {
        return {
          ok: false,
          error: `The output echoes ${echoKindLabel(atom)} more often than the input matches it. Echoes pair with class (V, C), category, and chart-class atoms in the input, in order.`,
        };
      }
      const source = sources[used];
      cursorByKind.set(kind, used + 1);
      echoes[index].inputIndex = source;
      if (source <= previous) identity = false;
      previous = source;
    }
    if (identity) {
      return {
        ok: false,
        error:
          "The output echoes every matched segment in its own place, so the rule changes nothing. To swap two segments of one class, write them out (k t > t k); different classes reorder as C V > V C.",
      };
    }
  }

  // A constant feature change on a literal input can be checked now: if the
  // mutated bundle has no exact charted match, the rule would fail on every
  // application. Class and category inputs may have some candidates that
  // work, so those only warn.
  if (featureOutput && !variableFeatures.size) {
    const resolutionTarget = context.allowSyntheticOutputs ? "a usable surface sound" : "a charted sound";
    const candidates = targetCandidates(target.pattern[0], context);
    const failures = [];
    for (const sound of candidates) {
      const bundle = context.features.bundleFor(sound);
      if (!bundle) continue;
      const applied = applyFeatureTerms(bundle, featureOutput.terms, {});
      if (!applied.ok) {
        failures.push({ sound, error: applied.error });
        continue;
      }
      const resolved = context.resolveBundle(applied.bundle, sound);
      if (!resolved.ok) failures.push({ sound, error: resolved.error });
    }
    if (failures.length && failures.length === candidates.length) {
      return {
        ok: false,
        error: `The feature change ${describeTerms(featureOutput.terms)} cannot produce ${resolutionTarget} for any possible input. ${failures[0].error}`,
      };
    }
    if (failures.length && target.pattern[0]?.type === "literal") {
      return {
        ok: false,
        error: `The feature change ${describeTerms(featureOutput.terms)} on “${target.pattern[0].value}” cannot land on ${resolutionTarget}. ${failures[0].error}`,
      };
    }
    if (failures.length) {
      warnings.push(
        `The feature change ${describeTerms(featureOutput.terms)} has no result for ${failures
          .map((failure) => `“${failure.sound}”`)
          .join(", ")}. ${failures[0].error}`
      );
    }
  }

  // Feature queries enumerate charted sounds with a known bundle. A custom
  // symbol without an override is silently invisible to them, which is easy to
  // mistake for "the rule does not apply here". Warn once per rule instead.
  const featureQueries = [...target.pattern, ...left, ...right].filter((atom) => atom.type === "feature");
  if (featureQueries.length) {
    const missingBundles = context.chart.filter((sound) => !context.features.bundleFor(sound));
    if (missingBundles.length) {
      const list = missingBundles.map((sound) => `“${sound}”`).join(", ");
      warnings.push(
        `Feature queries cannot see ${list}: no feature bundle is known. Add an override in Phonology → Features, or name the sound literally.`
      );
    }
  }

  // Stress marks are inert when the language has no stress system. Warn once
  // instead of letting the rule look valid but never match.
  if (
    left.some((atom) => atom.type === "stress") ||
    right.some((atom) => atom.type === "stress") ||
    stressInput.some(Boolean) ||
    stressOutput.some(Boolean)
  ) {
    if ((context.stressSystem || "none") === "none") {
      warnings.push(
        "This language has no stress system, so stress marks (ˈ, ˌ) cannot match or assign stress. Choose one in Phonotactics → Stress."
      );
    } else if (!context.stressVisible) {
      // Allophony contexts keep stress visible even in phonetic scope, so this
      // warning belongs to sound changes only: there the mark is truly inert.
      warnings.push(
        "Stress marks only match in phonemic scope. Set the scope to “Phonemic” in Phonotactics → Stress, or this rule will never see input stress; output marks still write the field but stay hidden in /…/."
      );
    }
  }

  // A literal sound that no chart in the context can produce can never match
  // a charted form, so the rule would sit valid-but-inert. `known` is the
  // tokenizer's alphabet: chart phonemes plus their bases plus the surface
  // allophones earlier allophony rules produce, so a fed rule sees the symbol
  // it actually receives. Compact template writing makes this easy to hit:
  // "CV > x" reads here as the literal sounds C and V, while phonotactics
  // templates treat the same letters as classes. Chart classes already fail
  // loudly; literal inputs and outputs get a warning.
  const known = new Set(context.known);
  const unchartedOf = (pattern) => {
    const found = new Set();
    for (const atom of pattern) {
      if (atom.type !== "literal") continue;
      if (!known.has(atom.value)) found.add(atom.value);
    }
    return found;
  };
  const unchartedInput = unchartedOf(target.pattern);
  const unchartedEnv = new Set([...unchartedOf(left), ...unchartedOf(right)]);
  const unchartedOutput = unchartedOf(outputPattern);
  if (unchartedInput.size) {
    const list = [...unchartedInput].map((sound) => `“${sound}”`).join(", ");
    let message = `The input ${unchartedInput.size === 1 ? "sound" : "sounds"} ${list} ${
      unchartedInput.size === 1 ? "is" : "are"
    } not in the charted ancestry, so the rule cannot match a charted form. Add ${
      unchartedInput.size === 1 ? "it" : "them"
    } to a Phonology chart, or check the spelling.`;
    if (unchartedInput.has("C") || unchartedInput.has("V")) {
      message += " Classes need spaces in rules (“C V > x”); compact class writing works only in phonotactics templates.";
    }
    warnings.push(message);
  } else if (unchartedEnv.size) {
    const list = [...unchartedEnv].map((sound) => `“${sound}”`).join(", ");
    warnings.push(
      `The environment ${unchartedEnv.size === 1 ? "sound" : "sounds"} ${list} ${
        unchartedEnv.size === 1 ? "is" : "are"
      } not in the charted ancestry, so the rule cannot apply to a charted form.`
    );
  }
  // Outputs need the same check: an uncharted literal silently creates a
  // segment no chart contains, so "p > θ" looks valid but yields off-chart
  // phonemes. The input warning already names a sound that appears on both
  // sides, so only report output-only additions here.
  const unchartedNewOutput = [...unchartedOutput].filter((sound) => !unchartedInput.has(sound));
  if (unchartedNewOutput.length) {
    const list = unchartedNewOutput.map((sound) => `“${sound}”`).join(", ");
    warnings.push(
      `The output ${unchartedNewOutput.length === 1 ? "sound" : "sounds"} ${list} ${
        unchartedNewOutput.length === 1 ? "is" : "are"
      } not in the charted ancestry, so the rule would produce an uncharted segment. Add ${
        unchartedNewOutput.length === 1 ? "it" : "them"
      } to a Phonology chart, or check the spelling.`
    );
  }

  return {
    ok: true,
    warnings: [...new Set(warnings)],
    rule: {
      source,
      target: target.pattern,
      replacement: echoOutput ? null : replacement,
      featureOutput,
      echoOutput,
      echoes,
      left,
      right,
      stressInput,
      stressOutput,
      stressChange: stressInput.some(Boolean) || stressOutput.some(Boolean),
      environment: environment ? environment.trim() : "",
      needsProsody:
        stressInput.some(Boolean) ||
        [...target.pattern, ...left, ...right].some(
          (atom) => atom.type === "stress" || atom.type === "syllable"
        ),
    },
  };
}

// Bounds of the syllable that contains a match. Insertions sit between
// segments, so prefer the syllable beginning at that point, then the one
// ending there. Returns null when the word has no syllable covering the match,
// in which case the caller falls back to the whole word.
function syllableBoundsAt(start, end, prosody) {
  const syllables = prosody?.syllables || [];
  let record = syllables.find((syllable) => start >= syllable.start && start < syllable.end);
  if (!record && start === end) {
    record =
      syllables.find((syllable) => syllable.start === start) ||
      syllables.find((syllable) => syllable.end === start);
  }
  return record ? { start: record.start, end: record.end } : null;
}

function findRuleMatches(tokens, compiled, context, junctures = null, wordStress = null) {
  const matches = [];
  const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
  const domain =
    compiled.domain === "word" || compiled.domain === "syllable" ? compiled.domain : "adjacent";
  // Stress and syllable-edge atoms need the word's prosody. It is computed
  // once per call and reused at every candidate position. A widened domain
  // also needs it, because "syllable" is defined by these records.
  const prosody =
    compiled.needsProsody || domain !== "adjacent"
      ? context.prosodyFor(tokens, cuts, wordStress)
      : null;
  const boundsFor = (start, end) => {
    if (domain === "word") return null;
    if (domain === "syllable") return syllableBoundsAt(start, end, prosody);
    return null;
  };
  // An empty target is an insertion. The match sits between two segments, so
  // the environment is checked at every boundary, including before the first
  // and after the last segment. α-variables can only come from the
  // environment here; an output variable in an insertion is rejected at
  // compile time.
  if (!compiled.target.length) {
    for (let index = 0; index <= tokens.length; index += 1) {
      const bounds = boundsFor(index, index);
      let bindings = matchesLeft(
        tokens,
        index,
        compiled.left,
        context,
        {},
        prosody,
        domain,
        bounds ? bounds.start : null,
        cuts
      );
      if (!bindings) continue;
      bindings = matchesRight(
        tokens,
        index,
        compiled.right,
        context,
        bindings,
        prosody,
        domain,
        bounds ? bounds.end : null,
        cuts
      );
      if (!bindings) continue;
      matches.push({
        start: index,
        end: index,
        replacement: compiled.replacement,
        bindings,
        // Insertion after a `+ _` environment belongs to the morpheme on the
        // right; the boundary must stay before the inserted material.
        afterJuncture:
          compiled.left.at(-1)?.type === "boundary" && compiled.left.at(-1)?.value === "+",
      });
    }
    return matches;
  }
  let index = 0;
  while (index < tokens.length) {
    let bindings = matchTarget(tokens, index, compiled.target, context);
    if (
      bindings &&
      compiled.stressInput?.some(
        (value, offset) => value && (!prosody || prosody.stress[index + offset] !== value)
      )
    ) {
      bindings = null;
    }
    if (!bindings) {
      index += 1;
      continue;
    }
    const bounds = boundsFor(index, index + compiled.target.length);
    bindings = matchesLeft(
      tokens,
      index,
      compiled.left,
      context,
      bindings,
      prosody,
      domain,
      bounds ? bounds.start : null,
      cuts
    );
    if (!bindings) {
      index += 1;
      continue;
    }
    bindings = matchesRight(
      tokens,
      index + compiled.target.length,
      compiled.right,
      context,
      bindings,
      prosody,
      domain,
      bounds ? bounds.end : null,
      cuts
    );
    if (!bindings) {
      index += 1;
      continue;
    }
    matches.push({
      start: index,
      end: index + compiled.target.length,
      replacement: compiled.replacement,
      bindings,
    });
    index += compiled.target.length;
  }
  return matches;
}

function shortList(values, limit = 5) {
  const shown = values.slice(0, limit).map((value) => `“${value}”`);
  const rest = values.length - shown.length;
  return rest > 0 ? [...shown, "…"].join(", ") : shown.join(", ");
}

// Human-readable form of a compiled pattern, used when explaining why a rule
// never matched. Truncation keeps feature bundles (which expand to many
// sounds) readable.
function describePattern(pattern) {
  if (!pattern || !pattern.length) return "∅";
  return pattern
    .map((atom) => {
      if (atom.type === "literal") return `“${atom.value}”`;
      if (atom.type === "boundary") return atom.value;
      if (atom.type === "stress") return atom.value;
      if (atom.type === "syllable") return ".";
      if (atom.type === "class") return atom.value;
      if (atom.type === "set") {
        const body = shortList(atom.values);
        return atom.negated ? `^[${body}]` : `[${body}]`;
      }
      if (atom.type === "feature") return describeTerms(atom.terms);
      return "?";
    })
    .join(" ");
}

// Where did the rule fail to match? The derivation already says "unchanged";
// this names the stage that blocked it — no target match, an environment side
// that never holds — so a rule with zero matches is debuggable instead of
// silent. Returns "" whenever the rule actually matches somewhere, or when no
// diagnosis is possible, so callers can attach it only to inert rules.
export function explainRuleMiss(tokens, compiled, context, junctures = null, wordStress = null) {
  if (!compiled || !Array.isArray(compiled.target)) return "";
  const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
  const left = compiled.left || [];
  const right = compiled.right || [];
  const hasLeft = left.length > 0;
  const hasRight = right.length > 0;
  const prosody = compiled.needsProsody ? context.prosodyFor(tokens, cuts, wordStress) : null;
  const unit = (count) => `${count} ${count === 1 ? "place" : "places"}`;

  // Insertions are zero-width: both environment sides must hold at one point.
  if (!compiled.target.length) {
    if (!hasLeft && !hasRight) return "";
    let leftOk = 0;
    for (let index = 0; index <= tokens.length; index += 1) {
      const bindings = matchesLeft(tokens, index, left, context, {}, prosody, "adjacent", null, cuts);
      if (!bindings) continue;
      leftOk += 1;
      if (matchesRight(tokens, index, right, context, bindings, prosody, "adjacent", null, cuts)) return "";
    }
    if (!hasLeft) return `No insertion point satisfies the right environment (${describePattern(right)}).`;
    if (!hasRight) return `No insertion point satisfies the left environment (${describePattern(left)}).`;
    if (!leftOk) return `No insertion point satisfies the left environment (${describePattern(left)}).`;
    return `The left environment (${describePattern(left)}) holds at ${unit(leftOk)} insertion points, but the right environment (${describePattern(right)}) never holds at one of them.`;
  }

  let targetHits = 0;
  let stressMisses = 0;
  let leftOk = 0;
  for (let index = 0; index < tokens.length; index += 1) {
    let bindings = matchTarget(tokens, index, compiled.target, context);
    if (!bindings) continue;
    targetHits += 1;
    if (
      compiled.stressInput?.some(
        (value, offset) => value && (!prosody || prosody.stress[index + offset] !== value)
      )
    ) {
      stressMisses += 1;
      continue;
    }
    bindings = matchesLeft(tokens, index, left, context, bindings, prosody, "adjacent", null, cuts);
    if (!bindings) continue;
    leftOk += 1;
    if (
      matchesRight(
        tokens,
        index + compiled.target.length,
        right,
        context,
        bindings,
        prosody,
        "adjacent",
        null,
        cuts
      )
    )
      return "";
  }
  if (!targetHits) {
    const form = tokens.join("") || "∅";
    return `The input (${describePattern(compiled.target)}) matches no part of “${form}”.`;
  }
  if (stressMisses === targetHits) {
    return `The input matches at ${unit(targetHits)}, but its stress marks do not (check the mark and that phonemic scope is enabled).`;
  }
  if (hasLeft && !leftOk) {
    return `The input matches at ${unit(targetHits)}, but the left environment (${describePattern(left)}) always fails there.`;
  }
  if (hasRight) {
    if (!hasLeft) {
      return `The input matches at ${unit(targetHits)}, but the right environment (${describePattern(right)}) fails at each of them.`;
    }
    return `The input and left environment match at ${unit(leftOk)}, but the right environment (${describePattern(right)}) fails at each of them.`;
  }
  return "";
}

// A feature output is a delta on the matched segment, not a complete bundle.
// Sound-change contexts resolve it against this generation's chart, so a change
// like n > [αplace] stays phonemic. Allophony contexts may synthesize an
// off-chart surface symbol after the chart lookup fails.
export function replacementForMatch(tokens, match, compiled, context) {
  if (!compiled?.featureOutput) {
    if (compiled?.echoOutput) {
      // Echo atoms copy the tokens their paired input atoms matched, gluing
      // any recorded suffix (the length mark in V > Vː) onto each copy.
      const replacement = [];
      for (const echo of compiled.echoes) {
        if (!echo.echo) {
          replacement.push(echo.value);
          continue;
        }
        const token = tokens[match.start + echo.inputIndex];
        if (token == null) {
          const label = compiled.source ? `“${compiled.source}” ` : "";
          return {
            ok: false,
            error: `${label}The output echoes input segment ${echo.inputIndex + 1}, but the match does not reach it.`,
          };
        }
        replacement.push(echo.suffix ? token + echo.suffix : token);
      }
      return { ok: true, replacement };
    }
    return { ok: true, replacement: match.replacement || compiled?.replacement || [] };
  }
  if (match.end - match.start !== 1) {
    return { ok: false, error: "A feature change must apply to exactly one segment." };
  }
  const sound = tokens[match.start];
  const bundle = context.features.bundleFor(sound);
  if (!bundle) {
    return {
      ok: false,
      error: `No feature bundle is known for “${sound}”. Add an override for it in Phonology → Features.`,
    };
  }
  const applied = applyFeatureTerms(bundle, compiled.featureOutput.terms, match.bindings || {});
  if (!applied.ok) return { ok: false, error: applied.error };
  const resolved = context.resolveBundle(applied.bundle, sound);
  if (!resolved.ok) {
    const label = compiled.source ? `“${compiled.source}”` : "The rule";
    return { ok: false, error: `${label}: “${sound}” → ${resolved.error}` };
  }
  return { ok: true, replacement: [resolved.sound], sound: resolved.sound };
}

// Move zero-width morpheme cuts through a set of edits. A cut before an edit
// stays before it, a cut after an edit shifts by the length change, and a cut
// strictly inside a rewritten span disappears with the segments it separated.
// An insertion at a cut attaches to the left morpheme by default; a `+ _`
// environment explicitly places it on the right instead.
function shiftJunctures(junctures, changes) {
  const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
  const output = new Set();
  for (const boundary of cuts) {
    if (boundary <= 0) continue;
    // Changes use the original token coordinates, so compare against the
    // boundary in those coordinates and accumulate the displacement.
    let shift = 0;
    let dropped = false;
    for (const change of changes) {
      const width = change.end - change.start;
      const replacementLength = change.replacement?.length || 0;
      if (width === 0) {
        if (boundary > change.start || (boundary === change.start && !change.afterJuncture)) {
          shift += replacementLength;
        }
        continue;
      }
      if (boundary > change.start && boundary < change.end) {
        dropped = true;
        break;
      }
      if (boundary >= change.end) shift += replacementLength - width;
    }
    if (!dropped) output.add(boundary + shift);
  }
  return output;
}

function dropEdgeJunctures(junctures, length) {
  junctures.delete(0);
  junctures.delete(length);
  return junctures;
}

// Apply the stress marks written on a rule's input and output sides. Input
// marks clear the origin syllable they condition on; output marks assign the
// origin of the segment they precede. Indices stay in source-syllable
// coordinates, so the final remap projects them onto the daughter's syllables.
function nextStressForChanges(wordStress, changes, origins) {
  let primary = wordStress?.primary ?? null;
  const secondary = new Set(wordStress?.secondary || []);
  for (const change of changes) {
    const rule = change.rule;
    if (!rule?.stressChange) continue;
    for (const [offset, mark] of (rule.stressInput || []).entries()) {
      if (!mark) continue;
      const sourceIndex = origins?.[change.start + offset];
      if (sourceIndex == null) continue;
      if (mark === "ˈ" && primary === sourceIndex) primary = null;
      else if (mark === "ˌ") secondary.delete(sourceIndex);
    }
    for (const [offset, mark] of (rule.stressOutput || []).entries()) {
      if (!mark) continue;
      const sourceIndex = change.originLabels?.[offset];
      if (sourceIndex == null) continue;
      if (mark === "ˈ") {
        primary = sourceIndex;
        secondary.delete(sourceIndex);
      } else {
        secondary.add(sourceIndex);
      }
    }
  }
  return normalizeWordStress({ primary, secondary: [...secondary] });
}

function sameStressRecord(left, right) {
  return JSON.stringify(normalizeWordStress(left)) === JSON.stringify(normalizeWordStress(right));
}

// Give each output segment the syllable origin of the input segment it came
// from. Echo outputs name that input explicitly; one-to-one rewrites keep the
// matching position; insertions and untraceable rewrites carry no origin.
function originsForReplacement(tokens, match, compiled, replacement, origins) {
  if (!origins) return null;
  const width = match.end - match.start;
  if (!width) return replacement.map(() => null);
  if (compiled?.echoOutput && Array.isArray(compiled.echoes)) {
    return compiled.echoes.map((echo) =>
      echo.echo ? origins[match.start + echo.inputIndex] ?? null : null
    );
  }
  if (compiled?.featureOutput) return replacement.map(() => origins[match.start] ?? null);
  if (replacement.length === width) {
    return replacement.map((_, offset) => origins[match.start + offset] ?? null);
  }
  return replacement.map(() => origins[match.start] ?? null);
}

export function applyRule(tokens, compiled, context, junctures = null, wordStress = null, origins = null) {
  const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
  const matches = findRuleMatches(tokens, compiled, context, cuts, wordStress);
  if (!matches.length) {
    return {
      tokens: [...tokens],
      junctures: dropEdgeJunctures(new Set(cuts), tokens.length),
      origins: origins ? [...origins] : null,
      stress: wordStress,
      changed: false,
    };
  }
  const output = [];
  const changes = [];
  let cursor = 0;
  for (const match of matches) {
    const resolved = replacementForMatch(tokens, match, compiled, context);
    if (!resolved.ok) {
      return {
        tokens: [...tokens],
        junctures: dropEdgeJunctures(new Set(cuts), tokens.length),
        origins: origins ? [...origins] : null,
        stress: wordStress,
        changed: false,
        error: resolved.error,
      };
    }
    changes.push({
      ...match,
      rule: compiled,
      replacement: resolved.replacement,
      originLabels: originsForReplacement(tokens, match, compiled, resolved.replacement, origins),
    });
    output.push(...tokens.slice(cursor, match.start), ...resolved.replacement);
    cursor = match.end;
  }
  output.push(...tokens.slice(cursor));
  const outputOrigins = [];
  if (origins) {
    let originCursor = 0;
    for (const change of changes) {
      outputOrigins.push(...origins.slice(originCursor, change.start), ...(change.originLabels || []));
      originCursor = change.end;
    }
    outputOrigins.push(...origins.slice(originCursor));
  }
  const outputJunctures = dropEdgeJunctures(shiftJunctures(cuts, changes), output.length);
  const outputStress = nextStressForChanges(wordStress, changes, origins);
  // A feature delta can match a segment and leave its bundle unchanged, and a
  // literal rule can rewrite a sound to itself. Neither is a surface change, so
  // the derivation should not present it as one. Losing a cut during a rewrite
  // or moving a stress mark is still a change.
  return {
    tokens: output,
    junctures: outputJunctures,
    origins: origins ? outputOrigins : null,
    stress: outputStress,
    changed:
      !sameTokens(tokens, output) ||
      !sameJunctures(cuts, outputJunctures) ||
      !sameStressRecord(wordStress, outputStress),
  };
}

// Compile a language's rules into top-level groups and their sequential
// children. Labels are the display numbers (1, 1.1, 1.2, 2, ...).
export function compileRuleStages(rules, context) {
  const numbers = ruleNumberMap(rules);
  return ruleGroups(rules).map((group) => ({
    rule: group.rule,
    label: numbers.get(group.rule.id),
    compiled: compileRule(group.rule.notation, context, { allowStressChange: true }),
    children: group.children.map((child) => ({
      rule: child,
      label: numbers.get(child.id),
      compiled: compileRule(child.notation, context, { allowStressChange: true }),
    })),
  }));
}

// The cognate explorer derives one ancestor word in every language it reaches.
// The chain is the ordered set of rules on the path strictly below the source:
// the source's own rules are already baked into its recorded forms, and each
// later language applies its own rules to what it receives — the same
// convention the inherited check uses for a single step, extended down the
// tree. Languages outside the source's line of descent have no chain.
export function compileChainFrom(project, sourceId, targetId, { contextFor, stagesFor } = {}) {
  const lineage = getLineage(project, targetId);
  const sourceIndex = lineage.findIndex((language) => language.id === sourceId);
  if (sourceIndex === -1) {
    return { ok: false, reason: "not-descended", lineage, stages: [], context: null };
  }
  const context = contextFor ? contextFor(targetId) : contextForLanguage(project, targetId);
  // Each generation's rules belong to that generation: its own categories
  // (and its own place in the lineage) decide what `N` or `back` means there.
  // Compiling every stage with the target's categories made an ancestor's rule
  // change meaning when a later language redefined a category.
  const stages = lineage.slice(sourceIndex + 1).map((language) => {
    const stageContext =
      language.id === targetId ? context : contextFor ? contextFor(language.id) : contextForLanguage(project, language.id);
    return {
      language,
      context: stageContext,
      groups: stagesFor ? stagesFor(language, stageContext) : compileRuleStages(language.soundChanges, stageContext),
    };
  });
  return { ok: true, reason: "", lineage, sourceIndex, stages, context };
}

// A single render asks for many chains: the matrix, the trace, and the
// correspondence table all want the same contexts and compiled rule stages.
// Cache them per project for one compiler's lifetime. Callers create a new
// compiler after a change to the project's languages or rules.
export function createChainCompiler(project) {
  const contexts = new Map();
  const compiledStages = new Map();
  const contextFor = (languageId) => {
    if (!contexts.has(languageId)) contexts.set(languageId, contextForLanguage(project, languageId));
    return contexts.get(languageId);
  };
  const stagesFor = (language, context) => {
    if (!compiledStages.has(language.id)) {
      compiledStages.set(language.id, compileRuleStages(language.soundChanges, context));
    }
    return compiledStages.get(language.id);
  };
  return {
    contextFor,
    compileChainFrom: (sourceId, targetId) =>
      compileChainFrom(project, sourceId, targetId, { contextFor, stagesFor }),
  };
}

// Top-level rules all match the frozen ancestral form. Their edits are
// combined in one pass, so the order of the list never changes which rules
// apply. Two top-level rules that touch the same part of the form are a
// conflict: the derivation stops with an error instead of guessing an order.
function applyParallel(
  tokens,
  groups,
  context,
  gloss = "",
  junctures = null,
  optionalRuleIds = new Set(),
  diagnostics = true,
  wordStress = null,
  origins = null
) {
  const cuts = junctures instanceof Set ? junctures : new Set(junctures || []);
  const entries = [];
  for (const group of groups) {
    const optionalSkipped = group.rule.optional === true && !optionalRuleIds.has(group.rule.id);
    const excepted = !optionalSkipped && ruleExceptsGloss(group.rule, gloss);
    const matches =
      optionalSkipped || excepted
        ? []
        : findRuleMatches(tokens, group.compiled.rule, context, cuts, wordStress);
    const entry = { group, matches, excepted, optionalSkipped };
    // A rule that matched nothing gets a diagnosis instead of a bare
    // "0 matches" — the tester shows this under its entry in the step list.
    // An exception is a deliberate skip, not a failed match, so it needs no
    // diagnosis. Data-only passes turn diagnostics off: they still need the
    // match counts, but not the prose explaining a miss.
    if (diagnostics && !optionalSkipped && !excepted && !matches.length) {
      entry.debug = explainRuleMiss(tokens, group.compiled.rule, context, cuts, wordStress) || "";
    }
    entries.push(entry);
  }
  const changes = [];
  for (const entry of entries) {
    for (const match of entry.matches) changes.push({ ...match, entry });
  }
  changes.sort((a, b) => a.start - b.start || a.end - b.end);

  let furthest = null;
  for (const change of changes) {
    if (furthest && change.start < furthest.end) {
      const a = furthest.entry.group;
      const b = change.entry.group;
      return {
        ok: false,
        origins: origins ? [...origins] : null,
        stress: wordStress,
        error: `Rules ${a.label} (“${a.rule.notation}”) and ${b.label} (“${b.rule.notation}”) both change overlapping parts of the ancestral form “${joinSegments(tokens, cuts)}”. Make one of them sequential or make the rules mutually exclusive.`,
        // Structured conflict for the tester's one-click fix: turning the
        // later-overlapping rule into a sequential child of the earlier one
        // is the standard remedy.
        conflict: {
          firstId: a.rule.id,
          secondId: b.rule.id,
          firstLabel: a.label,
          secondLabel: b.label,
        },
        entries,
      };
    }
    if (!furthest || change.end > furthest.end) furthest = change;
  }

  if (!changes.length) {
    return {
      ok: true,
      tokens: [...tokens],
      junctures: dropEdgeJunctures(new Set(cuts), tokens.length),
      origins: origins ? [...origins] : null,
      stress: wordStress,
      changed: false,
      entries,
    };
  }
  for (const change of changes) {
    const resolved = replacementForMatch(tokens, change, change.entry.group.compiled.rule, context);
    if (!resolved.ok) {
      return { ok: false, origins: origins ? [...origins] : null, stress: wordStress, error: resolved.error, entries };
    }
    change.replacement = resolved.replacement;
    change.rule = change.entry.group.compiled.rule;
    change.originLabels = originsForReplacement(
      tokens,
      change,
      change.entry.group.compiled.rule,
      resolved.replacement,
      origins
    );
  }
  const output = [];
  const outputOrigins = [];
  let cursor = 0;
  let originCursor = 0;
  for (const change of changes) {
    output.push(...tokens.slice(cursor, change.start), ...change.replacement);
    if (origins) {
      outputOrigins.push(...origins.slice(originCursor, change.start), ...(change.originLabels || []));
      originCursor = change.end;
    }
    cursor = change.end;
  }
  output.push(...tokens.slice(cursor));
  if (origins) outputOrigins.push(...origins.slice(originCursor));
  const outputJunctures = dropEdgeJunctures(shiftJunctures(cuts, changes), output.length);
  const outputStress = nextStressForChanges(wordStress, changes, origins);
  return {
    ok: true,
    tokens: output,
    junctures: outputJunctures,
    origins: origins ? outputOrigins : null,
    stress: outputStress,
    changed:
      !sameTokens(tokens, output) ||
      !sameJunctures(cuts, outputJunctures) ||
      !sameStressRecord(wordStress, outputStress),
    entries,
  };
}

export function deriveStages(inputTokens, stages, context, options = {}) {
  let current = [...inputTokens];
  let currentJunctures = new Set(options.junctures || []);
  const steps = [];
  const errors = [];
  let fatal = false;
  const gloss = options.gloss || "";
  const diagnostics = options.diagnostics !== false;
  const optionalRuleIds = forcedRuleIds(options.optionalRuleIds);
  // The source word's lexical stress travels with the derivation so rules in
  // phonemic scope can condition on it. Segment origins tracked below also let
  // the final form carry that stress onto the daughter's own syllables.
  let currentStress = options.wordStress || null;
  const hasStressRules = stages.some((stage) =>
    (stage.groups || []).some(
      (group) =>
        group.compiled?.rule?.stressChange ||
        (group.children || []).some((child) => child.compiled?.rule?.stressChange)
    )
  );
  // Label the input tokens with the source language's syllables only when a
  // word carries stress or a rule can write it. Most derivations have neither,
  // and a matrix can derive thousands of cells, so skip the extra work there.
  let currentOrigins = null;
  if (currentStress || hasStressRules) {
    const sourceContext = options.sourceContext || context;
    const sourceProsody = sourceContext.prosodyFor(inputTokens, currentJunctures, null);
    currentOrigins = options.origins
      ? [...options.origins]
      : syllableOrigins(sourceProsody.syllables, inputTokens.length);
  }

  for (const stage of stages) {
    const languageName = stage.language?.name || "";
    const stageContext = stage.context || context;
    const groups = (stage.groups || []).filter((group) => group.rule.enabled !== false);
    if (!groups.length) continue;

    // Broken rules are reported but do not prevent other rules from running.
    // Empty rules are unfinished, so they produce a step but no hard error.
    const usable = [];
    for (const group of groups) {
      if (group.rule.optional === true && !optionalRuleIds.has(group.rule.id)) {
        // A skipped optional rule contributes an explanatory parallel entry,
        // even if its notation is broken; its children stay skipped below.
        usable.push(group);
        continue;
      }
      if (group.compiled.ok) {
        usable.push(group);
        continue;
      }
      steps.push({
        kind: "error",
        label: group.label,
        rule: group.rule,
        compiled: group.compiled,
        error: group.compiled.error,
        before: [...current],
        after: [...current],
        beforeJunctures: new Set(currentJunctures),
        afterJunctures: new Set(currentJunctures),
        changed: false,
        optional: group.rule.optional === true,
        languageName,
      });
      if (!group.compiled.empty) errors.push(group.compiled.error);
    }

    const before = [...current];
    const beforeJunctures = new Set(currentJunctures);
    const parallel = applyParallel(
      current,
      usable,
      stageContext,
      gloss,
      currentJunctures,
      optionalRuleIds,
      diagnostics,
      currentStress,
      currentOrigins
    );
    if (!parallel.ok) {
      steps.push({
        kind: "error",
        label: "anc",
        error: parallel.error,
        conflict: parallel.conflict || null,
        before,
        after: [...before],
        beforeJunctures,
        afterJunctures: new Set(beforeJunctures),
        changed: false,
        languageName,
      });
      errors.push(parallel.error);
      fatal = true;
      break;
    }

    if (usable.length) {
      steps.push({
        kind: "parallel",
        label: "anc",
        before,
        after: [...parallel.tokens],
        beforeJunctures,
        afterJunctures: parallel.junctures,
        changed: parallel.changed,
        entries: parallel.entries.map((entry) => ({
          id: entry.group.rule.id,
          label: entry.group.label,
          notation: entry.group.rule.notation,
          matches: entry.matches.length,
          excepted: entry.excepted === true,
          optional: entry.group.rule.optional === true,
          optionalSkipped: entry.optionalSkipped === true,
          rate: normalizeRuleRate(entry.group.rule.rate),
          debug: entry.debug || "",
        })),
        languageName,
      });
      current = parallel.tokens;
      currentJunctures = parallel.junctures;
      currentOrigins = parallel.origins || currentOrigins;
      currentStress = parallel.stress;
    }

    // Sequential children run after the whole ancestral pass, in display
    // order. They see the combined output of every top-level rule. A broken
    // parent is reported separately; it does not take its children down with
    // it, just as a broken flat rule never stopped the next rule.
    let stageFailed = false;
    for (const group of groups) {
      if (stageFailed) break;
      const parentOptionalSkipped =
        group.rule.optional === true && !optionalRuleIds.has(group.rule.id);
      for (const child of group.children) {
        if (child.rule.enabled === false) continue;
        const childOptionalSkipped =
          child.rule.optional === true && !optionalRuleIds.has(child.rule.id);
        if (parentOptionalSkipped || childOptionalSkipped) {
          steps.push({
            kind: "sequential",
            label: child.label,
            rule: child.rule,
            compiled: child.compiled,
            before: [...current],
            after: [...current],
            beforeJunctures: new Set(currentJunctures),
            afterJunctures: new Set(currentJunctures),
            changed: false,
            optional: child.rule.optional === true || parentOptionalSkipped,
            optionalSkipped: true,
            optionalParentSkipped: parentOptionalSkipped,
            languageName,
          });
          continue;
        }
        if (!child.compiled.ok) {
          steps.push({
            kind: "error",
            label: child.label,
            rule: child.rule,
            compiled: child.compiled,
            error: child.compiled.error,
            before: [...current],
            after: [...current],
            beforeJunctures: new Set(currentJunctures),
            afterJunctures: new Set(currentJunctures),
            changed: false,
            optional: child.rule.optional === true,
            languageName,
          });
          if (!child.compiled.empty) errors.push(child.compiled.error);
          continue;
        }
        if (ruleExceptsGloss(child.rule, gloss)) {
          steps.push({
            kind: "sequential",
            label: child.label,
            rule: child.rule,
            compiled: child.compiled,
            before: [...current],
            after: [...current],
            beforeJunctures: new Set(currentJunctures),
            afterJunctures: new Set(currentJunctures),
            changed: false,
            excepted: true,
            optional: child.rule.optional === true,
            languageName,
          });
          continue;
        }
        const result = applyRule(
          current,
          child.compiled.rule,
          stageContext,
          currentJunctures,
          currentStress,
          currentOrigins
        );
        if (result.error) {
          steps.push({
            kind: "error",
            label: child.label,
            rule: child.rule,
            compiled: child.compiled,
            error: result.error,
            before: [...current],
            after: [...current],
            beforeJunctures: new Set(currentJunctures),
            afterJunctures: new Set(currentJunctures),
            changed: false,
            optional: child.rule.optional === true,
            languageName,
          });
          errors.push(result.error);
          stageFailed = true;
          break;
        }
        // Just like the parallel pass, a sequential step that left the form
        // unchanged names why: never matched, or matched some other part? 
        steps.push({
          kind: "sequential",
          label: child.label,
          rule: child.rule,
          compiled: child.compiled,
          before: [...current],
          after: [...result.tokens],
          beforeJunctures: new Set(currentJunctures),
          afterJunctures: result.junctures,
          changed: result.changed,
          debug: result.changed
            ? ""
            : diagnostics
              ? explainRuleMiss(current, child.compiled.rule, stageContext, currentJunctures, currentStress) || ""
              : "",
          optional: child.rule.optional === true,
          rate: normalizeRuleRate(child.rule.rate),
          languageName,
        });
        current = result.tokens;
        currentJunctures = result.junctures;
        currentOrigins = result.origins || currentOrigins;
        currentStress = result.stress;
      }
    }
    if (stageFailed) {
      fatal = true;
      break;
    }
  }

  let stress = null;
  if (currentStress && currentOrigins) {
    const derivedProsody = context.prosodyFor(current, currentJunctures, null);
    stress = remapStressToSyllables(
      derivedProsody.syllables,
      currentOrigins,
      currentStress,
      context.stressSystem,
      context.weightStress
    );
  }
  return {
    tokens: current,
    junctures: currentJunctures,
    origins: currentOrigins,
    stress,
    steps,
    errors,
    fatal,
  };
}

export function deriveForm(form, project, languageId, options = {}) {
  const { directOnly = false, gloss = "", optionalRuleIds, wordStress = null } = options;
  const context = contextForLanguage(project, languageId);
  const lineage = getLineage(project, languageId);
  const languages = directOnly ? lineage.slice(-1) : lineage;
  const stages = languages.map((language) => {
    const stageContext = language.id === languageId ? context : contextForLanguage(project, language.id);
    return {
      language,
      context: stageContext,
      groups: compileRuleStages(language.soundChanges, stageContext),
    };
  });
  const parsed = context.tokenizeWithStress(form);
  const tokens = parsed.tokens;
  // The word belongs to the language before the first stage: the target's
  // parent for a direct inheritance check, or the root of the chain otherwise.
  // Its syllabifier defines the syllable indices stored in `wordStress`.
  const sourceLanguage = directOnly ? lineage.at(-2) || languages[0] : languages[0];
  const hasStressRules = stages.some((stage) =>
    (stage.groups || []).some(
      (group) =>
        group.compiled?.rule?.stressChange ||
        (group.children || []).some((child) => child.compiled?.rule?.stressChange)
    )
  );
  const sourceContext = (wordStress || hasStressRules) && sourceLanguage
    ? contextForLanguage(project, sourceLanguage.id)
    : context;
  const derived = deriveStages(tokens, stages, context, {
    gloss,
    junctures: parsed.junctures,
    optionalRuleIds,
    wordStress,
    sourceContext,
  });
  return {
    input: tokens,
    inputJunctures: parsed.junctures,
    output: derived.tokens,
    junctures: derived.junctures,
    stress: derived.stress,
    steps: derived.steps,
    errors: derived.errors,
    error: derived.errors[0] || "",
    fatal: derived.fatal,
    stages,
    context,
    text: joinSegments(derived.tokens, derived.junctures),
  };
}

// The inherited-form preview and the Record action both derive one parent word
// through this language's direct changes. Keeping the call in one place means
// the source word's lexical stress can never be passed to one and forgotten in
// the other, which would make the preview and the recorded form disagree.
export function deriveInheritedWord(parentWord, project, languageId, options = {}) {
  return deriveForm(parentWord?.form || "", project, languageId, {
    directOnly: true,
    gloss: parentWord?.gloss || "",
    optionalRuleIds: options.optionalRuleIds,
    wordStress: parentWord?.stress || null,
  });
}

export function ruleCompileErrors(stages) {
  const errors = [];
  for (const stage of stages || []) {
    for (const group of stage.groups || []) {
      if (group.rule.enabled === false) continue;
      if (!group.compiled.ok && !group.compiled.empty) errors.push(group.compiled.error);
      for (const child of group.children || []) {
        if (child.rule.enabled === false) continue;
        if (!child.compiled.ok && !child.compiled.empty) errors.push(child.compiled.error);
      }
    }
  }
  return errors;
}

export { normalizeForm };
