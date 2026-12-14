// Bentonville's ebb and flow, then the NWA toolkit charts. Data and rendering live here because
// the site's CSP allows same-origin scripts but no fetch to self. Zero dependencies.
// ponytail: four renderers (stack, columns, lines, heat) cover every chart; add more only when a scenario needs one.
// ponytail: the twelve month cases are also pasted in docs/copy-paste-examples.md; edit both, or generate one from the other if they drift.

const SRC = {
  census: { text: 'U.S. Census Bureau, Vintage 2025 estimates, reported by Talk Business & Politics', url: 'https://talkbusiness.net/2026/04/northwest-arkansas-ranks-9th-fastest-growing-u-s-metro-first-time-in-top-10-since-at-least-2020/' },
  centerton: { text: 'U.S. Census Bureau city estimates, May 2026, reported by Talk Business & Politics', url: 'https://talkbusiness.net/2026/05/census-bureau-centerton-remains-states-fastest-growing-city/' },
  ua: { text: 'Arkansas Senate, Nov 2025 enrollment release', url: 'https://senate.arkansas.gov/senate-news/posts/2025/11/student-enrollment-continues-to-grow-at-most-colleges-and-universities-throughout-the-state/' },
  cber: { text: 'University of Arkansas CBER, Economic and Health Benefits of Bicycling in NWA (2023), summary table', url: 'https://walton.uark.edu/initiatives/cber/_resources/files/2023/Economic_and_Health_Benefits_of_Bicycling_in_Northwest_Arkansas.pdf' },
  springdale: { text: 'U.S. Census Bureau QuickFacts, Springdale', url: 'https://www.census.gov/quickfacts/springdalecityarkansas' },
  bellaVista: { text: 'U.S. Census Bureau QuickFacts, Bella Vista (ACS 2019–2023)', url: 'https://www.census.gov/quickfacts/bellavistacityarkansas' },
  marshallese: { text: 'Encyclopedia of Arkansas, Marshallese', url: 'https://encyclopediaofarkansas.net/entries/marshallese-5972/' },
  gameDay: { text: 'University of Arkansas News, 2011–12 athletics study (dated)', url: 'https://news.uark.edu/articles/20190/study-shows-razorback-athletics-serves-as-major-economic-catalyst-for-arkansas' },
  jbhunt: { text: 'Encyclopedia of Arkansas, J.B. Hunt Transport Services', url: 'https://encyclopediaofarkansas.net/entries/j-b-hunt-transport-services-inc-2138/' },
  cityPop: { text: 'U.S. Census Bureau city estimates for July 1, 2025, tabulated by the Northwest Arkansas Regional Planning Commission', url: 'https://www.nwarpc.org/wp-content/uploads/2026/01/2025_NWA_CensusEstimates_Jul1_R1.pdf' },
  xna: { text: 'Northwest Arkansas National Airport, 2026 airport traffic reports', url: 'https://www.flyxna.com/airport-traffic-stats' },
  xnaAug: { text: 'Talk Business & Politics, Sept 2026, on August traffic', url: 'https://talkbusiness.net/2026/09/xna-sees-narrow-dip-in-outbound-passenger-traffic-in-august/' },
  ticker: { text: 'Talk Business & Politics, Arkansas Tourism Ticker, January–December 2025', url: 'https://talkbusiness.net/wp-content/uploads/2026/04/TourismTicker_Jan-Dec2025.pdf' },
  market: { text: 'Downtown Bentonville Inc., 2026 outdoor farmers’ market', url: 'https://downtownbentonville.org/do/2026-bentonville-farmers-market-outdoor-season' },
  indoor: { text: 'Downtown Bentonville Inc., indoor farmers’ market', url: 'https://downtownbentonville.org/do/bentonville-farmers-market-indoor-season-1' },
  wedMarket: { text: 'Downtown Bentonville Inc., Wednesday market', url: 'https://downtownbentonville.org/do/bentonville-farmers-market-wednesday-market' },
  firstFriday: { text: 'Downtown Bentonville Inc., First Friday', url: 'https://downtownbentonville.org/events/first-fridays' },
  shareholders: { text: 'Walmart, 2026 annual shareholders’ meeting', url: 'https://corporate.walmart.com/news/events/2026-annual-shareholders-meeting' },
  associates: { text: 'Walmart, 2025 associates week', url: 'https://corporate.walmart.com/news/events/2025-associates-week-and-associate-celebration' },
  fiscal: { text: 'Walmart, 2026 annual report release', url: 'https://corporate.walmart.com/news/2026/04/23/walmart-releases-2026-annual-report-and-proxy-statement' },
  openCall: { text: 'Walmart, Open Call 2026', url: 'https://corporate.walmart.com/suppliers/investing-in-american-jobs/events/annual-open-call/open-call-2026' },
  bff: { text: 'Bentonville Film Festival', url: 'https://bentonvillefilm.org/bentonville-film-festival/' },
  bigSugar: { text: 'Visit Bentonville, Life Time Big Sugar Classic week', url: 'https://www.visitbentonville.com/events/bike-events/life-time-big-sugar-classic/' },
  schools: { text: 'Bentonville Schools 2026–27 calendar, as listed by publicschoolscalendar.com (confirm with the district)', url: 'https://publicschoolscalendar.com/bentonville-schools-calendar-2026-2027/' },
};

const money = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
const millions = v => '$' + v.toFixed(1) + 'M';
const pct = v => v + '%';
const int = v => v.toLocaleString('en-US');
const k = v => (v ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : '0');
const moneyK = v => '$' + k(v);

const ANCHORS = [
  { label: 'NWA metro population, July 2025', value: '622,177', src: SRC.census },
  { label: 'New residents a day in 2025', value: 'About 40', note: 'Our arithmetic: 14,744 added ÷ 365', src: SRC.census },
  { label: 'University of Arkansas students, fall 2025', value: '34,175', src: SRC.ua },
  { label: 'Bicycling economic impact, 2022', value: '$159.4M', src: SRC.cber },
  { label: 'Springdale residents who are Hispanic or Latino', value: 'About 42%', src: SRC.springdale },
  { label: 'Bella Vista residents age 65 and over', value: '31.9%', src: SRC.bellaVista },
];

