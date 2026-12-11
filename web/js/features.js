// Distinctive features.
//
// Features are looked up by IPA symbol, never by chart label: chart labels are
// free-form, so deriving [±nasal] from a row called "Nasal" would make the
// semantics depend on presentation. A curated table covers common IPA; chart
// sounds outside it can be described per language in the Features panel.
//
// Bundles are tri-state. A boolean feature is true, false, or null ("not
// applicable"). `place` is categorical (or null for vowels). The tri-state is
// what lets [αplace] bind only on consonants and [αround] only on vowels:
// `V > [αround] / [αround] _` cannot accidentally match after a consonant.
//
// Place is deliberately non-redundant: `place` is the stored primary place,
// `anterior` is a dependent coronal feature, and labial/coronal/dorsal/radical
// are derived queries. Changing place therefore produces a coherent bundle
// (n with place=velar resolves to ŋ), instead of leaving stale alveolar
// features behind.
//
// Coronal articulator features (4a definitions):
// - `strident`: a sibilant obstruent — high-intensity turbulent noise directed
//   at the teeth: s z ʃ ʒ ɕ ʑ ʂ ʐ and the affricates built from them. Every
//   other segment is [−strident] in this lean inventory, lateral fricatives
//   included.
// - `distributed` / `laminal`: the same dimension under its traditional and
//   intuitive names. It is true for laminal coronals (dental, postalveolar),
//   where the tongue blade forms a long constriction, and false for apical
//   coronals (alveolar, retroflex), where the tongue tip forms a short one.
// - `apical`: the negation of `laminal` for coronals. The trio is not
//   applicable (null) outside coronal consonants, except that the syllabic
//   apical vowels ɿ ʅ ʮ ʯ carry [+apical]. Linguolabial is a `place` value
//   (tongue tip against the upper lip), coronal and apical by default.

export const FEATURE_DEFINITIONS = {
  // Major class and manner.
  syllabic: { type: "boolean", label: "syllabic" },
  consonantal: { type: "boolean", label: "consonantal" },
  sonorant: { type: "boolean", label: "sonorant" },
  continuant: { type: "boolean", label: "continuant" },
  strident: { type: "boolean", label: "strident" },
  nasal: { type: "boolean", label: "nasal" },
  lateral: { type: "boolean", label: "lateral" },
  trill: { type: "boolean", label: "trill" },
  tap: { type: "boolean", label: "tap" },
  delayed_release: { type: "boolean", label: "delayed release" },
  prenasalized: { type: "boolean", label: "prenasalized" },
  click: { type: "boolean", label: "click" },
  implosive: { type: "boolean", label: "implosive" },

  // Laryngeal.
  voice: { type: "boolean", label: "voice" },
  spread_glottis: { type: "boolean", label: "spread glottis" },
  constricted_glottis: { type: "boolean", label: "constricted glottis" },

  // Place. `place` is categorical; the class features below are derived from
  // it and are query-only.
  place: {
    type: "categorical",
    label: "place",
    values: [
      "bilabial",
      "labiodental",
      "dental",
      "alveolar",
      "postalveolar",
      "retroflex",
      "palatal",
      "velar",
      "uvular",
      "pharyngeal",
      "glottal",
      "labiovelar",
      "linguolabial",
    ],
  },
  anterior: { type: "boolean", label: "anterior" },
  // Coronal articulator trio. `laminal` and `distributed` are one dimension
  // (see the header comment); `apical` is its negation. All three are null on
  // non-coronals, except [+apical] on the syllabic apical vowels.
  distributed: { type: "boolean", label: "distributed" },
  apical: { type: "boolean", label: "apical" },
  laminal: { type: "boolean", label: "laminal" },
  labial: { type: "derived", from: "place", values: ["bilabial", "labiodental", "labiovelar", "linguolabial"] },
  coronal: { type: "derived", from: "place", values: ["dental", "alveolar", "postalveolar", "retroflex", "linguolabial"] },
  dorsal: { type: "derived", from: "place", values: ["palatal", "velar", "uvular", "labiovelar"] },
  radical: { type: "derived", from: "place", values: ["pharyngeal"] },
  laryngeal: { type: "derived", from: "place", values: ["glottal"] },

  // Vowel features. These are null on consonants. `high`/`low` are the
  // legacy coarse pair (near-close counts as high, near-open as low, exactly
  // as before 4b); the refinement flags isolate the seven chart rows:
  // close = high, near-close = high+near_high, close-mid, mid = none of
  // them, open-mid, near-open = low+near_low, open = low.
  high: { type: "boolean", label: "high" },
  low: { type: "boolean", label: "low" },
  near_high: { type: "boolean", label: "near high" },
  close_mid: { type: "boolean", label: "close-mid" },
  open_mid: { type: "boolean", label: "open-mid" },
  near_low: { type: "boolean", label: "near low" },
  back: { type: "boolean", label: "back" },
  central: { type: "boolean", label: "central" },
  round: { type: "boolean", label: "round" },
  atr: { type: "boolean", label: "ATR" },
  // Length tiers (4c, additive): `long` stays the stored coarse boolean
  // (half-long counts as long, as it always has); `half_long` and
  // `extra_short` refine it. Overlong is not distinguished (aːː = aː).
  long: { type: "boolean", label: "long" },
  half_long: { type: "boolean", label: "half-long" },
  extra_short: { type: "boolean", label: "extra-short" },

  // Secondary articulation and other segment notes.
  rhotic: { type: "boolean", label: "rhotic" },
  labialized: { type: "boolean", label: "labialized" },
  palatalized: { type: "boolean", label: "palatalized" },
  velarized: { type: "boolean", label: "velarized" },
  pharyngealized: { type: "boolean", label: "pharyngealized" },
};

const FEATURE_NAMES = Object.keys(FEATURE_DEFINITIONS);

const FEATURE_ALIASES = {
  ant: "anterior",
  cons: "consonantal",
  cont: "continuant",
  delrel: "delayed_release",
  nas: "nasal",
  son: "sonorant",
  syl: "syllabic",
  lat: "lateral",
  strid: "strident",
  distr: "distributed",
  apic: "apical",
  lam: "laminal",
  sg: "spread_glottis",
  cg: "constricted_glottis",
  hi: "high",
  lo: "low",
  bk: "back",
  cen: "central",
  rd: "round",
  rho: "rhotic",
  lab: "labial",
  cor: "coronal",
  dor: "dorsal",
  rad: "radical",
  lng: "long",
  hlong: "half_long",
  xshort: "extra_short",
};

const DEFAULT_BOOLEAN_FEATURES = new Set([
  "syllabic", "consonantal", "sonorant", "continuant", "strident", "nasal", "lateral",
  "trill", "tap", "delayed_release", "prenasalized", "click", "implosive",
  "voice", "spread_glottis", "constricted_glottis", "long", "half_long", "extra_short", "rhotic",
  "labialized", "palatalized", "velarized", "pharyngealized",
]);

const CORONAL_PLACES = new Set(["dental", "alveolar", "postalveolar", "retroflex", "linguolabial"]);
const ANTERIOR_PLACES = new Set(["dental", "alveolar", "linguolabial"]);
// Laminal places carry [+distributed]; the other coronal places are apical.
const LAMINAL_PLACES = new Set(["dental", "postalveolar"]);

const TIE_PRIMARY = "\u0361";
const TIE_SECONDARY = "\u035C";

function normalizeSound(value) {
  return String(value ?? "").normalize("NFC").trim();
}

// Tie bars have two typographic forms. They describe the same segment for
// feature lookup, so normalize one to the other.
export function soundKey(value) {
  return normalizeSound(value).replaceAll(TIE_SECONDARY, TIE_PRIMARY);
}

function normalizeFeatureName(value) {
  const key = String(value ?? "")
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/gu, "_")
    .replace(/[^\p{L}\p{N}_]/gu, "");
  return FEATURE_ALIASES[key] || key;
}

function normalizeCategoryValue(value) {
  return String(value ?? "").normalize("NFC").trim().toLowerCase().replace(/[\s-]+/gu, "_");
}

function featureLabel(name) {
  const key = normalizeFeatureName(name);
  return FEATURE_DEFINITIONS[key]?.label || key;
}

