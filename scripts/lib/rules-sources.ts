// Shapes of the source datasets used by scripts/build-rules.ts (only the fields we read).

export interface Ref {
  index: string;
  name: string;
}

// ---- 5e-bits/5e-srd-api, src/2024/en ----

export interface BitsFeature {
  index: string;
  name: string;
  class: Ref;
  subclass?: Ref;
  level: Ref | number;
  description: string;
}

export interface BitsLevel {
  index: string;
  level: number;
  class: Ref;
  subclass?: Ref;
  prof_bonus?: number;
  features: Ref[];
  class_specific?: Record<string, number | { dice_count: number; dice_value: number }>;
  spellcasting?: Record<string, number>;
}

export interface BitsClass {
  index: string;
  name: string;
  hit_die: number;
  primary_ability: { desc: string };
  saving_throws: Ref[];
  proficiency_choices: { desc: string; choose: number; type: string; from: { options: { item?: Ref }[] } }[];
  subclasses: Ref[];
  spellcasting?: { spellcasting_ability: Ref };
}

export interface BitsSubclass {
  index: string;
  name: string;
  class: Ref;
  summary: string;
  description: string;
}

export interface BitsSpecies {
  index: string;
  name: string;
  type: string;
  size?: string;
  size_options?: { from: { options: { size: string }[] } };
  speed: number;
  subspecies?: Ref[];
  traits: Ref[];
}

export interface BitsTrait {
  index: string;
  name: string;
  description: string;
}

export interface BitsBackground {
  index: string;
  name: string;
  ability_scores: Ref[];
  feat: Ref & { note?: string };
  proficiencies: Ref[];
}

export interface BitsFeat {
  index: string;
  name: string;
  type: string;
  description: string;
  prerequisites?: { minimum_level?: number; feature_named?: string };
  repeatable?: string;
}

// ---- 5e-bits/5e-srd-api, src/2014/en ----

export interface Bits2014Race {
  index: string;
  name: string;
  speed: number;
  size: string;
  size_description: string;
  ability_bonuses: { ability_score: Ref; bonus: number }[];
  traits: Ref[];
}

export interface Bits2014Trait {
  index: string;
  name: string;
  desc: string[];
}

export interface Bits2014Feature {
  index: string;
  name: string;
  class: Ref;
  level: number;
  desc: string[];
  prerequisites: { type: string; level?: number; feature?: string; spell?: string }[];
  parent?: Ref;
}

// ---- open5e/open5e-api, data/v2/wizards-of-the-coast/srd-2024 (Django fixtures) ----

export interface Fixture<F> {
  pk: string;
  fields: F;
}

export type O5eClass = Fixture<{ name: string; caster_type: string; hit_dice: string; subclass_of: string | null }>;
export type O5eFeature = Fixture<{ name: string; desc: string; parent: string; feature_type?: string | null }>;
export type O5eFeatureItem = Fixture<{ parent: string; level: number; column_value: string | null }>;
export type O5eSpeciesTrait = Fixture<{ name: string; desc: string; parent: string; type: string | null; order: number }>;
export type O5eSpecies = Fixture<{ name: string; desc: string }>;
export type O5eBackground = Fixture<{ name: string; desc: string }>;
export type O5eBenefit = Fixture<{ name: string; desc: string; parent: string; type: string | null }>;
export type O5eFeat = Fixture<{ name: string; desc: string; prerequisite: string; type: string }>;

export interface RulesSources {
  bits: {
    classes: BitsClass[];
    features: BitsFeature[];
    levels: BitsLevel[];
    subclasses: BitsSubclass[];
    species: BitsSpecies[];
    traits: BitsTrait[];
    backgrounds: BitsBackground[];
    feats: BitsFeat[];
  };
  bits2014: {
    races: Bits2014Race[];
    traits: Bits2014Trait[];
    features: Bits2014Feature[];
  };
  o5e: {
    classes: O5eClass[];
    features: O5eFeature[];
    featureItems: O5eFeatureItem[];
    species: O5eSpecies[];
    speciesTraits: O5eSpeciesTrait[];
    backgrounds: O5eBackground[];
    backgroundBenefits: O5eBenefit[];
    feats: O5eFeat[];
    featBenefits: O5eBenefit[];
  };
  o5e2014: {
    speciesTraits: O5eSpeciesTrait[];
  };
}