const CHARTS = [
  {
    title: 'Where the new-neighbor leads leak',
    sub: 'One month of inquiries to a Bentonville house cleaner, 110 in all, by how fast each got an answer.',
    kind: 'generated', type: 'stack', fmt: int, unit: 'inquiries',
    series: [
      { name: 'Within an hour', cls: 'o1', ink: 'dark' },
      { name: 'Same day', cls: 'o2', ink: 'dark' },
      { name: 'Later', cls: 'o3' },
      { name: 'Never answered', cls: 'o4' },
    ],
    rows: [
      { label: 'Calls', values: [10, 12, 8, 10] },
      { label: 'Facebook', values: [3, 9, 14, 4] },
      { label: 'Website form', values: [0, 2, 14, 6] },
      { label: 'Neighborhood app', values: [1, 4, 7, 6] },
    ],
    anchor: 'Sized against the metro adding 14,744 people in 2025, about 40 a day, each choosing new providers.',
    sources: [SRC.census], try: ['the-invisible-queue', 'The invisible queue'],
  },
  {
    title: 'Did text-back double Walt’s jobs, or did spring?',
    sub: 'Jobs booked from missed calls each week. Walt turned on text-back in week 5. A crew without it rose too.',
    kind: 'generated', type: 'lines', fmt: int, unit: 'jobs',
    x: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4', 'Wk 5', 'Wk 6', 'Wk 7', 'Wk 8'],
    series: [
      { name: 'Walt’s crew, with text-back', cls: 'c1', values: [2, 1, 2, 2, 4, 4, 3, 4] },
      { name: 'A Centerton crew, no text-back', cls: 'c2', values: [1, 2, 1, 2, 2, 3, 3, 3] },
    ],
    marker: { at: 4, label: 'Text-back on' },
    anchor: 'Weeks 3–4 and 5–6 match the toolkit case: 4 jobs in the two weeks before, 8 in the two after. Centerton grew 5.7% in a year, to 27,176.',
    sources: [SRC.centerton], try: ['evidence-audit', 'Evidence audit'],
  },
  {
    title: 'A home-game Saturday moves the rush',
    sub: 'Orders per hour at a Dickson Street café, on an ordinary Saturday and on a home-game Saturday with a 2:30 kickoff.',
    kind: 'generated', type: 'lines', fmt: int, unit: 'orders',
    x: ['7a', '8a', '9a', '10a', '11a', '12p', '1p', '2p'],
    series: [
      { name: 'Home-game Saturday', cls: 'c1', values: [22, 35, 48, 52, 40, 21, 9, 4] },
      { name: 'Ordinary Saturday', cls: 'c2', values: [0, 0, 18, 26, 30, 28, 22, 15] },
    ],
    marker: { at: 3, label: 'Parking gone by 10' },
    anchor: 'A dated 2011–12 study put visitor spending near $4.9M per home football game. The university enrolled 34,175 in fall 2025.',
    sources: [SRC.gameDay, SRC.ua], try: ['pre-mortem-tripwires', 'Pre-mortem with tripwires'],
  },
  {
    title: 'Reminders in the patient’s language',
    sub: 'Share of Springdale clinic patients who confirm a reminder text, by first language, before and after texts went out in that language.',
    kind: 'generated', type: 'columns', fmt: pct, unit: 'confirm', max: 100,
    x: ['English', 'Spanish', 'Marshallese'],
    series: [
      { name: 'English-only texts', cls: 'c2', values: [78, 52, 31] },
      { name: 'Texts in their language', cls: 'c1', values: [80, 74, 58] },
    ],
    label: 1,
    anchor: 'About 42% of Springdale residents are Hispanic or Latino, and the city has the largest Marshallese community in the continental U.S.',
    sources: [SRC.springdale, SRC.marshallese], try: ['release-or-rehearse', 'Release or rehearse'],
  },
  {
    title: 'What she keeps from a $60 wallet',
    sub: 'Where each $60 goes for a Fayetteville leather maker, on Etsy and on her own site.',
    kind: 'generated', type: 'stack', fmt: money, unit: 'per wallet', endLabel: false,
    series: [
      { name: 'Kept', cls: 'c1' },
      { name: 'Materials', cls: 'c2' },
      { name: 'Fees', cls: 'c3' },
      { name: 'Shipping', cls: 'c4', ink: 'dark' },
      { name: 'Ads', cls: 'c5' },
    ],
    rows: [
      { label: 'Etsy', values: [22, 14, 8, 7, 9] },
      { label: 'Own site', values: [38, 14, 2, 6, 0] },
    ],
    anchor: 'The $22 and $38 kept are the toolkit’s worked numbers. The split of the rest is illustrative.',
    sources: [], try: ['rubric-reversal', 'Rubric reversal'],
  },
  {
    title: 'A two-truck carrier’s Friday money check',
    sub: 'This week’s $14,200 in invoices, by where the money stands.',
    kind: 'generated', type: 'stack', fmt: money, unit: '',
    series: [{ name: 'Invoiced', cls: 'c1' }],
    rows: [
      { label: 'Paid', values: [6100] },
      { label: 'Current, under 14 days', values: [3300] },
      { label: 'Late, 15–30 days', values: [3000] },
      { label: 'Late, 31+ days', values: [1800] },
    ],
    anchor: 'Matches the toolkit case: $6,100 paid and $4,800 late. Lowell is home to J.B. Hunt, and small carriers work in its orbit.',
    sources: [SRC.jbhunt], try: ['two-agent-board-meeting', 'Two-agent board meeting'],
  },
  {
    title: 'Review replies: agent drafts or owner writes?',
    sub: 'Monthly cost of replying to 30 Google reviews at a Springdale bakery, with the owner’s time at $25 an hour.',
    kind: 'generated', type: 'stack', fmt: money, unit: 'a month',
    series: [
      { name: 'Model', cls: 'c1' },
      { name: 'Owner checks drafts', cls: 'c2' },
      { name: 'Owner rewrites misses', cls: 'c3' },
      { name: 'Owner writes every reply', cls: 'c4', ink: 'dark' },
    ],
    rows: [
      { label: 'Agent drafts', values: [0.6, 12.5, 15, 0] },
      { label: 'Owner writes', values: [0, 0, 0, 37.5] },
    ],
    anchor: 'Computed from the toolkit inputs: $0.01 a try, 2 tries, 70% usable, 1 minute to check, 4 to rewrite, 3 to write.',
    sources: [], try: ['the-real-cost-of-an-agent-employee', 'The real cost of an agent employee'],
  },
  {
    title: 'The trail economy, as measured',
    sub: 'Economic impact of bicycling in Northwest Arkansas, 2022, in 2023 dollars. Riding also saves residents an estimated $59M in avoided health care costs, which is not part of these totals.',
    kind: 'primary', type: 'stack', fmt: millions, unit: 'economic impact',
    series: [{ name: 'Economic impact', cls: 'c1' }],
    rows: [
      { label: 'Bike businesses (743 jobs)', values: [100.5] },
      { label: 'Bike tourism (587 jobs)', values: [59.0] },
    ],
    anchor: 'Totals $159.4M and 1,329 jobs, as published. The parts are rounded, so they add to $159.5M and 1,330.',
    sources: [SRC.cber], try: ['greenway-or-the-car', 'Greenway or the car?'],
  },
];