export function defaultBundle() {
  const bundle = {};
  for (const name of FEATURE_NAMES) {
    if (FEATURE_DEFINITIONS[name].type === "boolean") {
      bundle[name] = DEFAULT_BOOLEAN_FEATURES.has(name) ? false : null;
    } else if (FEATURE_DEFINITIONS[name].type === "categorical") {
      bundle[name] = null;
    }
  }
  bundle.anterior = null;
  return bundle;
}

function cloneBundle(bundle) {
  return { ...(bundle || {}) };
}

function derivedFeatureValue(bundle, name) {
  const def = FEATURE_DEFINITIONS[name];
  if (!def || def.type !== "derived") return null;
  const place = bundle?.place || null;
  // Place classes describe consonants. A vowel has no place, so the feature is
  // not applicable, not false: matching either sign must fail.
  if (!place) return null;
  return def.values.includes(place);
}

function featureValue(bundle, name) {
  const key = normalizeFeatureName(name);
  const def = FEATURE_DEFINITIONS[key];
  if (!def) return undefined;
  if (def.type === "derived") return derivedFeatureValue(bundle, key);
  return bundle ? bundle[key] : undefined;
}

// Fill a partial record into a complete bundle. Missing applicable booleans
// default to false; vowel features and place default to null. This is the
// normalizer used for per-language overrides and the feature editor.
export function normalizeBundle(raw) {
  const bundle = defaultBundle();
  if (!raw || typeof raw !== "object") return canonicalizeBundle(bundle);
  for (const name of FEATURE_NAMES) {
    const def = FEATURE_DEFINITIONS[name];
    if (def.type === "derived") continue;
    if (!Object.prototype.hasOwnProperty.call(raw, name)) continue;
    const value = raw[name];
    if (def.type === "boolean") {
      if (value === true || value === false || value === null) bundle[name] = value;
      continue;
    }
    if (def.type === "categorical") {
      if (value === null || value === undefined || value === "" || value === "none") {
        bundle[name] = null;
        continue;
      }
      const normalized = normalizeCategoryValue(value);
      if (def.values.includes(normalized)) bundle.place = normalized;
    }
  }
  return canonicalizeBundle(bundle, raw);
}

// The tier refinements of every curated vowel are a function of its legacy
// fields (high/low/atr/back/central/round/rhotic): that is what lets a
// partial delta re-derive them and keep landing on the pre-4b charted sound
// (i[−high] → e, ɪ[+atr] → i, ɛ[+back] → ʌ). Complete records (editor saves,
// old overrides via normalizeFeatureOverrides) are exempt — see the height
// block in canonicalizeBundle.
function heightTierForLegacy(bundle) {
  if (bundle.high === true) return bundle.atr === false ? "near-close" : "close";
  if (bundle.low === true) {
    if (bundle.atr === false) return bundle.central === true ? "open-mid" : "near-open";
    return bundle.central === true && bundle.round === false ? "near-open" : "open";
  }
  if (bundle.atr === true) {
    return bundle.rhotic === true && bundle.central === true ? "mid" : "close-mid";
  }
  if (bundle.back === false && bundle.central === false) return "open-mid";
  if (bundle.back === true && bundle.round === true) return "open-mid";
  return "mid";
}

function applyHeightTier(bundle, tier) {
  bundle.near_high = tier === "near-close";
  bundle.close_mid = tier === "close-mid";
  bundle.open_mid = tier === "open-mid";
  bundle.near_low = tier === "near-open";
}

