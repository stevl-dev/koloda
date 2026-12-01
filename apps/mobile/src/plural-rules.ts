// WORKAROUND: Hermes has no `Intl.PluralRules`, and Lingui constructs one for every ICU plural, so each message with a
// count throws "undefined cannot be used as a constructor". The app ships only English and Russian (`./i18n`), so
// their CLDR rules live here instead of a polyfill package; a language outside them uses English's, as the catalog
// does. Add the rules of each language added to the catalogs.
type PluralType = "cardinal" | "ordinal";

function selectEnglish(type: PluralType, value: number): Intl.LDMLPluralRule {
  if (type === "cardinal") return value === 1 ? "one" : "other";
  const tens = value % 100;
  if (value % 10 === 1 && tens !== 11) return "one";
  if (value % 10 === 2 && tens !== 12) return "two";
  if (value % 10 === 3 && tens !== 13) return "few";
  return "other";
}

function selectRussian(type: PluralType, value: number): Intl.LDMLPluralRule {
  // WHY: a fraction is "other" in Russian, so only whole numbers reach one, few, and many.
  if (type === "ordinal" || !Number.isInteger(value)) return "other";
  const ones = value % 10;
  const tens = value % 100;
  if (ones === 1 && tens !== 11) return "one";
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return "few";
  return "many";
}

export class PluralRulesShim {
  private readonly language: string;
  private readonly type: PluralType;

  constructor(locales?: string | readonly string[], options?: Intl.PluralRulesOptions) {
    const locale = (Array.isArray(locales) ? locales[0] : locales) ?? "en";
    this.language = locale.split("-")[0].toLowerCase();
    this.type = options?.type ?? "cardinal";
  }

  select(value: number): Intl.LDMLPluralRule {
    // WHY: CLDR reads the absolute value, so -1 takes the same form as 1.
    const absolute = Math.abs(value);
    return this.language === "ru" ? selectRussian(this.type, absolute) : selectEnglish(this.type, absolute);
  }
}

if (typeof Intl.PluralRules === "undefined") {
  (Intl as { PluralRules: unknown }).PluralRules = PluralRulesShim;
}