// ---------- Bentonville's ebb and flow ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map(m => m.slice(0, 3));

const TIDE_ANCHORS = [
  { label: 'Bentonville residents, July 2025', value: '63,057', note: 'Up 1,145 in a year, about three people a day (our arithmetic).', src: SRC.cityPop },
  { label: 'Residents added since April 2020', value: '8,844', note: 'Up 16.3% from 54,213 (our arithmetic).', src: SRC.cityPop },
  { label: 'Airport’s busiest month against its quietest, 2026', value: '1.6×', note: 'July, 129,397 outbound passengers. January, 80,335 (our arithmetic).', src: SRC.xna },
  { label: 'Bentonville hotel and restaurant tax, 2025', value: '$4.574M', note: 'Up 5.9% from $4.318M in 2024.', src: SRC.ticker },
];

// Levels are a reading of the public calendar, 1 quiet to 4 peak. They are not measurements.
const TIDE = {
  title: 'The year as a tide table',
  sub: 'How much is going on in six parts of Bentonville life, month by month, from 1 (quiet) to 4 (peak). Pick a month to see what it means.',
  kind: 'generated', type: 'heat', fmt: v => `${v} ${LEVELS[v - 1]}`,
  x: MON,
  rows: [
    { label: 'Home Office and suppliers', values: [3, 3, 3, 3, 3, 4, 2, 2, 3, 4, 3, 1] },
    { label: 'Visitors and hotels', values: [1, 1, 2, 2, 3, 4, 4, 2, 3, 4, 3, 2] },
    { label: 'Trails and bike events', values: [1, 1, 3, 4, 4, 3, 2, 2, 3, 4, 3, 1] },
    { label: 'The square and markets', values: [1, 1, 2, 3, 4, 4, 3, 3, 4, 4, 3, 3] },
    { label: 'School-year households', values: [3, 3, 2, 3, 4, 1, 1, 4, 3, 3, 2, 2] },
    { label: 'Moving and home projects', values: [1, 1, 2, 3, 4, 4, 4, 3, 2, 2, 1, 1] },
  ],
  onPick: i => showMonth(i),
  anchor: 'Each level is a judgment from the dated events listed under each month, kept in step with the airport’s monthly counts below. Treat it as a starting guess to test against your own numbers.',
  sources: [SRC.xna, SRC.market, SRC.firstFriday, SRC.schools, SRC.bigSugar],
};