// Keep the bundle internally coherent. `explicit` is the record being applied:
// an explicit anterior value is preserved, otherwise it follows place.
function canonicalizeBundle(input, explicit = null) {
  const bundle = cloneBundle(input);
  for (const name of FEATURE_NAMES) {
    if (FEATURE_DEFINITIONS[name].type === "derived") continue;
    if (!(name in bundle)) {
      bundle[name] = FEATURE_DEFINITIONS[name].type === "boolean"
        ? (DEFAULT_BOOLEAN_FEATURES.has(name) ? false : null)
        : null;
    }
  }
  if (bundle.place === "none" || bundle.place === undefined) bundle.place = null;
  if (bundle.place !== null && !FEATURE_DEFINITIONS.place.values.includes(bundle.place)) {
    bundle.place = null;
  }

  if (bundle.place === null) {
    bundle.anterior = null;
  } else if (CORONAL_PLACES.has(bundle.place)) {
    const hasExplicitAnterior =
      explicit && Object.prototype.hasOwnProperty.call(explicit, "anterior") &&
      (explicit.anterior === true || explicit.anterior === false);
    bundle.anterior = hasExplicitAnterior
      ? explicit.anterior
      : ANTERIOR_PLACES.has(bundle.place);
  } else {
    bundle.anterior = null;
  }

  // Coronal trio: `distributed` and `laminal` are the same dimension and
  // `apical` is its negation, so canonicalizing writes all three from one
  // value. The source of that value, in priority order: an explicit trio
  // term (a diacritic, a delta, or a saved override); a place assignment in
  // the same operation, which recomputes the trio for the new place; a
  // coherent trio already on the bundle (diacritics applied before this
  // pass); otherwise the place default. Outside coronal consonants the trio
  // is not applicable, except [+apical] on syllabic apical vowels.
  if (CORONAL_PLACES.has(bundle.place)) {
    let laminalValue = null;
    if (explicit && (explicit.laminal === true || explicit.laminal === false)) {
      laminalValue = explicit.laminal;
    } else if (explicit && (explicit.distributed === true || explicit.distributed === false)) {
      laminalValue = explicit.distributed;
    } else if (explicit && (explicit.apical === true || explicit.apical === false)) {
      laminalValue = !explicit.apical;
    } else if (explicit && Object.prototype.hasOwnProperty.call(explicit, "place")) {
      laminalValue = LAMINAL_PLACES.has(bundle.place);
    } else if (bundle.laminal === true || bundle.laminal === false) {
      laminalValue = bundle.laminal;
    } else if (bundle.distributed === true || bundle.distributed === false) {
      laminalValue = bundle.distributed;
    } else if (bundle.apical === true || bundle.apical === false) {
      laminalValue = !bundle.apical;
    } else {
      laminalValue = LAMINAL_PLACES.has(bundle.place);
    }
    bundle.distributed = laminalValue;
    bundle.laminal = laminalValue;
    bundle.apical = !laminalValue;
  } else if (
    bundle.syllabic === true &&
    bundle.place === null &&
    (explicit &&
      (explicit.apical === true || explicit.apical === false ||
        explicit.laminal === true || explicit.laminal === false ||
        explicit.distributed === true || explicit.distributed === false) ||
      bundle.apical === true || bundle.apical === false ||
      bundle.laminal === true || bundle.laminal === false ||
      bundle.distributed === true || bundle.distributed === false)
  ) {
    // Syllabic segments carry an explicit trio (the apical vowels, or a
    // user delta/override): resolve it with the same priority as coronals.
    let laminalValue;
    if (explicit && (explicit.laminal === true || explicit.laminal === false)) laminalValue = explicit.laminal;
    else if (explicit && (explicit.distributed === true || explicit.distributed === false)) laminalValue = explicit.distributed;
    else if (explicit && (explicit.apical === true || explicit.apical === false)) laminalValue = !explicit.apical;
    else if (bundle.laminal === true || bundle.laminal === false) laminalValue = bundle.laminal;
    else if (bundle.distributed === true || bundle.distributed === false) laminalValue = bundle.distributed;
    else laminalValue = !bundle.apical;
    bundle.distributed = laminalValue;
    bundle.laminal = laminalValue;
    bundle.apical = !laminalValue;
  } else {
    bundle.distributed = null;
    bundle.apical = null;
    bundle.laminal = null;
  }

  // Vowel-height tiers (4b, additive). The refinement flags refine the
  // legacy coarse pair: near_high implies high, near_low implies low, and
  // close_mid/open_mid are the mid-low tiers with neither. Three cases:
  // - An explicit tier term ([+open_mid] and kin) wins over the coarse
  //   pair, clearing the conflicts — except that explicit open_mid does
  //   not clear low, so ɜ/ɞ keep both and the legacy [+low] set is exact.
  // - A partial delta touching a legacy field (high/low/atr/back/central/
  //   round/rhotic) re-derives the refinements from the resulting legacy
  //   bundle (heightTierForLegacy), which is exactly where the pre-4b
  //   bundles landed: i[−high] = e, ɪ[+atr] = i, ɛ[+back] = ʌ, ə[+low] = ɜ.
  //   (The one exception is the apical flag itself, which travels with
  //   the segment: lowering an apical vowel has no charted counterpart.)
  // - A complete record (every height field boolean, as the feature
  //   editor saves) is respected verbatim apart from the implications
  //   below, so coherent custom bundles are fixed points of loading.
  // Bundles with no boolean height stay null throughout.
  {
    const tierFlags = ["near_high", "close_mid", "open_mid", "near_low"];
    const isBool = (record, name) => record != null && typeof record[name] === "boolean";
    const complete =
      explicit != null &&
      ["high", "low", ...tierFlags].every((name) => isBool(explicit, name));
    // Priority when several tier terms are true at once:
    const tierWinner =
      ["near_high", "near_low", "close_mid", "open_mid"].find((name) => explicit?.[name] === true) || null;
    const legacyTouched =
      explicit != null &&
      ["high", "low", "atr", "back", "central", "round", "rhotic"].some((name) => isBool(explicit, name));
    const vowelLike = isBool(bundle, "high") || isBool(bundle, "low");
    if (tierWinner === "near_high") {
      bundle.high = true;
      bundle.low = false;
      bundle.near_low = false;
      bundle.close_mid = false;
      bundle.open_mid = false;
    } else if (tierWinner === "near_low") {
      bundle.low = true;
      bundle.high = false;
      bundle.near_high = false;
      bundle.close_mid = false;
      bundle.open_mid = false;
    } else if (tierWinner === "close_mid") {
      bundle.high = false;
      bundle.low = false;
      bundle.near_high = false;
      bundle.open_mid = false;
      bundle.near_low = false;
    } else if (tierWinner === "open_mid") {
      bundle.high = false;
      bundle.near_high = false;
      bundle.close_mid = false;
      bundle.near_low = false;
      // Open-mid is a tier with neither high nor low — except ɜ/ɞ, whose
      // low is explicit in their curated construction and complete editor
      // records. A partial [+open_mid] delta therefore clears inherited low.
      bundle.low = isBool(explicit, "low") ? explicit.low : false;
    } else if (!complete && legacyTouched && vowelLike) {
      // Re-derive against the back/central values as the back/central block
      // below will leave them (an explicit [+back] clears central first),
      // so e.g. ɐ[+back] lands on ɑ rather than a near-open back bundle.
      let effectiveBack = bundle.back;
      let effectiveCentral = bundle.central;
      if (effectiveCentral === true && explicit?.back !== true) effectiveBack = false;
      else if (effectiveBack === true) effectiveCentral = false;
      applyHeightTier(bundle, heightTierForLegacy({ ...bundle, back: effectiveBack, central: effectiveCentral }));
    } else {
      if (bundle.near_high === true) bundle.high = true;
      if (bundle.near_low === true) bundle.low = true;
    }
    // Exclusivity repair for records no branch above fully resolved
    // (complete-but-incoherent saves, untouched partial bundles): keep
    // the highest-priority true tier, and never keep high and low both.
    const trueTiers = ["near_high", "near_low", "close_mid", "open_mid"].filter(
      (name) => bundle[name] === true
    );
    for (const name of trueTiers.slice(1)) bundle[name] = false;
    if (bundle.high === true && bundle.low === true) {
      if (bundle.near_low === true || bundle.open_mid === true) {
        bundle.high = false;
        bundle.near_high = false;
      } else {
        bundle.low = false;
        bundle.near_low = false;
      }
    }
    if (vowelLike || isBool(bundle, "high") || isBool(bundle, "low")) {
      for (const name of tierFlags) {
        if (bundle[name] === null || bundle[name] === undefined) bundle[name] = false;
      }
    }
  }

  // Length tiers (4c, additive). half_long implies long; extra_short
  // implies not long and not half-long. When an operation explicitly
  // touches length, priority is extra_short > half_long > long: an
  // explicit [+long] clears extra_short but leaves half_long alone, so
  // lengthening a half-long vowel is a no-op and it stays half-long, while
  // [−long] shortens it (the half_long flag is cleared). Explicit
  // [−half_long] alone keeps long, landing on the plain long tier.
  {
    const touched = explicit && ["long", "half_long", "extra_short"].some(
      (name) => explicit[name] === true || explicit[name] === false
    );
    if (touched) {
      if (explicit.extra_short === true) {
        bundle.long = false;
        bundle.half_long = false;
      } else if (explicit.half_long === true) {
        bundle.long = true;
        bundle.extra_short = false;
      } else if (explicit.long === true) {
        bundle.extra_short = false;
      } else if (explicit.long === false) {
        bundle.half_long = false;
      }
    }
    if (bundle.half_long === true) bundle.long = true;
    if (bundle.extra_short === true) {
      bundle.long = false;
      bundle.half_long = false;
    }
  }

  // Central and back describe the same axis. An explicit back assignment must
  // win over an inherited central value: without the `explicit` guard,
  // `ə > [+back]` set back=true and then erased it because central was still
  // true from the input. An explicit [+central] likewise clears back.
  if (bundle.central === true && explicit?.back !== true) bundle.back = false;
  else if (bundle.back === true) bundle.central = false;

  return bundle;
}

/* ---- curated IPA table -------------------------------------------------- */

const STOP_BASE = {
  syllabic: false,
  consonantal: true,
  sonorant: false,
  continuant: false,
  strident: false,
  nasal: false,
  lateral: false,
  trill: false,
  tap: false,
  delayed_release: false,
  prenasalized: false,
  click: false,
  implosive: false,
  voice: false,
  spread_glottis: false,
  constricted_glottis: false,
  long: false,
  half_long: false,
  extra_short: false,
  rhotic: false,
  labialized: false,
  palatalized: false,
  velarized: false,
  pharyngealized: false,
};

function consonant(place, patch = {}) {
  return canonicalizeBundle({
    ...defaultBundle(),
    ...STOP_BASE,
    place,
    ...patch,
  }, patch);
}

function stop(place, voice = false, patch = {}) {
  return consonant(place, { voice, ...patch });
}

function nasal(place, patch = {}) {
  return consonant(place, {
    voice: true,
    sonorant: true,
    nasal: true,
    ...patch,
  });
}

function fricative(place, voice = false, patch = {}) {
  return consonant(place, {
    voice,
    continuant: true,
    ...patch,
  });
}

function approximant(place, patch = {}) {
  return consonant(place, {
    voice: true,
    sonorant: true,
    continuant: true,
    ...patch,
  });
}

function trill(place, patch = {}) {
  return approximant(place, { trill: true, ...patch });
}

function tap(place, patch = {}) {
  return approximant(place, { tap: true, ...patch });
}

function lateral(place, patch = {}) {
  return approximant(place, { lateral: true, ...patch });
}

function affricate(place, voice = false, patch = {}) {
  return stop(place, voice, { delayed_release: true, ...patch });
}

function prenasalized(place, voice = false, patch = {}) {
  return stop(place, voice, { nasal: true, prenasalized: true, ...patch });
}

function click(place, patch = {}) {
  return consonant(place, {
    click: true,
    continuant: false,
    ...patch,
  });
}

function implosive(place, patch = {}) {
  return stop(place, true, { implosive: true, ...patch });
}

function ejective(place, patch = {}) {
  return stop(place, false, { constricted_glottis: true, ...patch });
}

// Ejective fricatives are fricatives with a constricted glottis; using
// ejective() for them would build a stop and collide with the ejective stop
// at the same place (sʼ with tʼ, xʼ with kʼ, and so on).
function ejectiveFricative(place, patch = {}) {
  return fricative(place, false, { constricted_glottis: true, ...patch });
}

function vowel(patch = {}) {
  return canonicalizeBundle({
    ...defaultBundle(),
    syllabic: true,
    consonantal: false,
    sonorant: true,
    continuant: true,
    nasal: false,
    voice: true,
    place: null,
    anterior: null,
    high: false,
    low: false,
    near_high: false,
    close_mid: false,
    open_mid: false,
    near_low: false,
    back: false,
    central: false,
    round: false,
    atr: true,
    long: false,
    half_long: false,
    extra_short: false,
    rhotic: false,
    ...patch,
  }, patch);
}

