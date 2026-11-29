// Starter rivaaz (ritual sequence) templates.
// A general North Indian Hindu draft. Customs differ by region, community and family,
// so every couple is told to confirm with their pandit ji and elders and edit freely.
// side: 'both' | 'groom' (ladkewale) | 'bride' (ladkiwale)
// items: "Item | who brings" (who is optional)

const S = (title, side, who, items, note, time) => ({ title, side, who: who || '', items: items || [], note: note || '', time: time || '' });

export const TEMPLATE_NAME = 'North Indian Hindu (general draft)';

export const RIVAAZ = {
  roka: {
    match: ['roka', 'sagai', 'engagement', 'ring'],
    steps: [
      S('Ganesh puja to begin', 'both', 'Pandit ji', ['Roli, chawal, moli', 'Coconut', 'Diya and agarbatti', 'Flowers']),
      S('Roka shagun from ladkiwale to the groom', 'bride', "Bride's father / brother", ['Shagun thaal', 'Shagun envelope', 'Mithai box', 'Dry fruits']),
      S('Shagun from ladkewale to the bride', 'groom', "Groom's mother", ['Chunni / saree', 'Shagun envelope', 'Mithai box']),
      S('Ring exchange', 'both', 'Couple', ['Rings']),
      S('Blessings from elders', 'both', 'Elders of both families'),
      S('Meal together', 'both', '', ['Catering / home food'])
    ],
    exp: [
      { from: 'bride', to: 'groom', what: 'Roka shagun, mithai, dry fruits', amount: '' },
      { from: 'groom', to: 'bride', what: 'Chunni / clothes and shagun for the bride', amount: '' }
    ]
  },
  tilak: {
    match: ['tilak', 'tika', 'teeka'],
    steps: [
      S("Ladkiwale arrive at the groom's home / venue", 'bride', "Bride's brothers and male relatives", ['Tilak thaal', 'Gifts for the groom', 'Mithai and fruits'], 'In many families only the men of the bride’s side go for tilak.'),
      S('Ganesh and kalash puja', 'both', 'Pandit ji', ['Kalash', 'Coconut', 'Roli, chawal, haldi', 'Havan samagri']),
      S('Tilak on the groom', 'bride', "Bride's brother", ['Roli and chawal', 'Shagun envelope']),
      S('Gifts to the groom and his family', 'bride', "Bride's family", ['Clothes for the groom', 'Gifts for close relatives']),
      S('Return shagun to the tilak party', 'groom', "Groom's father", ['Shagun envelopes', 'Return gifts']),
      S('Dinner for the guests', 'groom', '', ['Catering'])
    ],
    exp: [
      { from: 'bride', to: 'groom', what: 'Tilak shagun, clothes and gifts for the groom', amount: '' },
      { from: 'groom', to: 'bride', what: 'Return shagun for the tilak party', amount: '' }
    ]
  },
  haldi: {
    match: ['haldi', 'ubtan', 'pithi', 'tel'],
    steps: [
      S('Prepare haldi ubtan', 'both', 'Women of the family', ['Haldi', 'Besan', 'Chandan', 'Rose water', 'Mustard oil'], 'Usually held separately at each home.'),
      S('Puja before haldi', 'both', 'Pandit ji / elder'),
      S('Haldi applied by married women of the family', 'both', 'Mother, bhabhis, buas, mausis', ['Yellow clothes', 'Old sheets / towels', 'Flowers']),
      S('Some families send haldi from the groom’s home to the bride’s home', 'groom', '', ['Haldi bowl to send'], 'Check if either family follows this.'),
      S('Bath after haldi', 'both', '')
    ],
    exp: []
  },
  mehendi: {
    match: ['mehendi', 'mehndi', 'henna'],
    steps: [
      S('Shagun mehendi for the bride', 'bride', 'Mehendi artist', ['Mehendi cones', 'Artist booking'], 'The groom’s name is often hidden in the design.'),
      S('Mehendi for family and guests', 'both', 'Mehendi artists', ['Cushions / seating', 'Tissues and lemon-sugar']),
      S('Shagun mehendi for the groom', 'groom', 'Sister / bhabhi'),
      S('Dholak, songs and dancing', 'both', '', ['Dholak', 'Song booklet / playlist', 'Snacks and chai'])
    ],
    exp: [{ from: 'groom', to: 'bride', what: 'Some families send mehendi, clothes or jewellery for the bride', amount: '' }]
  },
  sangeet: {
    match: ['sangeet', 'ladies sangeet', 'cocktail'],
    steps: [
      S('Ladies sangeet with dholak', 'both', 'Women of the family', ['Dholak', 'Song list'], 'Often held separately on each side.'),
      S('Family performances', 'both', 'Cousins', ['Rehearsal schedule', 'Music tracks']),
      S('Couple’s dance', 'both', 'Couple'),
      S('DJ and dinner', 'both', '', ['DJ / sound', 'Catering'])
    ],
    exp: []
  },
  baraat: {
    match: ['baraat', 'phere', 'pheras', 'shaadi', 'wedding', 'vivah', 'lagan'],
    steps: [
      S('Sehra bandi and dressing the groom', 'groom', "Groom's sisters / bua as per family", ['Sehra', 'Kalgi', 'Safa', 'Tilak thaal']),
      S('Ghodi chadhi and baraat procession', 'groom', 'Groom’s side', ['Ghodi / baggi', 'Band / dhol', 'Fireworks (if allowed)']),
      S('Milni — matching relatives of both families meet', 'both', 'Fathers, mamas, chachas…', ['Milni gifts / envelopes', 'Garlands'], 'The bride’s side usually gives the milni gifts.'),
      S("Dwar puja and welcome with aarti", 'bride', "Bride's mother", ['Aarti thaal', 'Diya', 'Roli and chawal']),
      S('Jaimala / varmala', 'both', 'Couple', ['Two varmalas', 'Stage']),
      S('Dinner for the baraat and guests', 'bride', '', ['Catering']),
      S('Kanyadaan', 'bride', "Bride's parents", ['Kalash', 'Ganga jal', 'Coconut']),
      S('Phere around the sacred fire (at the muhurat)', 'both', 'Pandit ji', ['Havan kund and samagri', 'Ghee', 'Mandap', 'Rice / puffed rice'], 'Confirm the muhurat time with pandit ji.'),
      S('Sindoor and mangalsutra', 'groom', 'Groom', ['Sindoor', 'Mangalsutra']),
      S('Joota chupai', 'bride', "Bride's sisters and cousins", ['Shagun for the bride’s sisters'])
    ],
    exp: [
      { from: 'bride', to: 'groom', what: 'Milni gifts for the groom’s relatives', amount: '' },
      { from: 'groom', to: 'bride', what: 'Joota chupai shagun for the bride’s sisters', amount: '' },
      { from: 'groom', to: 'bride', what: 'Bridal outfit, jewellery and suhaag items (as agreed)', amount: '' }
    ]
  },
  vidaai: {
    match: ['vidaai', 'bidaai', 'vidai', 'doli', 'griha pravesh'],
    steps: [
      S('Bride throws rice back over her head', 'bride', 'Bride', ['Rice in a thaal']),
      S('Farewell from the bride’s family', 'bride', ''),
      S('Decorated car leaves for the groom’s home', 'groom', '', ['Decorated car']),
      S("Griha pravesh at the groom's home", 'groom', "Groom's mother", ['Kalash with rice', 'Aalta / kumkum water', 'Aarti thaal'], 'The bride tips the rice kalash with her foot and enters.'),
      S('Games: finding the ring in milk water', 'groom', 'Family', ['Bowl of milk water', 'Ring'])
    ],
    exp: []
  },
  reception: {
    match: ['reception'],
    steps: [
      S('Couple’s entry', 'both', '', ['Stage and decor']),
      S('Blessings and gifts from guests on stage', 'both', '', ['Gift box', 'Someone to note gifts']),
      S('Dinner', 'both', '', ['Catering']),
      S('Thank family and guests', 'both', 'Couple')
    ],
    exp: []
  }
};

export function templateFor(name) {
  const n = String(name || '').toLowerCase();
  for (const t of Object.values(RIVAAZ)) if (t.match.some(m => n.includes(m))) return t;
  return null;
}