// Dates are the most recent ones published, mostly 2026. They move every year.
const CAL = [
  {
    tide: 'The quietest month. The airport hits its low for the year and Walmart closes its fiscal year on the 31st. Count the cash before spring.',
    clocks: [
      ['Walmart’s fiscal year ends January 31.', SRC.fiscal],
      ['The airport’s quietest month of 2026: 80,335 outbound passengers.', SRC.xna],
      ['The farmers’ market is indoors on Saturdays, 9 to noon, through March.', SRC.indoor],
    ],
    job: 'see whether the slow months sink you', try: ['will-the-slow-months-sink-us', 'Will the slow months sink us?'],
    paste: 'House-cleaning business in Bentonville with two cleaners on payroll. What each month cleared last year before fixed bills: Jan $5,200, Feb $5,600, Mar $7,900, Apr $8,400, May $9,600, Jun $8,800, Jul $7,000, Aug $9,900, Sep $8,300, Oct $8,000, Nov $7,400, Dec $6,100. Fixed bills are $7,500 a month for payroll, insurance, and the van. I start January with $3,000 in the bank. Move-ins peak in May and August.',
  },
  {
    tide: 'Still quiet outside, but supplier teams start a new budget year on the 1st. Pitch now, before the money is spoken for.',
    clocks: [
      ['Walmart’s new fiscal year begins February 1.', SRC.fiscal],
      ['Airport traffic is still near its low: 85,779 in February 2026.', SRC.xna],
    ],
    job: 'rehearse the pitch to a supplier office', try: ['practice-the-interruption', 'Practice the interruption'],
    paste: 'What I plan to say: "Your team\'s new budget year started February 1. We print event signs and table tents, and we can turn a rush order in 24 hours from our shop in Bentonville. I\'d like to be your backup printer for buyer-meeting weeks, starting with one $300 trial order."\nAudience: the operations lead at a supplier office near the Home Office. He already has a printer, hates surprises on invoices, and was burned by a late order last fall.\nDecision needed: a yes to one trial order this quarter.',
  },
  {
    tide: 'The turn. Airport traffic jumps by almost 20,000 passengers, the trails wake up, and spring break empties the schools for a week.',
    clocks: [
      ['Airport traffic climbed from 85,779 in February to 105,414 in March 2026.', SRC.xna],
      ['Spring break in Bentonville Schools: March 22–26, 2027.', SRC.schools],
    ],
    job: 'pick the week to start something', try: ['pick-the-week', 'Which week should we open?'],
    paste: 'Starting a Saturday kids’ bike-skills class in Bentonville, one coach, 12 kids a session, four Saturdays in a row. The goal is local families who sign up again in the fall. Candidate start dates, from the calendar I keep: the Saturday that opens spring break, when many school families leave town and visitors arrive. The second Saturday in April, when the outdoor farmers’ market reopens on the square and families are back. The first Saturday in May, three weeks before school lets out, when weekends fill with graduations and Memorial Day.',
  },
  {
    tide: 'The square comes back. First Friday and the outdoor Saturday market both return, and the trails are at their best.',
    clocks: [
      ['First Friday returns to the square (April 3 in 2026), 3 to 9 p.m.', SRC.firstFriday],
      ['The outdoor farmers’ market opens (April 11 in 2026), Saturdays 7:30 to 1.', SRC.market],
    ],
    job: 'see whether the market booth pays', try: ['will-the-market-booth-pay', 'Will the market booth pay?'],
    paste: 'First outdoor Saturday of the Bentonville farmers’ market. The booth fee is $40. I sell seedling six-packs for $8, and each costs $2.50 to grow and pot. I can bring up to 120. On last April’s opening Saturday I sold 85. On a rainy Saturday two weeks later I sold 30. Unsold seedlings keep for one more week.',
  },
  {
    tide: 'School ends, graduations stack up, and the Census publishes how much the town grew. A good month to ask whether you kept pace.',
    clocks: [
      ['The Census Bureau’s city population estimates come out (May 14 in 2026).', SRC.centerton],
      ['Last day of school in Bentonville: May 21, 2027.', SRC.schools],
      ['Airport traffic climbed to 124,537 in May 2026.', SRC.xna],
      ['The Wednesday market begins (May 6 in 2026).', SRC.wedMarket],
    ],
    job: 'check your growth against the town’s', try: ['growing-or-carried', 'Are you growing, or is the town?'],
    paste: 'Claim: Our veterinary clinic added 300 clients since 2022, so the second location is working.\n\nA · Our records: 2,400 active clients in July 2022. 2,700 active clients in July 2025.\nB · Census Bureau estimates for Bentonville: 58,009 residents on July 1, 2022. 63,057 residents on July 1, 2025.\nC · Our records: the second location opened in January 2024.',
  },
  {
    tide: 'Peak. Walmart’s early-June gatherings, the film festival, the market, and a record month at the airport all land together.',
    clocks: [
      ['Walmart’s shareholders’ meeting (June 4 in 2026, held online).', SRC.shareholders],
      ['Walmart’s associates week falls in early June (the 2025 celebration was June 6).', SRC.associates],
      ['Bentonville Film Festival (June 15–21 in 2026).', SRC.bff],
      ['The airport set a monthly record in June 2026: 129,045.', SRC.xna],
    ],
    job: 'decide whether to staff the wave', try: ['staff-the-wave', 'Staff the wave, or ride it out?'],
    paste: 'Coffee cart outside a Bentonville hotel. Walmart associates week is next week. A normal Monday to Friday sells 400 drinks. Last year’s associates week sold 720, and about 150 more people walked away from the line. A second barista for five 5-hour mornings costs $17 an hour. We clear $3.50 a drink. Our one espresso machine tops out at about 60 drinks an hour, and the rush runs from 7 to 9 a.m.',
  },
  {
    tide: 'The airport’s busiest month, but school is out and the heat pushes everyone outdoors to dawn and dusk.',
    clocks: [
      ['The airport’s busiest month on record: 129,397 in July 2026.', SRC.xna],
      ['School is out until August (the first day was August 11 in 2026).', SRC.schools],
    ],
    job: 'find the quiet hour', try: ['find-the-quiet-hour', 'When is the quiet hour?'],
    paste: 'July in Bentonville. I walk with my dad, who uses a walker, on a paved trail near the museum. He needs 45 minutes and a temperature under 85. People I counted passing our bench in 10 minutes: Saturday 7 a.m. 14, Saturday 10 a.m. 41, Sunday 7 a.m. 9, Tuesday 7 a.m. 11, Tuesday 7 p.m. 26, Thursday 7 p.m. 30. Temperatures I wrote down: 74 to 78 at 7 a.m., 88 at 10 a.m., 91 at 7 p.m. He has physical therapy on Tuesday mornings until 9.',
  },
  {
    tide: 'School starts and the airport drops by about 20,000 passengers. Families who moved over the summer need everything at once.',
    clocks: [
      ['First day of school in Bentonville (August 11 in 2026).', SRC.schools],
      ['Airport traffic fell from 129,397 in July to 108,726 in August 2026.', SRC.xna],
      ['Walmart Open Call applications closed August 3 in 2026.', SRC.openCall],
    ],
    job: 'find where new families’ requests get lost', try: ['the-invisible-queue', 'The invisible queue'],
    paste: 'A Bentonville pediatric dental office gets new-patient requests from its website form, phone calls, and a school-forms portal. The office tracks two numbers: appointments kept per week (about 110) and its review score (4.8). Every August, before school starts, parents who just moved to town need a dental form signed, and several say they "gave up and went elsewhere." The website form goes to an inbox read on Fridays. Calls at lunch go to voicemail. Form-signing visits are booked into the same slots as cleanings.',
  },
  {
    tide: 'The rebound. Travel climbs again and routines are back, so a good September is easy to take credit for.',
    clocks: [
      ['Airport traffic recovered to 112,603 in September 2026.', SRC.xna],
      ['The Wednesday market’s last day (September 30 in 2026).', SRC.wedMarket],
    ],
    job: 'split your change from the season’s', try: ['is-it-you-or-the-tide', 'Is it you, or the tide?'],
    paste: 'Lunch counter near the Bentonville square. In August we started online ordering for pickup. Last September an ordinary week brought in $7,000. This September an ordinary week brought in $8,400. For comparison, last July an ordinary week brought in $5,800, and this July, before online ordering, an ordinary week brought in $6,100. I think online ordering did it. My cousin says September always bounces back when school is in and business travelers return.',
  },
  {
    tide: 'The fall peak. Two race weekends, Open Call, and the last outdoor market and First Friday of the season.',
    clocks: [
      ['Last First Friday of the season (October 2 in 2026).', SRC.firstFriday],
      ['Walmart Open Call (October 7 in 2026).', SRC.openCall],
      ['Little Sugar MTB (October 11) and Big Sugar Gravel (October 17 in 2026).', SRC.bigSugar],
      ['Last outdoor farmers’ market (October 31 in 2026).', SRC.market],
      ['Airport traffic: 121,934 in October 2026.', SRC.xna],
    ],
    job: 'pre-mortem the race-day plan', try: ['pre-mortem-tripwires', 'Pre-mortem with tripwires'],
    paste: 'Plan: our café near the Bentonville square opens at 5:30 a.m. instead of 7 on gravel-race Saturday, with a grab-and-go menu and a bike rack out front.\nConstraints: three staff, one oven, street parking closes for the start line, and last year we sold out of breakfast burritos by 8. We have last year\'s sales by hour.\nLaunch date: race Saturday in mid-October, five weeks out.',
  },
  {
    tide: 'The market moves indoors, Thanksgiving week empties the schools, and holiday hours begin on the square.',
    clocks: [
      ['The indoor farmers’ market begins (November 7 in 2026).', SRC.indoor],
      ['Thanksgiving break in Bentonville Schools: November 23–27, 2026.', SRC.schools],
    ],
    job: 'announce holiday hours so everyone hears the same thing', try: ['one-message-three-listeners', 'One message, three listeners'],
    paste: 'Starting the Saturday before Thanksgiving, our shop on the Bentonville square stays open until 8 p.m. on Fridays and Saturdays through December 23. We close at 3 p.m. on Christmas Eve and reopen December 27. Street parking fills early on the night the square lights go on, so use the public lot behind the shop. Gift wrap is free, and online orders placed by noon can be picked up the same day.',
  },
  {
    tide: 'Offices go quiet over winter break and supplier budgets reset in six weeks. Build the things you were too busy for.',
    clocks: [
      ['Winter break in Bentonville Schools: December 22–31, 2026.', SRC.schools],
      ['The indoor farmers’ market runs Saturdays, with no market on December 26, 2026.', SRC.indoor],
    ],
    job: 'rebuild from this year’s leftovers', try: ['salvage-and-recombine', 'Salvage and recombine'],
    paste: 'Old work:\n- This year\'s 140 quote emails to supplier offices, exported from the inbox.\n- A notes file of the questions buyers asked most: turnaround, minimums, invoicing, and delivery to the Home Office.\n- Three proposals that won and two that lost, with the reasons I wrote down.\nNew thing I want: one quote template and three saved answers, ready before supplier budgets reset on February 1.',
  },
];