// A compact vowel shorthand: height is one of the seven chart tiers
// ("close" | "near-close" | "close-mid" | "mid" | "open-mid" | "near-open" |
// "open"). The legacy coarse pair is derived from the tier here so that
// [+high] still selects close+near-close and [+low] near-open+open, exactly
// as before 4b; a patch may override either (ɜ/ɞ keep low=true, see below).
function v(height, backness, rounded, patch = {}) {
  const { lax = false, ...rest } = patch;
  const base = {
    high: height === "close" || height === "near-close",
    near_high: height === "near-close",
    close_mid: height === "close-mid",
    open_mid: height === "open-mid",
    near_low: height === "near-open",
    low: height === "near-open" || height === "open",
    back: backness === "back",
    central: backness === "central",
    round: rounded,
    atr: height !== "near-close" && !lax,
  };
  return vowel({ ...base, ...rest });
}

// A few pairs intentionally share a bundle because they are glyph or
// notational variants that this feature inventory does not distinguish:
// ɐ/ᴀ, ɘ/ᴇ, ɪ/ɩ, ʊ/ɷ, g/ɡ, the affricate glyphs ʈ͡ʂ/t͡ʂ and ɖ͡ʐ/d͡ʐ,
// the prenasalized glyphs ŋ͡g/ŋ͡ɡ, and the apical vowel pairs (ɿ/ʅ, ʮ/ʯ),
// which share [+apical] and differ only in the dental/retroflex detail this
// inventory does not record.
// Charting both members still makes a feature target ambiguous; prefer one
// spelling or give one of them an override when a real contrast is intended.
export const IPA_FEATURES = {
  // Stops.
  p: stop("bilabial"),
  b: stop("bilabial", true),
  t: stop("alveolar"),
  d: stop("alveolar", true),
  ʈ: stop("retroflex"),
  ɖ: stop("retroflex", true),
  c: stop("palatal"),
  ɟ: stop("palatal", true),
  k: stop("velar"),
  g: stop("velar", true),
  ɡ: stop("velar", true),
  q: stop("uvular"),
  ɢ: stop("uvular", true),
  ʔ: stop("glottal"),
  ʡ: stop("pharyngeal"),

  // Nasals.
  m: nasal("bilabial"),
  ɱ: nasal("labiodental"),
  n: nasal("alveolar"),
  ɳ: nasal("retroflex"),
  ɲ: nasal("palatal"),
  ŋ: nasal("velar"),
  ɴ: nasal("uvular"),

  // Trills, taps, flaps.
  ʙ: trill("bilabial"),
  r: trill("alveolar"),
  ʀ: trill("uvular"),
  ɾ: tap("alveolar"),
  ɽ: tap("retroflex"),
  ɺ: tap("alveolar", { lateral: true }),

  // Fricatives.
  ɸ: fricative("bilabial"),
  β: fricative("bilabial", true),
  f: fricative("labiodental"),
  v: fricative("labiodental", true),
  θ: fricative("dental"),
  ð: fricative("dental", true),
  s: fricative("alveolar", false, { strident: true }),
  z: fricative("alveolar", true, { strident: true }),
  ʃ: fricative("postalveolar", false, { strident: true }),
  ʒ: fricative("postalveolar", true, { strident: true }),
  ɕ: fricative("postalveolar", false, { palatalized: true, strident: true }),
  ʑ: fricative("postalveolar", true, { palatalized: true, strident: true }),
  ʂ: fricative("retroflex", false, { strident: true }),
  ʐ: fricative("retroflex", true, { strident: true }),
  ç: fricative("palatal"),
  ʝ: fricative("palatal", true),
  x: fricative("velar"),
  ɣ: fricative("velar", true),
  χ: fricative("uvular"),
  ʁ: fricative("uvular", true),
  ħ: fricative("pharyngeal"),
  ʕ: fricative("pharyngeal", true),
  ʜ: approximant("pharyngeal", { voice: false }),
  ʢ: approximant("pharyngeal"),
  h: fricative("glottal"),
  ɦ: fricative("glottal", true),
  ɧ: fricative("postalveolar", { labialized: true }),

  // Lateral fricatives.
  ɬ: fricative("alveolar", false, { lateral: true }),
  ɮ: fricative("alveolar", true, { lateral: true }),

  // Approximants.
  ʋ: approximant("labiodental"),
  ɹ: approximant("alveolar"),
  ɻ: approximant("retroflex"),
  j: approximant("palatal"),
  ɰ: approximant("velar"),
  w: approximant("labiovelar", { labialized: true }),
  ʍ: approximant("labiovelar", { voice: false, labialized: true }),
  ɥ: approximant("palatal", { labialized: true }),
  l: lateral("alveolar"),
  ɫ: lateral("alveolar", { velarized: true }),
  ɭ: lateral("retroflex"),
  ʎ: lateral("palatal"),
  ʟ: lateral("velar"),

  // Affricates.
  "t͡s": affricate("alveolar", false, { strident: true }),
  "d͡z": affricate("alveolar", true, { strident: true }),
  "t͡ʃ": affricate("postalveolar", false, { strident: true }),
  "d͡ʒ": affricate("postalveolar", true, { strident: true }),
  "t͡ɕ": affricate("postalveolar", false, { palatalized: true, strident: true }),
  "d͡ʑ": affricate("postalveolar", true, { palatalized: true, strident: true }),
  "ʈ͡ʂ": affricate("retroflex", false, { strident: true }),
  "ɖ͡ʐ": affricate("retroflex", true, { strident: true }),
  "t͡θ": affricate("dental"),
  "d͡ð": affricate("dental", true),
  "p͡f": affricate("labiodental"),
  "b͡v": affricate("labiodental", true),
  "t͡ɬ": affricate("alveolar", false, { lateral: true }),
  "d͡ɮ": affricate("alveolar", true, { lateral: true }),
  "k͡x": affricate("velar"),
  "ɡ͡ɣ": affricate("velar", true),
  "q͡χ": affricate("uvular"),
  "ɢ͡ʁ": affricate("uvular", true),
  "t͡ʂ": affricate("retroflex", false, { strident: true }),
  "d͡ʐ": affricate("retroflex", true, { strident: true }),
  "c͡ç": affricate("palatal"),
  "ɟ͡ʝ": affricate("palatal", true),

  // Prenasalized stops.
  "m͡p": prenasalized("bilabial"),
  "m͡b": prenasalized("bilabial", true),
  "n͡t": prenasalized("alveolar"),
  "n͡d": prenasalized("alveolar", true),
  "ɳ͡ʈ": prenasalized("retroflex"),
  "ɳ͡ɖ": prenasalized("retroflex", true),
  "ɲ͡c": prenasalized("palatal"),
  "ɲ͡ɟ": prenasalized("palatal", true),
  "ŋ͡k": prenasalized("velar"),
  "ŋ͡g": prenasalized("velar", true),
  "ŋ͡ɡ": prenasalized("velar", true),
  "ɴ͡q": prenasalized("uvular"),
  "ɴ͡ɢ": prenasalized("uvular", true),

  // Double articulations.
  "k͡p": stop("labiovelar"),
  "ɡ͡b": stop("labiovelar", true),
  "ŋ͡m": nasal("labiovelar"),

  // Clicks.
  ʘ: click("bilabial"),
  ǀ: click("dental"),
  ǃ: click("alveolar"),
  ǂ: click("palatal"),
  ǁ: click("alveolar", { lateral: true }),

  // Implosives.
  ɓ: implosive("bilabial"),
  ɗ: implosive("alveolar"),
  ʄ: implosive("palatal"),
  ɠ: implosive("velar"),
  ʛ: implosive("uvular"),

  // Ejectives.
  "pʼ": ejective("bilabial"),
  "tʼ": ejective("alveolar"),
  "ʈʼ": ejective("retroflex"),
  "cʼ": ejective("palatal"),
  "kʼ": ejective("velar"),
  "qʼ": ejective("uvular"),
  "fʼ": ejectiveFricative("labiodental"),
  "sʼ": ejectiveFricative("alveolar", { strident: true }),
  "ʃʼ": ejectiveFricative("postalveolar", { strident: true }),
  "xʼ": ejectiveFricative("velar"),
  "ɸʼ": ejectiveFricative("bilabial"),
  "θʼ": ejectiveFricative("dental"),
  "ɬʼ": ejectiveFricative("alveolar", { lateral: true }),
  "çʼ": ejectiveFricative("palatal"),
  "ʂʼ": ejectiveFricative("retroflex", { strident: true }),
  "ɕʼ": ejectiveFricative("postalveolar", { palatalized: true, strident: true }),
  "t͡sʼ": ejective("alveolar", { delayed_release: true, strident: true }),
  "t͡ʃʼ": ejective("postalveolar", { delayed_release: true, strident: true }),
  "t͡θʼ": ejective("dental", { delayed_release: true }),
  "t͡ɬʼ": ejective("alveolar", { delayed_release: true, lateral: true }),
  "t͡ɕʼ": ejective("postalveolar", { delayed_release: true, palatalized: true, strident: true }),
  "t͡ʂʼ": ejective("retroflex", { delayed_release: true, strident: true }),
  "k͡xʼ": ejective("velar", { delayed_release: true }),
  "q͡χʼ": ejective("uvular", { delayed_release: true }),

  // Vowels, by chart tier. ɜ/ɞ are open-mid but keep low=true: that is the
  // legacy [+low] set, preserved exactly (see the height comment above).
  // ʌ stays at the mid tier (no refinement flags) so that ə > [+back]
  // keeps landing on it, as it did before the tiers existed.
  i: v("close", "front", false),
  y: v("close", "front", true),
  ɨ: v("close", "central", false),
  ʉ: v("close", "central", true),
  ɯ: v("close", "back", false),
  u: v("close", "back", true),
  ɪ: v("near-close", "front", false, { lax: true }),
  ʏ: v("near-close", "front", true, { lax: true }),
  ʊ: v("near-close", "back", true, { lax: true }),
  e: v("close-mid", "front", false),
  ø: v("close-mid", "front", true),
  ɘ: v("close-mid", "central", false),
  ɵ: v("close-mid", "central", true),
  ɤ: v("close-mid", "back", false),
  o: v("close-mid", "back", true),
  ə: v("mid", "central", false, { atr: false }),
  ɛ: v("open-mid", "front", false, { lax: true }),
  œ: v("open-mid", "front", true, { lax: true }),
  ɜ: v("open-mid", "central", false, { lax: true, low: true }),
  ɞ: v("open-mid", "central", true, { lax: true, low: true }),
  ʌ: v("mid", "back", false, { lax: true }),
  ɔ: v("open-mid", "back", true, { lax: true }),
  æ: v("near-open", "front", false, { atr: false }),
  ɐ: v("near-open", "central", false),
  a: v("open", "front", false),
  ɶ: v("open", "front", true),
  ɑ: v("open", "back", false),
  ɒ: v("open", "back", true),
  ɚ: v("mid", "central", false, { atr: false, rhotic: true }),
  ɝ: v("mid", "central", false, { rhotic: true }),
  ᵻ: v("near-close", "central", false, { atr: false }),
  ᵿ: v("near-close", "central", true, { atr: false }),
  ɩ: v("near-close", "front", false, { atr: false }),
  ɷ: v("near-close", "back", true, { atr: false }),
  ᴀ: v("near-open", "central", false),
  ᴇ: v("close-mid", "central", false),
  ɿ: v("near-close", "central", false, { atr: false, apical: true }),
  ʅ: v("near-close", "central", false, { atr: false, apical: true }),
  ʮ: v("near-close", "central", true, { atr: false, apical: true }),
  ʯ: v("near-close", "central", true, { atr: false, apical: true }),
};

