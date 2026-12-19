/**
 * HeraldData — what the traveller has learned, one row per wild camp.
 *
 * A camp that is cowed teaches the traveller the thing that camp knew. The
 * rows say what each trait will do if the fight is ever opened; nothing here
 * is drawn, named or hinted at while it is dormant.
 *
 * Adding a trait is a row here. The camp key must match `pack` in Config.
 */
export const HERALD_TRAITS = [
  {
    id: 'bleed',
    camp: 'thornclaw',
    name: 'Bleed',
    hint: 'Its strikes leave a wound that keeps working after the blow.',
  },
  {
    id: 'ember',
    camp: 'ashfang',
    name: 'Ember',
    hint: 'A ring of heat answers every hit that lands on it.',
  },
  {
    id: 'undertow',
    camp: 'tidecall',
    name: 'Undertow',
    hint: 'Its blows drag the bard down to a walk.',
  },
  {
    id: 'boneward',
    camp: 'bonecairn',
    name: 'Bone Ward',
    hint: 'Old bone turns aside the first blow of each exchange.',
  },
];

/** The trait a camp teaches, or null for a place that teaches nothing. */
export function traitForCamp(camp) {
  return HERALD_TRAITS.find((trait) => trait.camp === camp) ?? null;
}