const TIDE_CHARTS = [
  {
    title: 'The airport’s year',
    sub: 'Outbound passengers at Northwest Arkansas National Airport, each month of 2026 through October.',
    kind: 'primary', type: 'columns', fmt: k, tableFmt: int, unit: 'passengers', max: 140000,
    x: MON.slice(0, 10),
    series: [{ name: 'Outbound passengers', cls: 'c1', values: [80335, 85779, 105414, 105165, 124537, 129045, 129397, 108726, 112603, 121934] }],
    label: 0,
    anchor: 'Total enplanements from the airport’s own table. For August, Talk Business reported 108,255. November and December were not published when this was checked.',
    sources: [SRC.xna, SRC.xnaAug], try: ['will-the-slow-months-sink-us', 'Will the slow months sink us?'],
  },
  {
    title: 'A town that keeps arriving',
    sub: 'Bentonville’s population on July 1 of each year.',
    kind: 'primary', type: 'columns', fmt: k, tableFmt: int, unit: 'residents', max: 70000,
    x: ['2020', '2021', '2022', '2023', '2024', '2025'],
    series: [{ name: 'Residents', cls: 'c1', values: [54814, 56933, 58009, 59613, 61912, 63057] }],
    label: 0,
    anchor: 'The April 1, 2020 estimates base was 54,213. If your customer count grew less than 15% from July 2020 to July 2025, the town outgrew you.',
    sources: [SRC.cityPop], try: ['growing-or-carried', 'Are you growing, or is the town?'],
  },
  {
    title: 'A market-season week on the square',
    sub: 'How busy the downtown square is by day and time in a week with a First Friday, from 1 (quiet) to 4 (peak).',
    kind: 'generated', type: 'heat', fmt: v => `${v} ${LEVELS[v - 1]}`,
    x: ['Morning', 'Midday', 'Afternoon', 'Evening'],
    rows: [
      { label: 'Monday', values: [1, 2, 1, 1] },
      { label: 'Tuesday', values: [1, 2, 1, 2] },
      { label: 'Wednesday', values: [2, 2, 2, 2] },
      { label: 'Thursday', values: [1, 3, 2, 3] },
      { label: 'First Friday', values: [2, 3, 4, 4] },
      { label: 'Saturday', values: [4, 4, 2, 3] },
      { label: 'Sunday', values: [2, 3, 2, 1] },
    ],
    anchor: 'Shaped around the published hours: the Saturday market runs 7:30 to 1, and First Friday runs 3 to 9 p.m. Count your own block before you trust it.',
    sources: [SRC.market, SRC.firstFriday], try: ['find-the-quiet-hour', 'When is the quiet hour?'],
  },
  {
    title: 'Associates week at a coffee shop',
    sub: 'Daily sales two blocks off the square, in an ordinary June week and in the week Walmart associates are in town.',
    kind: 'generated', type: 'lines', fmt: moneyK, tableFmt: money, unit: 'sales',
    x: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    series: [
      { name: 'Associates week', cls: 'c1', values: [1300, 1500, 1700, 1800, 1900, 1600, 1000] },
      { name: 'Ordinary June week', cls: 'c2', values: [800, 800, 850, 900, 1000, 1150, 800] },
    ],
    anchor: 'The weeks total $10,800 and $6,300, the worked numbers in the experiment. The daily split is illustrative.',
    sources: [SRC.associates], try: ['is-it-you-or-the-tide', 'Is it you, or the tide?'],
  },
  {
    title: 'A good year with a hole in March',
    sub: 'What a Bentonville food truck clears each month before fixed bills, against $4,500 a month in fixed bills.',
    kind: 'generated', type: 'lines', fmt: moneyK, tableFmt: money, unit: 'a month',
    x: MON,
    series: [
      { name: 'Cleared before fixed bills', cls: 'c1', values: [2100, 2400, 4000, 5200, 6800, 7400, 5000, 4300, 5600, 6900, 3800, 2900] },
      { name: 'Fixed bills', cls: 'c2', values: Array(12).fill(4500) },
    ],
    marker: { at: 2, label: 'Balance bottoms out at −$5,000' },
    anchor: 'The year ends $2,400 ahead, and six months still fall short. The shape follows the airport’s year above. These are the experiment’s worked numbers.',
    sources: [SRC.xna], try: ['will-the-slow-months-sink-us', 'Will the slow months sink us?'],
  },
];