const MODIFIER_DELTAS = {
  // Spacing modifier letters.
  "ʰ": { spread_glottis: true },
  "ʷ": { labialized: true },
  "ʲ": { palatalized: true },
  "ˠ": { velarized: true },
  "ˤ": { pharyngealized: true },
  "ː": { long: true, half_long: false, extra_short: false },
  "ˑ": { long: true, half_long: true, extra_short: false },
  "ʼ": { constricted_glottis: true },
  "ˀ": { constricted_glottis: true },
  "ʱ": { voice: true, spread_glottis: true },
  "ⁿ": { prenasalized: true },
  "˞": { rhotic: true },
  // Combining marks below.
  "\u0303": { nasal: true },
  "\u0325": { voice: false },
  "\u032C": { voice: true },
  "\u0329": { syllabic: true, consonantal: false },
  "\u032F": { syllabic: false },
  "\u031A": {},
  "\u0330": { constricted_glottis: true },
  // Advanced/retracted tongue root is the diacritic spelling of ∓ATR.
  "\u0318": { atr: true },
  "\u0319": { atr: false },
  // More/less rounded are the relative spellings of ∓round.
  "\u0339": { round: true },
  "\u031C": { round: false },
  // Linguolabial is articulated against the upper lip: its own place.
  // Listed before the articulator diacritics so synthesis applies place
  // first and the trio second (place=linguolabial + [+laminal] spells).
  "\u033C": { place: "linguolabial" },
  // Apical/laminal diacritics set the whole coronal trio coherently.
  "\u033A": { apical: true, laminal: false, distributed: false },
  "\u033B": { apical: false, laminal: true, distributed: true },
  // Raised/lowered are relative: applyModifier shifts the height tier by
  // one step instead of assigning an absolute value, so the static delta
  // is empty and synthesis does not spell with them (see applyModifier).
  "\u031D": {},
  "\u031E": {},
  // A macron is the common ASCII-friendly way to write a long vowel.
  "\u0304": { long: true, half_long: false, extra_short: false },
  // Extra-short: the combining breve first (synthesis prefers it), then the
  // spacing breve, which previously yielded no bundle at all.
  "\u0306": { long: false, half_long: false, extra_short: true },
  "˘": { long: false, half_long: false, extra_short: true },
  "\u0301": {},
  "\u0300": {},
  "\u030C": {},
  "\u0302": {},
  "\u0308": {},
  "\u032A": { place: "dental" },
};

const IGNORED_MARKS = new Set([
  "\u0300", "\u0301", "\u0302", "\u0304", "\u0307", "\u0308",
  "\u030B", "\u030C", "\u030F", "\u0311", "\u0313", "\u0314", "\u0342",
]);

const MODIFIER_CHARS = new Set(Object.keys(MODIFIER_DELTAS));

const HEIGHT_TIERS = ["close", "near-close", "close-mid", "mid", "open-mid", "near-open", "open"];

function heightTierOf(bundle) {
  if (bundle.near_high === true) return "near-close";
  if (bundle.high === true) return "close";
  if (bundle.close_mid === true) return "close-mid";
  if (bundle.open_mid === true) return "open-mid";
  if (bundle.near_low === true) return "near-open";
  if (bundle.low === true) return "open";
  if (bundle.high === false && bundle.low === false) return "mid";
  return null;
}

function setHeightTier(bundle, tier) {
  bundle.high = tier === "close" || tier === "near-close";
  bundle.near_high = tier === "near-close";
  bundle.close_mid = tier === "close-mid";
  bundle.open_mid = tier === "open-mid";
  bundle.near_low = tier === "near-open";
  bundle.low = tier === "near-open" || tier === "open";
}

function applyModifier(bundle, char, explicitOut = null) {
  if (char === "\u031D" || char === "\u031E") {
    // Raised/lowered: one tier step toward close/open, clamped at the
    // chart edges. A segment with no height tier (a consonant) is unchanged
    // but still yields its base bundle, like the other relative marks.
    const tier = heightTierOf(bundle);
    if (tier) {
      const index = HEIGHT_TIERS.indexOf(tier);
      const next = HEIGHT_TIERS[Math.min(HEIGHT_TIERS.length - 1, Math.max(0, index + (char === "\u031D" ? -1 : 1)))];
      setHeightTier(bundle, next);
    }
    return true;
  }
  const delta = MODIFIER_DELTAS[char];
  if (!delta) return false;
  Object.assign(bundle, delta);
  // Record what this mark set so canonicalize can tell a place-changing
  // diacritic (t̪, θ̼) from an inherited trio, and a legacy-field diacritic
  // (̘ ATR) from an untouched tier — the same signal applyFeatureTerms
  // passes for rule deltas.
  if (explicitOut) Object.assign(explicitOut, delta);
  return true;
}

