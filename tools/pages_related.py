"""
Related tools: our sister sites, run by the same team, with screenshots and
deep links. Screenshots live in site/images/screens (1440 x 900 plus -800).

Keep links to sister sites relevant and in context. Don't add them to every
page's footer with keyword anchors: that reads as a link network.
"""
from kit import OPERATOR
from pages_guides import HOME, guide_page

CEP = 'https://cityenergypartnerships.co.uk/'
SOLAR = 'https://uksolarcalculator.co.uk/'
HHI = 'https://hhinsights.co.uk/'
HOSP = 'https://hospitalenergy.co.uk/'


def screen(name, alt):
    big, small = f'images/screens/{name}.jpg', f'images/screens/{name}-800.jpg'
    return (f'<figure class="figure screen"><img src="{big}" srcset="{small} 800w, {big} 1440w" '
            f'sizes="(max-width: 860px) 100vw, 860px" width="1440" height="900" alt="{alt}" loading="lazy"></figure>')


def site_block(id_, name, href, who, body, uses, links, img, alt):
    use = ''.join(f'<li>{u}</li>' for u in uses)
    more = ''.join(f'<li><a href="{h}" rel="noopener">{t}</a></li>' for h, t in links)
    return f'''
<section class="tool-block" id="{id_}">
<h2>{name}</h2>
<p class="tool-who">{who}</p>
{screen(img, alt)}
{body}
<h3>Use it for</h3>
<ul>{use}</ul>
<h3>Start here</h3>
<ul>{more}</ul>
<p><a class="btn btn-teal" href="{href}" rel="noopener">Visit {name}</a></p>
</section>'''


BLOCKS = {
  'cep': site_block('city-energy-partnerships', 'City Energy Partnerships', CEP, 'For councils and their estates',
      '<p>Our newest site, built for councils. Its estate analyser ranks every metered council building side by side and groups them into a decarbonisation programme: quick wins, solar first, heat pump ready and capacity check. Alongside it are a council solar calculator, a monthly funding tracker, and guides to partnerships, frameworks, heat networks and every type of council building.</p>',
      ['ranking a whole estate of schools, leisure centres, offices, libraries and depots',
       'knowing which council and public sector funding is open this month',
       'choosing between frameworks, energy performance contracts and long-term partnerships'],
      [(CEP + 'analyser/#sample-estate', 'Open the twelve-building sample council estate'), (CEP + 'funding-tracker.html', 'Funding and frameworks tracker'), (CEP + 'energy-partnerships.html', 'Long-term energy partnerships')],
      'cep-analyser', 'City Energy Partnerships estate analyser showing a made-up council estate ranked, with a programme outline'),
  'solar': site_block('uk-solar-calculator', 'UK Solar Calculator', SOLAR, 'For commercial and public sector solar',
      '<p>Our longest-running tool: a free solar calculator for UK businesses and public bodies. Get a quick estimate from a postcode and roof area, or draw roofs on a map for a full 25-year model, with guides to cost, payback, funding and grid connection.</p>',
      ['a two-minute solar estimate from a postcode and roof area',
       'comparing buying outright with a zero upfront cost power purchase agreement',
       'planning permission and grid connection questions'],
      [(SOLAR + 'calculator.html', 'Open the solar calculator'), (SOLAR + 'zero-upfront-cost-solar.html', 'How zero upfront cost solar works'), (SOLAR + 'planning-and-grid.html', 'Planning permission and grid connection')],
      'uksolar-calculator', 'UK Solar Calculator showing estimated first-year savings, payback and 25-year benefit'),
  'hhi': site_block('half-hourly-insights', 'Half Hourly Insights', HHI, 'For any business or public sector meter',
      '<p>The original half-hourly analyser, for any organisation with half-hourly meters. Its guides go deep on the data itself: reading heatmaps, base load, supply capacity, benchmarks, prices, and how to get data from each of the big suppliers.</p>',
      ['analysing offices, schools, warehouses, shops and leisure sites',
       'step-by-step help getting half-hourly data from your supplier',
       'electricity prices, non-energy charges and where they are heading'],
      [(HHI + 'analyser/', 'Open the analyser'), (HHI + 'reading-a-heatmap.html', 'How to read a half-hourly heatmap'), (HHI + 'non-energy-costs-outlook.html', 'Where non-energy costs are heading')],
      'hhinsights-heatmap', 'Half Hourly Insights showing a year of half-hourly readings as a heatmap'),
  'hosp': site_block('hospital-energy-insights', 'Hospital Energy Insights', HOSP, 'For NHS and healthcare estates',
      '<p>The healthcare version, for NHS trusts, health boards and independent hospitals. It covers the hard questions large sites face: moving away from gas CHP, electrical capacity for heat pumps, NHS net zero targets and funding.</p>',
      ['analysing hospitals, clinics and other 24-hour sites',
       'planning a move away from gas CHP',
       'checking electrical capacity before heat pumps on large sites'],
      [(HOSP + 'analyser/', 'Open the analyser'), (HOSP + 'moving-away-from-chp.html', 'Moving away from CHP'), (HOSP + 'healthcare-estates-decarbonisation.html', 'The healthcare estates challenge')],
      'hospital-site', 'Hospital Energy Insights showing a 24-hour hospital site with its base load and cost'),
}