// ---------- helpers ----------
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, parent) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
};
const htmlEl = (tag, props = {}, parent) => {
  const el = Object.assign(document.createElement(tag), props);
  if (parent) parent.appendChild(el);
  return el;
};
const text = (parent, x, y, s, attrs = {}) => {
  const t = svgEl('text', { x, y, ...attrs }, parent);
  t.textContent = s;
  return t;
};
// A bar with a 4px rounded data-end and a square baseline end.
const barPath = (x, y, w, h, round, vertical) => {
  const r = Math.min(4, round ? (vertical ? w : h) / 2 : 0, vertical ? h : w);
  if (vertical) return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
};
const niceMax = v => {
  const step = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map(m => m * step).find(m => m >= v) ?? v;
};
const ticks = max => {
  const step = niceMax(max / 4);
  const out = [];
  for (let t = 0; t <= max + 1e-9; t += step) out.push(t);
  return out;
};
const textWidth = s => s.length * 7; // ponytail: 12px system font estimate; measure with getBBox if labels start clipping.

// ---------- tooltip ----------
const tip = document.getElementById('tip');
const showTip = (evt, head, rows) => {
  tip.replaceChildren();
  htmlEl('div', { className: 'head', textContent: head }, tip);
  for (const r of rows) {
    const row = htmlEl('div', { className: 'row' }, tip);
    const key = svgEl('svg', { width: 12, height: 4 }, row);
    svgEl('rect', { width: 12, height: 2, y: 1, class: r.cls }, key);
    htmlEl('strong', { textContent: r.value }, row);
    htmlEl('span', { textContent: r.name }, row);
  }
  tip.hidden = false;
  const box = evt.clientX !== undefined && evt.type !== 'focus'
    ? { x: evt.clientX, y: evt.clientY }
    : (({ right, top }) => ({ x: right, y: top }))(evt.target.getBoundingClientRect());
  const left = Math.min(box.x + 14, innerWidth - tip.offsetWidth - 8);
  const top = box.y + 14 + tip.offsetHeight > innerHeight ? box.y - tip.offsetHeight - 10 : box.y + 14;
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
};
const hideTip = () => { tip.hidden = true; };
const bindHit = (el, group, head, rows, focusable = true) => {
  if (focusable) el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', `${head}: ${rows.map(r => `${r.name} ${r.value}`).join(', ')}`);
  const on = e => { group?.classList.add('hover'); showTip(e, head, rows); };
  const off = () => { group?.classList.remove('hover'); hideTip(); };
  el.addEventListener('pointermove', on);
  el.addEventListener('focus', on);
  el.addEventListener('pointerleave', off);
  el.addEventListener('blur', off);
};

// ---------- renderers ----------
const W = 640;

function stack(svg, c) {
  const labelW = 170, endW = c.endLabel === false ? 8 : 70, bar = 24, gap = 16, top = 4;
  const totals = c.rows.map(r => r.values.reduce((a, b) => a + b, 0));
  const max = Math.max(...totals);
  const plotW = W - labelW - endW;
  const scale = v => (v / max) * plotW;
  const H = top + c.rows.length * (bar + gap);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svgEl('line', { x1: labelW, x2: labelW, y1: 0, y2: H - gap + 4, class: 'axis' }, svg);
  c.rows.forEach((row, i) => {
    const y = top + i * (bar + gap);
    text(svg, labelW - 8, y + bar / 2 + 4, row.label, { 'text-anchor': 'end' });
    const lastIdx = row.values.findLastIndex(v => v > 0);
    let x = labelW;
    row.values.forEach((v, s) => {
      if (!v) return;
      const w = scale(v);
      const drawW = s === lastIdx ? w : Math.max(w - 2, 1);
      const g = svgEl('g', {}, svg);
      const ser = c.series[s];
      svgEl('path', { d: barPath(x, y, drawW, bar, s === lastIdx, false), class: `mark ${ser.cls}` }, g);
      const label = c.fmt(v);
      if (c.series.length > 1 && drawW > textWidth(label) + 16) {
        text(g, x + 8, y + bar / 2 + 4, label, { class: `in${ser.ink === 'dark' ? ' dark' : ''}` });
      }
      const hit = svgEl('rect', { x, y: y - gap / 2, width: Math.max(w, 24), height: bar + gap, class: 'hit' }, g);
      const rows = [{ name: ser.name, value: c.fmt(v), cls: ser.cls }];
      if (c.series.length > 1) rows.push({ name: 'Total', value: c.fmt(totals[i]), cls: '' });
      bindHit(hit, g, row.label, rows);
      x += w;
    });
    if (c.endLabel !== false) text(svg, x + 8, y + bar / 2 + 4, c.fmt(totals[i]), { class: 'value' });
  });
}

function columns(svg, c) {
  const left = 40, bottom = 28, top = 20, H = 240, col = 24, inner = 2;
  const max = c.max ?? niceMax(Math.max(...c.series.flatMap(s => s.values)));
  const plotH = H - top - bottom, plotW = W - left;
  const y = v => top + plotH - (v / max) * plotH;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  for (const t of ticks(max)) {
    svgEl('line', { x1: left, x2: W, y1: y(t), y2: y(t), class: t ? 'grid' : 'axis' }, svg);
    text(svg, left - 8, y(t) + 4, c.fmt(t), { 'text-anchor': 'end' });
  }
  const band = plotW / c.x.length;
  const groupW = c.series.length * col + (c.series.length - 1) * inner;
  c.x.forEach((cat, i) => {
    const gx = left + i * band + (band - groupW) / 2;
    text(svg, left + i * band + band / 2, H - 8, cat, { 'text-anchor': 'middle' });
    c.series.forEach((ser, s) => {
      const v = ser.values[i];
      const x = gx + s * (col + inner);
      const g = svgEl('g', {}, svg);
      svgEl('path', { d: barPath(x, y(v), col, y(0) - y(v), true, true), class: `mark ${ser.cls}` }, g);
      if (c.label === s) text(g, x + col / 2, y(v) - 6, c.fmt(v), { 'text-anchor': 'middle', class: 'value' });
      const hit = svgEl('rect', { x: x - 4, y: top, width: col + 8, height: plotH, class: 'hit' }, g);
      bindHit(hit, g, cat, c.series.map(t => ({ name: t.name, value: (c.tableFmt ?? c.fmt)(t.values[i]), cls: t.cls })));
    });
  });
}