function splitSound(sound) {
  const nfd = sound.normalize("NFD");
  const chars = Array.from(nfd);
  let base = "";
  const modifiers = [];
  for (const char of chars) {
    if (!base) {
      if (/\p{M}/u.test(char)) continue;
      if (MODIFIER_CHARS.has(char)) {
        modifiers.push(char);
        continue;
      }
      base = char;
      continue;
    }
    modifiers.push(char);
  }
  return { base, modifiers };
}

function deriveFromParts(base, modifiers) {
  if (!base) return null;
  const source = IPA_FEATURES[soundKey(base)];
  if (!source) return null;
  const bundle = cloneBundle(source);
  const explicit = {};
  for (const char of modifiers) {
    if (applyModifier(bundle, char, explicit)) continue;
    if (IGNORED_MARKS.has(char)) continue;
    if (/\p{M}/u.test(char)) return null;
    return null;
  }
  return canonicalizeBundle(bundle, explicit);
}

function deriveContour(sound) {
  const key = soundKey(sound);
  if (!key.includes(TIE_PRIMARY)) return null;
  const parts = key.split(TIE_PRIMARY);
  if (parts.length !== 2) return null;
  const first = deriveIpaFeatures(parts[0]);
  const second = deriveIpaFeatures(parts[1]);
  if (!first || !second) return null;

  // Prenasalized stop: a nasal followed by a homorganic stop.
  if (
    first.nasal === true &&
    second.consonantal === true &&
    second.continuant === false &&
    first.place &&
    first.place === second.place
  ) {
    return canonicalizeBundle({
      ...second,
      nasal: true,
      prenasalized: true,
      sonorant: false,
    });
  }

  // Affricate: a stop followed by a fricative. The release may be at a
  // different place, as in the curated t͡ʃ, t͡ɕ, p͡f, and d͡ʒ entries; derive
  // the whole affricate from the stop with the release's place and modifiers.
  if (
    first.consonantal === true &&
    first.continuant === false &&
    second.consonantal === true &&
    second.continuant === true &&
    second.sonorant === false &&
    first.place &&
    second.place
  ) {
    return canonicalizeBundle({
      ...first,
      place: second.place,
      delayed_release: true,
      continuant: false,
      strident: second.strident,
      distributed: second.distributed,
      apical: second.apical,
      laminal: second.laminal,
      voice: second.voice,
      anterior: second.anterior,
      // The release carries the laryngeal setting and secondary articulation:
      // an affricate written with an aspirated or labialized fricative should
      // keep those marks after derivation.
      spread_glottis: second.spread_glottis,
      constricted_glottis: second.constricted_glottis,
      labialized: second.labialized,
      palatalized: second.palatalized,
      velarized: second.velarized,
      pharyngealized: second.pharyngealized,
      long: second.long,
      half_long: second.half_long,
      extra_short: second.extra_short,
      rhotic: second.rhotic,
      lateral: second.lateral,
      nasal: second.nasal,
    });
  }

  // Common labial + dorsal double articulation.
  if (
    first.place &&
    second.place &&
    (["bilabial", "labiodental"].includes(first.place) &&
      ["palatal", "velar", "uvular"].includes(second.place))
  ) {
    return canonicalizeBundle({
      ...first,
      place: "labiovelar",
      voice: second.voice,
    });
  }

  return null;
}

function deriveIpaFeatures(sound) {
  const normalized = normalizeSound(sound);
  if (!normalized) return null;
  const key = soundKey(normalized);
  if (IPA_FEATURES[key]) return canonicalizeBundle(IPA_FEATURES[key]);
  const contour = deriveContour(normalized);
  if (contour) return contour;
  const { base, modifiers } = splitSound(normalized);
  return deriveFromParts(base, modifiers);
}

// Surface-only fallback: when an allophony rule changes features and the exact
// bundle is not charted, spell the result with IPA instead of forcing the sound
// into the phoneme chart. Sound changes keep chart-only resolution; this helper
// is called only by contexts that explicitly allow surface synthesis.
//
// Candidates are conservative. A curated symbol must match the target bundle
// exactly, and a derived candidate is accepted only when the base plus one or
// two modifier marks parses back to that same bundle. Nothing is invented
// outside the curated table and its documented diacritics.
const SYNTHESIS_MODIFIERS = Object.entries(MODIFIER_DELTAS)
  .filter(([, delta]) =>
    Object.keys(delta).some((name) => FEATURE_DEFINITIONS[name]?.type !== "derived")
  )
  .map(([char, delta]) => ({ char, delta }));

// Results depend on the resolver's overrides as well as the target bundle, so
// cache per resolver. Contexts create one resolver each; the WeakMap lets an
// old language context be collected without leaking its cache.
const synthesisCaches = new WeakMap();
const defaultSynthesisCache = new Map();

function synthesisCacheFor(resolver) {
  if (!resolver) return defaultSynthesisCache;
  let cache = synthesisCaches.get(resolver);
  if (!cache) {
    cache = new Map();
    synthesisCaches.set(resolver, cache);
  }
  return cache;
}

function modifierFits(bundle, target, delta) {
  let changes = false;
  for (const [name, value] of Object.entries(delta)) {
    const def = FEATURE_DEFINITIONS[name];
    if (!def || def.type === "derived") continue;
    if (target[name] !== value) return false;
    if (bundle[name] !== value) changes = true;
  }
  return changes;
}

function synthesisKey(baseSound, target) {
  return `${soundKey(baseSound)}\u0000${describeBundle(target, { full: true }).join(" ")}`;
}

function searchSynthesis(base, bundle, target, modifiers, start, depth) {
  if (featureDistance(bundle, target) === 0) return base + modifiers.join("");
  if (depth === 0) return null;
  for (let index = start; index < SYNTHESIS_MODIFIERS.length; index += 1) {
    const { char, delta } = SYNTHESIS_MODIFIERS[index];
    if (!modifierFits(bundle, target, delta)) continue;
    const next = canonicalizeBundle({ ...bundle, ...delta }, delta);
    if (featureDistance(next, bundle) === 0) continue;
    const result = searchSynthesis(base, next, target, [...modifiers, char], index, depth - 1);
    if (result) return result;
  }
  return null;
}

const LENGTH_MARKS_TO_STRIP = new Set(["ː", "ˑ", "˘", "\u0306", "\u0304"]);

function strippedLengthBase(sound) {
  const stripped = [...sound.normalize("NFD")]
    .filter((char) => !LENGTH_MARKS_TO_STRIP.has(char))
    .join("")
    .normalize("NFC");
  return stripped && stripped !== sound ? stripped : null;
}

export function synthesizeFeatureSound(baseSound, target, resolver) {
  if (!target) return null;
  const sourceKey = soundKey(baseSound);
  const cache = synthesisCacheFor(resolver);
  const cacheKey = synthesisKey(sourceKey, target);
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const lookup = (sound) => resolver?.bundleFor(sound) || deriveIpaFeatures(sound);

  // Keep an unchanged segment spelled the way the user wrote it.
  const sourceBundle = sourceKey ? lookup(sourceKey) : null;
  if (sourceBundle && featureDistance(sourceBundle, target) === 0) {
    cache.set(cacheKey, sourceKey);
    return sourceKey;
  }

  // Prefer a real symbol from the curated table: s + voice is z, not s̬.
  const exact = [];
  for (const sound of Object.keys(IPA_FEATURES)) {
    const bundle = lookup(sound);
    if (!bundle || bundle.place !== target.place) continue;
    if (featureDistance(bundle, target) === 0) exact.push(sound);
  }
  if (exact.length) {
    cache.set(cacheKey, exact[0]);
    return exact[0];
  }

  // Otherwise spell it with the base plus modifiers: aspiration is pʰ, a long
  // nasalized vowel is ãː, a palatalized stop is tʲ. Two marks cover the
  // common combinations without a combinatorial explosion.
  const bases = [];
  // A length-marked source (aː, aˑ, ā) is tried stripped of its length
  // marks first, so a target in another tier spells cleanly (aː > [+extra_short]
  // synthesizes ă, not the stacked aː̆ that would still read as heavy).
  const strippedSource = sourceKey ? strippedLengthBase(sourceKey) : null;
  if (strippedSource && lookup(strippedSource)) bases.push(strippedSource);
  if (sourceKey) bases.push(sourceKey);
  for (const sound of Object.keys(IPA_FEATURES)) {
    const bundle = lookup(sound);
    if (!bundle || bundle.place !== target.place) continue;
    if (bundle.syllabic !== target.syllabic && !SYNTHESIS_MODIFIERS.some(({ delta }) => "syllabic" in delta)) {
      continue;
    }
    bases.push(sound);
  }
  for (const base of [...new Set(bases)]) {
    const bundle = lookup(base);
    if (!bundle) continue;
    const result = searchSynthesis(base, bundle, target, [], 0, 2);
    if (result) {
      cache.set(cacheKey, result);
      return result;
    }
  }
  cache.set(cacheKey, null);
  return null;
}