def related_page(order, lead, answer, table_rows, faq_extra):
    rows = ''.join(f'<tr><td>{a}</td><td><a href="#{b}">{c}</a></td></tr>' for a, b, c in table_rows)
    ids = {'cep': ('city-energy-partnerships', 'City Energy Partnerships'), 'solar': ('uk-solar-calculator', 'UK Solar Calculator'),
           'hhi': ('half-hourly-insights', 'Half Hourly Insights'), 'hosp': ('hospital-energy-insights', 'Hospital Energy Insights')}
    return guide_page(
      'related-tools.html',
      'Related free energy tools from the same team',
      'Our other tools',
      lead,
      'Sister sites from the same team: ' + ', '.join(ids[k][1] for k in order) + '. Same methods, no sign-up, data stays on your computer.',
      f'''
<p class="answer">{answer}</p>

<h2 id="which">Which site when</h2>
<div class="table-wrap"><table><thead><tr><th>You want to</th><th>Use</th></tr></thead><tbody>{rows}</tbody></table></div>
<p>All of them are run by {OPERATOR} and use the same methods and assumptions, so results carry across.</p>
{''.join(BLOCKS[k] for k in order)}
''',
      [('which', 'Which site when')] + [ids[k] for k in order],
      [('Are the other sites free too?', 'Yes. None of them needs an account, and none charges a fee.'),
       ('Who runs them?', f'The same team, {OPERATOR}, using the same methods and assumptions.'),
       ('Is my data shared between the sites?', 'No. The analysers run in your web browser and nothing is uploaded, so no data passes between sites or to us.')] + faq_extra,
      [('index.html', 'Home', 'Back to this site.'), ('guides.html', 'Guides', 'Everything on this site.')],
      'Sister sites from the same team: ' + ', '.join(ids[k][1] for k in order) + ', with what each is for.',
      crumbs=[HOME, ('Our other tools', 'related-tools.html')])


PAGES = [related_page(
  ['cep', 'hhi', 'solar'],
  'Hospital Energy Insights is one of four free tools from the same team. Here are the other three, and when to use each.',
  'The same team runs three other free sites. City Energy Partnerships is built for councils, which often share sites, heat networks and partners with local NHS bodies. Half Hourly Insights is the general analyser for any business or public sector meter. UK Solar Calculator gives solar estimates and guides for any roof.',
  [('Work with a council on a shared site or heat network', 'city-energy-partnerships', 'City Energy Partnerships'),
   ('Find council and public sector funding and frameworks', 'city-energy-partnerships', 'City Energy Partnerships'),
   ('Analyse offices, warehouses or shops outside healthcare', 'half-hourly-insights', 'Half Hourly Insights'),
   ('Get a quick solar estimate for a single roof', 'uk-solar-calculator', 'UK Solar Calculator')],
  [('Our trust works with the local council. Where should they start?', 'Point them to City Energy Partnerships. It reads the same half-hourly files and ranks council buildings, so you can compare both estates using the same method.')])]