function lines(svg, c) {
  const left = 40, right = 48, bottom = 28, top = 24, H = 240;
  const max = niceMax(Math.max(...c.series.flatMap(s => s.values)));
  const plotH = H - top - bottom, plotW = W - left - right;
  const x = i => left + (i / (c.x.length - 1)) * plotW;
  const y = v => top + plotH - (v / max) * plotH;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  for (const t of ticks(max)) {
    svgEl('line', { x1: left, x2: left + plotW, y1: y(t), y2: y(t), class: t ? 'grid' : 'axis' }, svg);
    text(svg, left - 8, y(t) + 4, c.fmt(t), { 'text-anchor': 'end' });
  }
  c.x.forEach((lab, i) => text(svg, x(i), H - 8, lab, { 'text-anchor': 'middle' }));
  if (c.marker) {
    const mx = x(c.marker.at);
    svgEl('line', { x1: mx, x2: mx, y1: top - 8, y2: top + plotH, class: 'marker-line' }, svg);
    text(svg, mx + 6, top - 10, c.marker.label, { class: 'note' });
  }
  for (const ser of c.series) {
    svgEl('path', { d: ser.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(''), class: `line ${ser.cls}` }, svg);
    const last = ser.values.length - 1;
    svgEl('circle', { cx: x(last), cy: y(ser.values[last]), r: 4, class: `dot ${ser.cls}` }, svg);
    text(svg, x(last) + 10, y(ser.values[last]) + 4, c.fmt(ser.values[last]), { class: 'value' });
  }
  const hair = svgEl('line', { y1: top, y2: top + plotH, class: 'crosshair', visibility: 'hidden' }, svg);
  const dots = c.series.map(ser => svgEl('circle', { r: 4, class: `dot ${ser.cls}`, visibility: 'hidden' }, svg));
  const overlay = svgEl('rect', { x: left, y: top, width: plotW, height: plotH, class: 'hit' }, svg);
  const at = i => {
    hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i));
    hair.setAttribute('visibility', 'visible');
    dots.forEach((d, s) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(c.series[s].values[i])); d.setAttribute('visibility', 'visible'); });
  };
  const rowsAt = i => c.series.map(s => ({ name: s.name, value: c.fmt(s.values[i]), cls: s.cls }));
  let focusIdx = 0;
  overlay.setAttribute('tabindex', '0');
  overlay.setAttribute('aria-label', `${c.title}. Use the arrow keys to step through ${c.x.length} points.`);
  overlay.addEventListener('pointermove', e => {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const loc = p.matrixTransform(svg.getScreenCTM().inverse());
    focusIdx = Math.max(0, Math.min(c.x.length - 1, Math.round(((loc.x - left) / plotW) * (c.x.length - 1))));
    at(focusIdx); showTip(e, c.x[focusIdx], rowsAt(focusIdx));
  });
  const clear = () => { hair.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); hideTip(); };
  overlay.addEventListener('pointerleave', clear);
  overlay.addEventListener('blur', clear);
  overlay.addEventListener('focus', e => { at(focusIdx); showTip(e, c.x[focusIdx], rowsAt(focusIdx)); });
  overlay.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    focusIdx = Math.max(0, Math.min(c.x.length - 1, focusIdx + (e.key === 'ArrowRight' ? 1 : -1)));
    at(focusIdx); showTip({ type: 'focus', target: overlay }, c.x[focusIdx], rowsAt(focusIdx));
  });
}

// A grid of 1-to-4 levels: rows are streams, columns are months or day parts.
// Cells are pointer targets only. Keyboard and screen-reader users get the table under the
// chart, and the month buttons when the chart has a picker.
const LEVELS = ['Quiet', 'Steady', 'Busy', 'Peak'];
function heat(svg, c) {
  const labelW = 190, top = 22, cell = 28, gap = 3;
  const colW = (W - labelW) / c.x.length;
  const H = top + c.rows.length * (cell + gap);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  c.x.forEach((lab, i) => text(svg, labelW + i * colW + colW / 2, 14, lab, { 'text-anchor': 'middle', class: 'col' }));
  c.rows.forEach((row, r) => {
    const y = top + r * (cell + gap);
    text(svg, labelW - 8, y + cell / 2 + 4, row.label, { 'text-anchor': 'end' });
    row.values.forEach((v, i) => {
      const g = svgEl('g', {}, svg);
      const rect = svgEl('rect', { x: labelW + i * colW + 1, y, width: colW - 2, height: cell, rx: 3, class: `mark h${v}` }, g);
      bindHit(rect, g, `${row.label} · ${c.x[i]}`, [{ name: `${v} of 4`, value: LEVELS[v - 1], cls: `h${v}` }], false);
      if (c.onPick) rect.addEventListener('click', () => c.onPick(i));
    });
  });
  if (c.onPick) {
    const pick = svgEl('rect', { y: 1, width: colW, height: H - 1, rx: 5, class: 'pick' }, svg);
    c.setPick = i => {
      pick.setAttribute('x', labelW + i * colW);
      svg.querySelectorAll('text.col').forEach((t, n) => t.classList.toggle('on', n === i));
    };
  }
}

// ---------- page ----------
const sourceLine = (parent, sources, prefix) => {
  if (!sources.length) return;
  const p = htmlEl('p', { className: 'source', textContent: prefix }, parent);
  sources.forEach((s, i) => {
    if (i) p.append('; ');
    htmlEl('a', { href: s.url, textContent: s.text, rel: 'noreferrer' }, p);
  });
  p.append('.');
};