export function createFeatureResolver(overrides = {}) {
  const overrideMap = new Map();
  for (const [sound, bundle] of Object.entries(overrides || {})) {
    if (!sound || !bundle || typeof bundle !== "object") continue;
    overrideMap.set(soundKey(sound), normalizeBundle(bundle));
  }
  const cache = new Map();

  return {
    overrides: overrideMap,
    bundleFor(sound) {
      const key = soundKey(sound);
      if (!key) return null;
      if (overrideMap.has(key)) return cloneBundle(overrideMap.get(key));
      if (cache.has(key)) return cache.get(key);
      const bundle = deriveIpaFeatures(sound);
      cache.set(key, bundle);
      return bundle;
    },
    hasOverride(sound) {
      return overrideMap.has(soundKey(sound));
    },
    overrideFor(sound) {
      return overrideMap.get(soundKey(sound)) || null;
    },
  };
}

/* ---- feature notation --------------------------------------------------- */

const SIGNED = /^([+\-\u2212])\s*([A-Za-z][A-Za-z0-9_-]*)$/u;
const VARIABLE = /^(\p{Script=Greek})([A-Za-z][A-Za-z0-9_-]*)$/u;
const EQUALS = /^([A-Za-z][A-Za-z0-9_-]*)\s*=\s*([^\s,;]+)$/u;

function booleanTerm(feature, value) {
  return { kind: "bool", feature, value };
}

function categoricalTerm(feature, value) {
  return { kind: "cat", feature, value };
}

function variableTerm(variable, feature) {
  return { kind: "var", variable, feature };
}

// Parse one word as a feature term. Returns null when the word is not
// feature-shaped at all, which lets callers fall back to literal sounds.
function parseFeatureWord(word, { allowBare = true, allowVariables = true } = {}) {
  const source = String(word ?? "").normalize("NFC").trim();
  if (!source) return null;

  const equals = source.match(EQUALS);
  if (equals) {
    const feature = normalizeFeatureName(equals[1]);
    const def = FEATURE_DEFINITIONS[feature];
    if (!def) return { ok: false, error: `No feature is named “${equals[1]}”.` };
    if (def.type !== "categorical") {
      return {
        ok: false,
        error: `“${feature}” takes + or −, not a value. Write [${source.startsWith("-") ? "-" : "+"}${feature}].`,
      };
    }
    const value = normalizeCategoryValue(equals[2]);
    if (!def.values.includes(value)) {
      return {
        ok: false,
        error: `“${equals[2]}” is not a value of ${feature}. Use one of: ${def.values.join(", ")}.`,
      };
    }
    return { ok: true, term: categoricalTerm(feature, value) };
  }

  const signed = source.match(SIGNED);
  if (signed) {
    const feature = normalizeFeatureName(signed[2]);
    const def = FEATURE_DEFINITIONS[feature];
    if (!def) return { ok: false, error: `No feature is named “${signed[2]}”.` };
    if (def.type === "categorical") {
      return {
        ok: false,
        error: `“${feature}” is categorical; write ${feature}=${def.values[0]} instead of a sign.`,
      };
    }
    return { ok: true, term: booleanTerm(feature, signed[1] !== "-" && signed[1] !== "\u2212") };
  }

  const variable = source.match(VARIABLE);
  if (variable) {
    if (!allowVariables) {
      return { ok: false, error: "α-variables are only available in sound-change and allophony rules." };
    }
    const feature = normalizeFeatureName(variable[2]);
    const def = FEATURE_DEFINITIONS[feature];
    if (!def) return { ok: false, error: `No feature is named “${variable[2]}”.` };
    if (def.type === "derived") {
      return {
        ok: false,
        error: `“${feature}” is derived from place, so it cannot be used with a variable. Use [αplace] instead.`,
      };
    }
    return { ok: true, term: variableTerm(variable[1], feature) };
  }

  if (!allowBare) return null;
  const feature = normalizeFeatureName(source);
  const def = FEATURE_DEFINITIONS[feature];
  if (!def) return null;
  if (def.type === "categorical") {
    return {
      ok: false,
      error: `“${feature}” is categorical; write [${feature}=${def.values[0]}] or [α${feature}].`,
    };
  }
  if (def.type === "derived") {
    return { ok: true, term: booleanTerm(feature, true) };
  }
  return { ok: true, term: booleanTerm(feature, true) };
}

function stripBrackets(text) {
  const source = String(text ?? "").trim();
  if (source.startsWith("[") && source.endsWith("]")) return source.slice(1, -1);
  return source;
}

// A word is explicitly feature syntax when there is no chance it is a chart
// class or literal sound: a sign, an α-variable, or a categorical assignment.
export function isExplicitFeatureSyntax(word) {
  const source = String(word ?? "").trim();
  if (!source) return false;
  if (/^[+\-\u2212]/u.test(source)) return true;
  if (VARIABLE.test(source)) return true;
  return EQUALS.test(source);
}

// Decide whether a bracket's words are a feature bundle. Callers pass
// `isReserved` so the documented precedence still applies: a bare word that is
// a category or chart class keeps that meaning, and a bracket may not mix
// sounds with features. Returns {kind:"none"} when this is an ordinary set.
export function classifyFeatureWords(
  words,
  { allowBare = true, allowVariables = true, isReserved = () => false } = {}
) {
  const list = (Array.isArray(words) ? words : []).map((word) => String(word ?? "").trim()).filter(Boolean);
  if (!list.length) return { kind: "none" };
  const parsed = list.map((word) => parseFeatureWord(word, { allowBare, allowVariables }));
  const explicit = list.some(isExplicitFeatureSyntax);
  const candidates = parsed.map((entry, index) => Boolean(entry && entry.ok && !isReserved(list[index])));
  if (!explicit && !candidates.some(Boolean)) return { kind: "none" };

  const terms = [];
  for (let index = 0; index < list.length; index += 1) {
    const word = list[index];
    const entry = parsed[index];
    if (!entry) {
      return {
        kind: "error",
        error: explicit
          ? `Feature bundles cannot mix sounds and features: “${word}” is a sound. Write the bundle entirely with features, like [+nasal -voice].`
          : `“${word}” is a sound, not a feature; a feature bundle cannot mix sounds and features.`,
      };
    }
    if (!entry.ok) return { kind: "error", error: entry.error };
    if (!explicit && isReserved(word)) {
      return {
        kind: "error",
        error: `Feature bundles cannot mix a chart class or category (“${word}”) with features. Write the class on its own or use only features.`,
      };
    }
    terms.push(entry.term);
  }
  return { kind: "feature", terms, source: `[${list.join(" ")}]` };
}

export function parseFeatureBundleText(text, options = {}) {
  const { allowBare = true, allowVariables = true } = options;
  const inner = stripBrackets(text);
  if (!inner.trim()) return { ok: false, error: "A feature bundle cannot be empty." };
  const words = inner.split(/[\s,;]+/u).filter(Boolean);
  const classified = classifyFeatureWords(words, { allowBare, allowVariables });
  if (classified.kind === "none") return null;
  if (classified.kind === "error") return { ok: false, error: classified.error };
  return { ok: true, terms: classified.terms, source: classified.source };
}