function table(parent, c) {
  const details = htmlEl('details', {}, parent);
  htmlEl('summary', { textContent: 'Show the numbers as a table' }, details);
  const t = htmlEl('table', {}, details);
  const head = htmlEl('tr', {}, htmlEl('thead', {}, t));
  const body = htmlEl('tbody', {}, t);
  const cols = c.type === 'heat' ? c.x : c.series.map(s => s.name);
  htmlEl('th', { textContent: '' }, head);
  cols.forEach(n => htmlEl('th', { textContent: n }, head));
  const rows = c.type === 'stack' || c.type === 'heat'
    ? c.rows.map(r => [r.label, ...r.values])
    : c.x.map((lab, i) => [lab, ...c.series.map(s => s.values[i])]);
  const fmt = c.tableFmt ?? c.fmt;
  for (const r of rows) {
    const tr = htmlEl('tr', {}, body);
    htmlEl('th', { textContent: r[0], scope: 'row' }, tr);
    r.slice(1).forEach(v => htmlEl('td', { className: 'num', textContent: fmt(v) }, tr));
  }
}

function legend(parent, c) {
  const series = c.type === 'heat' ? LEVELS.map((name, i) => ({ name: `${i + 1} ${name}`, cls: `h${i + 1}` })) : c.series;
  if (series.length < 2) return;
  const ul = htmlEl('ul', { className: 'legend' }, parent);
  for (const s of series) {
    const li = htmlEl('li', {}, ul);
    const key = svgEl('svg', { width: 12, height: 12, 'aria-hidden': 'true' }, li);
    if (c.type === 'lines') svgEl('rect', { y: 5, width: 12, height: 2, class: s.cls }, key);
    else svgEl('rect', { width: 12, height: 12, rx: 3, class: s.cls }, key);
    li.append(s.name);
  }
}

function tiles(parent, list) {
  for (const a of list) {
    const tile = htmlEl('div', { className: 'tile' }, parent);
    htmlEl('span', { className: 'badge primary', textContent: 'Primary source' }, tile);
    htmlEl('div', { className: 'label', textContent: a.label }, tile);
    htmlEl('div', { className: 'value', textContent: a.value }, tile);
    if (a.note) htmlEl('p', { className: 'source', textContent: a.note }, tile);
    sourceLine(tile, [a.src], '');
  }
}

function card(parent, c) {
  const el = htmlEl('section', { className: 'card' }, parent);
  const head = htmlEl('header', {}, el);
  htmlEl('h3', { textContent: c.title }, head);
  htmlEl('span', { className: `badge ${c.kind}`, textContent: c.kind === 'primary' ? 'Primary source' : 'Generated' }, head);
  htmlEl('p', { className: 'sub', textContent: c.sub }, el);
  legend(el, c);
  const svg = svgEl('svg', { class: 'chart', role: c.type === 'heat' ? 'img' : 'group', 'aria-label': `${c.title}. ${c.sub} The table below has every value.` }, el);
  ({ stack, columns, lines, heat })[c.type](svg, c);
  table(el, c);
  htmlEl('p', { className: 'source', textContent: c.anchor }, el);
  sourceLine(el, c.sources, c.kind === 'primary' ? 'Source: ' : 'Anchors: ');
  if (c.try) {
    const tryP = htmlEl('p', { className: 'try', textContent: 'Work this scenario: ' }, el);
    htmlEl('a', { href: `../#${c.try[0]}`, textContent: c.try[1] }, tryP);
  }
}

// ---------- the month picker ----------
const panel = document.getElementById('month-panel');
const monthButtons = MONTHS.map((name, i) => {
  const b = htmlEl('button', { type: 'button', textContent: name.slice(0, 3) }, document.getElementById('months'));
  b.setAttribute('aria-label', name);
  b.addEventListener('click', () => showMonth(i));
  return b;
});

function showMonth(i) {
  const m = CAL[i];
  monthButtons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
  TIDE.setPick(i);
  panel.replaceChildren();
  htmlEl('h3', { textContent: MONTHS[i] }, panel);
  htmlEl('p', { className: 'lede', textContent: m.tide }, panel);
  const levels = htmlEl('dl', {}, panel);
  for (const [term, level] of [['Running high', 4], ['Running low', 1]]) {
    const names = TIDE.rows.filter(r => r.values[i] === level).map(r => r.label);
    htmlEl('dt', { textContent: term }, levels);
    htmlEl('dd', { textContent: names.join(', ') || (level === 4 ? 'Nothing at peak' : 'Nothing quiet') }, levels);
  }
  htmlEl('h4', { textContent: 'On the calendar' }, panel);
  const ul = htmlEl('ul', { className: 'clocks' }, panel);
  for (const [line, src] of m.clocks) {
    const li = htmlEl('li', { textContent: line + ' ' }, ul);
    htmlEl('a', { href: src.url, textContent: 'Source', rel: 'noreferrer', title: src.text }, li);
  }
  htmlEl('h4', { textContent: `This month’s job: ${m.job}` }, panel);
  const pre = htmlEl('pre', { textContent: m.paste, tabIndex: 0 }, panel);
  const actions = htmlEl('p', { className: 'actions' }, panel);
  const copy = htmlEl('button', { type: 'button', textContent: 'Copy this case' }, actions);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(m.paste);
      copy.textContent = 'Copied';
      clearTimeout(copy.reset);
      copy.reset = setTimeout(() => { copy.textContent = 'Copy this case'; }, 2000);
    } catch {
      // Clipboard access can be refused; select the text so one keystroke copies it.
      getSelection().selectAllChildren(pre);
      copy.textContent = 'Selected. Press Ctrl or Cmd + C';
    }
  });
  actions.append(' Then paste it into ');
  htmlEl('a', { href: `../#${m.try[0]}`, textContent: m.try[1] }, actions);
  actions.append('.');
}

tiles(document.getElementById('tide-anchors'), TIDE_ANCHORS);
card(document.getElementById('tide-table'), TIDE);
showMonth(new Date().getMonth());
for (const c of TIDE_CHARTS) card(document.getElementById('tide-charts'), c);
tiles(document.getElementById('anchors'), ANCHORS);
for (const c of CHARTS) card(document.getElementById('charts'), c);