const FEAT4_FEATURES = [
  "strident", "distributed", "apical", "laminal",
  "near_high", "close_mid", "open_mid", "near_low",
  "half_long", "extra_short",
];

export function normalizeFeatureOverrides(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [sound, bundle] of Object.entries(raw)) {
    const key = soundKey(sound);
    if (!key || !bundle || typeof bundle !== "object" || Array.isArray(bundle)) continue;
    // Preserve unknown bundle keys for forward compatibility; normalized
    // feature values win over stale or malformed ones.
    let normalized = normalizeBundle(bundle);
    // A pre-feat-4 bundle lacks the new keys entirely; fill those —
    // absence only, never an explicit value — from the curated derivation
    // of the symbol itself, so an overridden s stays [+strident] and an
    // overridden ɿ stays [+apical] after migration. The fill can disagree
    // with the bundle's own legacy fields (a postalveolar s, a high ɛ), so
    // re-canonicalize against the original bundle as explicit: its place,
    // high/low, and long win, while keys it never had keep the filled
    // curated values. The result is a fixed point under a second load.
    const derived = deriveIpaFeatures(key);
    if (derived) {
      for (const name of FEAT4_FEATURES) {
        if (!Object.prototype.hasOwnProperty.call(bundle, name) && name in derived) {
          normalized[name] = derived[name];
        }
      }
      normalized = canonicalizeBundle(normalized, bundle);
    }
    result[key] = { ...bundle, ...normalized };
  }
  return result;
}

export function isFeatureBundleText(text, options = {}) {
  const parsed = parseFeatureBundleText(text, options);
  return Boolean(parsed && parsed.ok);
}

function describeTerm(term) {
  if (term.kind === "bool") return `${term.value ? "+" : "-"}${term.feature}`;
  if (term.kind === "cat") return `${term.feature}=${term.value}`;
  if (term.kind === "var") return `${term.variable}${term.feature}`;
  return "";
}

export function describeTerms(terms) {
  return (terms || []).map(describeTerm).filter(Boolean).join(" ");
}

export function describeBundle(bundle, { full = false } = {}) {
  if (!bundle) return [];
  const pieces = [];
  for (const name of FEATURE_NAMES) {
    const def = FEATURE_DEFINITIONS[name];
    if (def.type === "derived") continue;
    if (name === "anterior" && bundle.anterior === null) continue;
    const value = bundle[name];
    if (value === null || value === undefined) {
      if (full) pieces.push(`∅${name}`);
      continue;
    }
    if (def.type === "categorical") pieces.push(`${name}=${value}`);
    else if (def.type === "boolean") {
      if (value === false && !full) continue;
      pieces.push(`${value ? "+" : "-"}${name}`);
    }
  }
  return pieces;
}

export function derivedFeatures(bundle) {
  return ["labial", "coronal", "dorsal", "radical", "laryngeal"].filter((name) =>
    derivedFeatureValue(bundle, name)
  );
}

/* ---- matching and mutation --------------------------------------------- */

export function matchFeatureTerms(bundle, terms, bindings = {}) {
  if (!bundle) return false;
  for (const term of terms || []) {
    const value = featureValue(bundle, term.feature);
    if (term.kind === "bool") {
      if (value === null || value === undefined || value !== term.value) return false;
      continue;
    }
    if (term.kind === "cat") {
      if (value !== term.value) return false;
      continue;
    }
    if (term.kind === "var") {
      if (value === null || value === undefined) return false;
      if (!Object.prototype.hasOwnProperty.call(bindings, term.variable)) {
        bindings[term.variable] = value;
        continue;
      }
      if (bindings[term.variable] !== value) return false;
      continue;
    }
    return false;
  }
  return true;
}

export function applyFeatureTerms(bundle, terms, bindings = {}) {
  if (!bundle) return { ok: false, error: "This segment has no feature bundle." };
  const next = cloneBundle(bundle);
  const explicit = {};
  for (const term of terms || []) {
    const def = FEATURE_DEFINITIONS[term.feature];
    if (!def) return { ok: false, error: `No feature is named “${term.feature}”.` };
    if (def.type === "derived") {
      return {
        ok: false,
        error: `“${term.feature}” is derived from place; change [place=…] instead.`,
      };
    }
    if (term.kind === "var") {
      if (!Object.prototype.hasOwnProperty.call(bindings, term.variable)) {
        return { ok: false, error: `The variable ${term.variable} is not bound.` };
      }
      const value = bindings[term.variable];
      if (value === null || value === undefined) {
        return { ok: false, error: `The variable ${term.variable} has no value to copy.` };
      }
      next[term.feature] = value;
      explicit[term.feature] = value;
      continue;
    }
    next[term.feature] = term.value;
    explicit[term.feature] = term.value;
  }
  return { ok: true, bundle: canonicalizeBundle(next, explicit) };
}

export function featureDistance(a, b) {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  let distance = 0;
  for (const name of FEATURE_NAMES) {
    const def = FEATURE_DEFINITIONS[name];
    if (def.type === "derived") continue;
    const left = a[name] ?? null;
    const right = b[name] ?? null;
    if (left !== right) distance += 1;
  }
  return distance;
}

function featureDifferences(a, b) {
  if (!a || !b) return [];
  const differences = [];
  for (const name of FEATURE_NAMES) {
    const def = FEATURE_DEFINITIONS[name];
    if (def.type === "derived") continue;
    const left = a[name] ?? null;
    const right = b[name] ?? null;
    if (left !== right) differences.push(name);
  }
  return differences;
}

function nearestBundles(target, candidates, limit = 3) {
  return (candidates || [])
    .map((candidate) => ({
      ...candidate,
      distance: featureDistance(target, candidate.bundle),
      differences: featureDifferences(target, candidate.bundle),
    }))
    .filter((candidate) => Number.isFinite(candidate.distance))
    .sort((a, b) => a.distance - b.distance || a.sound.localeCompare(b.sound))
    .slice(0, limit);
}

function featureDifferenceLabel(names) {
  return (names || []).map((name) => featureLabel(name)).join(", ");
}

// Resolve a complete bundle back to exactly one charted symbol. The chart is
// the current generation's inventory: a sound that exists only in an ancestor
// is not a valid output of a change in this language.
export function resolveFeatureBundle(bundle, phonemes, resolver) {
  if (!bundle) return { ok: false, error: "This segment has no feature bundle." };
  const candidates = [];
  for (const sound of phonemes || []) {
    const candidate = resolver?.bundleFor(sound);
    if (candidate) candidates.push({ sound, bundle: candidate });
  }
  const exact = candidates.filter((candidate) => featureDistance(bundle, candidate.bundle) === 0);
  const shown = describeBundle(bundle);
  const description = shown.length ? `[${shown.join(" ")}]` : "that feature bundle";
  if (exact.length === 1) return { ok: true, sound: exact[0].sound, bundle };
  if (exact.length > 1) {
    return {
      ok: false,
      ambiguity: true,
      candidates: exact.map((candidate) => candidate.sound),
      error: `The feature bundle ${description} matches more than one charted sound (${exact
        .map((candidate) => `“${candidate.sound}”`)
        .join(", ")}). Remove the duplicate or give one of them a feature override.`,
    };
  }
  const suggestions = nearestBundles(bundle, candidates, 3);
  const suggestionText = suggestions.length
    ? ` Nearest charted ${suggestions.length === 1 ? "sound" : "sounds"}: ${suggestions
        .map((candidate) => {
          const differences = candidate.differences.length
            ? `differs in ${featureDifferenceLabel(candidate.differences)}`
            : "same features";
          return `“${candidate.sound}” (${differences})`;
        })
        .join(", ")}.`
    : " The chart is empty.";
  return {
    ok: false,
    suggestions,
    error: `No charted sound has the feature bundle ${description}.${suggestionText} Add the sound to the chart or change the rule.`,
  };
}

export function featureMembers(phonemes, resolver, terms) {
  const members = [];
  for (const sound of phonemes || []) {
    const bundle = resolver?.bundleFor(sound);
    if (!bundle) continue;
    if (matchFeatureTerms(bundle, terms, {})) members.push(sound);
  }
  return members;
}


