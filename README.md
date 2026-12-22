# Raasta

When Kanpur floods, the flooded road and the jammed road are different places. Raasta shows both: which roads closed in a real storm, where their traffic went, and which repair helps most.

This is a planning model, not a flood warning.

Open the app: **<https://raasta-tan.vercel.app>**. It is laid out for laptop and phone screens, and you do not need an account.

![The 8 September 2025 storm in Raasta. Juhi Khalwa underpass is closed, other roads are slowed, and the side panel compares three bridges with the news.](docs/images/storm.jpg)

The project was built for Hack Uttar Pradesh 2026, in the spatial web and civic infrastructure track.

## The problem

On 8 September 2025 rain closed the Juhi Khalwa underpass in Kanpur. Its traffic moved to three other bridges and they jammed. Near Hallet hospital, 11 or more ambulances were stuck for about two hours, [Amar Ujala reported](https://www.amarujala.com/uttar-pradesh/kanpur/kanpur-disaster-rained-city-jammed-waterlogging-in-localities-vehicles-overturned-in-pits-2025-09-09).

A list of waterlogged places leaves out those bridges. Raasta is meant for a municipal zonal engineer who has to decide where to send pumps and traffic staff before the next storm. It has no link to Kanpur Nagar Nigam.

## What it does

- **Plays a storm.** Choose one of five storms from 2025. The reported roads close or slow down, traffic moves to other roads, and the ground rises where trips take longer. The city is drawn at night in 3D, with its rivers, lakes and parks, and with building heights estimated from satellite images. Up close you see cars, shops, barriers at closed roads and pillars under the bridges. Cars show where trips go, not how many there are. Windows, shops and trees are only decoration, and buildings, bridges and the railway are drawn taller than they are.
- **Compares the model with the news.** Each bridge shows what the model says beside what was reported, including the misses.
- **Names one place to fix first.** You can open the planned bridge at Juhi Khalwa and watch the delay fall. If the model's four traffic settings disagree, the app says "too close to call".
- **Answers questions in Hindi and English.** Ask where the traffic goes or how often a place flooded. The map moves to the answer. An AI model only sorts the question; the app writes every sentence from its stored results. It says so when it cannot answer, for example when you ask what is flooded now.
- **Prints a duty sheet.** One A4 page, in Hindi or English, lists where to pump first, which bridges need traffic staff, and the news sources.
- **Reads flood reports.** Paste a report in Hindi or English, or choose a close photo of one news story. The app fills in the place, date and depth, and you check them before the report goes on the map.
- **Shows its test results.** "How we tested" lists every check, with the missed ones first.

![The closed Juhi Khalwa underpass up close, with barriers at both ends, the railway over it and cars on the roads around it.](docs/images/close-up.jpg)

![The duty sheet for a storm like 8 September 2025.](docs/images/duty-sheet.jpg)

## How it works

```
Python, run ahead of time               Browser
OpenStreetMap roads                     static files
+ WorldPop population                     -> 3D map and moving traffic
+ flooded places from the news            -> bridge comparison, repairs, answers, duty sheet
  -> traffic in each storm              One server function
  -> traffic after each repair            -> report, photo or question to text and fields
  -> checks
```

Trips start where people live, and more of them end near the city centre. A road closes if the news says it was barricaded or the water was at least 30 cm deep. Otherwise it slows to 5 km/h. The model then finds new routes for every trip and compares travel times.

Each storm is calculated under four traffic settings. They differ in how far people travel, how strongly the centre draws them, how much through traffic there is and how widely drivers spread out. The app states a finding only if all four agree.

All results are calculated ahead of time and saved as files. The app needs no map tiles, fonts or other online services. After the first screen, it loads the other storms in the background. From then on, only a new report, photo or question needs a connection. Four saved questions work without one.

## How it was tested

Six of the eight checks passed. The targets were set before the checks ran.

| Check | Target | Result | |
|---|---|---|---|
| With Juhi Khalwa closed, traffic moves to the Naya and Govindnagar flyovers | Both in the top three in all 8 runs | 5 of 8 runs | **Missed** |
| The report reader finds place, date and depth in photos of whole made-up newspaper pages | At least 85% of fields right | 117 of 180 fields (65%) | **Missed** |
| Juhi Khalwa is the first place to repair | Removes the most delay in all 4 settings | 4 of 4, removing 14 to 18% of the storm's delay | Passed |
| Roads near reported jams gain more traffic than similar junctions | Score above 0.5 (chance), with p below 0.05, in all 4 settings | 0.69 to 0.85 | Passed |
| Busy junctions in the model are busy in the city's own counts | Median rank correlation of at least 0.4 | 0.43, with half of the trials between 0.20 and 0.61 | Passed |
| The report reader finds place, date and depth in Hindi news | At least 85% of fields right | 175 of 180 fields (97%) | Passed |
| It does the same from close photos of made-up newspaper pages | At least 85% of fields right | 156 of 180 fields (87%) | Passed |
| The question box understands Hindi and English questions | At least 90% of questions | 45 of 50 (90%) | Passed |

Read these results with the following in mind:

- **The missed bridge check was a stop rule.** Missing it was meant to end the project. After seeing the result, the author kept the map and narrowed the claim. With only Juhi Khalwa closed, both bridges are in the top three in all four settings. In the whole storm Naya still is, but Govindnagar is there in only one of four, so the app calls it too close to call.
- **Jhakarkati is a miss.** The news named it as jammed, and the model does not show that.
- **A simple rule does well too.** Picking the three bridges nearest to Juhi Khalwa finds two of the three in the news.
- **The jam check is weaker away from the water.** Of the 12 jams that could be compared, 7 are beside a flooded road. With the other 5 alone, one of the four settings misses the target (p = 0.07).
- **Most fields in the reader's test are empty.** Leaving every field blank would score 61%. The reader found 50 of 51 stated places and 20 of 20 stated depths, and it filled in 4 values that were not in the text. No sentence gave a full date, so reading dates is untested.
- **Photo reading is weaker than its score looks.** It got 33 of the 51 places and 18 of the 20 depths right, so every report has to be checked by eye. When the photo shows a whole page, it gets only 6 of the 51 places. The app therefore asks for one story in each photo.
- **The photos are not real.** A program prints the test sentences in made-up newspaper pages and photographs them on a table in 3D, with folds, shadows, tilt and blur. No real phone photo was tested.
- **The questions were written for this app.** They were not collected from people in Kanpur. The box recognised all 12 questions that it must not answer. For questions about traffic and trips, the place was not compared. The photo and question tests were scored once, after their instructions were final.

The full record is in [`data/checks.json`](data/checks.json), and in the files ending in `_check.json` in [`web/public/data/`](web/public/data/).

## Limits

- Roads never fill up in the model, so it cannot judge a wider road or a second bridge beside an old one.
- One-way rules are left out.
- The model adds about 2 km when Juhi Khalwa closes. [Amrit Vichar](https://www.amritvichar.com/uttar-pradesh/kanpur/kanpur-news--no-one-will-drown-in-the-waterlogging-at-juhi-khalwa-bridge-anymore--a-railway-bridge-will-be-built/article-585218) reports a trip of 5 to 6 km.
- The junction counts come from a chart in an undated draft plan, probably from about 2010.
- Flooded places were outlined by hand from news reports. The outlines do not show how far the water spread.
- The model does not forecast floods and gives no real vehicle numbers or repair costs.

## Run the app

You need Node.js 22.12 or newer. The calculated results are in the repository, so the Python part is not needed.

```sh
cd web
npm ci
npm run dev
```

Open the address that Vite prints. The map, duty sheet and test page work straight away, and so do the saved examples and questions.

To read new reports, photos and questions, create an [Adaption](https://adaptionlabs.ai/) API key. Copy `.env.example` to `.env` in the project folder, put the key there and restart the app. The key stays on the server and is never sent to the browser.

The live app is hosted on [Vercel](https://vercel.com/) from the `web` folder, with the key saved in its project settings.

## Run the tests

```sh
cd web
npm test
npx tsc --noEmit
npx playwright install chromium
npm run e2e
```

```sh
cd pipeline
uv run pytest
```

## Calculate the results again

You need [uv](https://docs.astral.sh/uv/) and Python 3.12 or newer.

1. Download the roads, railways, rivers, lakes and parks, and the Kanpur part of the building heights. Files that are already there are kept.

   ```sh
   cd pipeline
   uv run python -m raasta fetch
   ```

2. Download the [WorldPop 2020 file for India](https://data.worldpop.org/GIS/Population/Global_2000_2020_Constrained/2020/BSGM/IND/ind_ppp_2020_constrained.tif) (531 MB) and save it in `data/raw/`.

3. Run the checks, then write the files for the app. The export took about 13 minutes on the author's laptop.

   ```sh
   uv run python -m raasta check
   uv run python -m raasta export
   ```

`check` ends with an error code because the stop rule was missed. New OpenStreetMap data can change the results slightly.

## Where things are

| Folder | Contents |
|---|---|
| `data/` | Flooded places, storms with their sources, bridges, jams, junction counts, labels for the AI tests and check results |
| `pipeline/` | The traffic model, checks and export, in Python |
| `web/src/map/` | The 3D map |
| `web/src/panels/` | The side panel, report box, duty sheet and test page |
| `web/src/ask/` | Questions and their answers |
| `web/api/` | The server function that reads reports, photos and questions |
| `web/scripts/` | Scoring of the AI model, and the made-up newspaper pages for the photo test |

## Use of AI

**In the app.** Google's Gemma 4 31B model (`gemma-4-31b-it`), hosted by Adaption, reads reports, copies text out of photos and sorts questions by topic, storm and place. Reports, photos and questions are sent to Adaption for this. The app does not store them. Photos are made smaller in the browser first, which also removes any location saved in the file. The traffic model and its findings use no AI.

**In the making.** The code, tests and text were written with Claude Code, an AI coding assistant, under the direction of the entrant. The entrant chose the idea, the design and the claims, and confirmed the labels for the Hindi test. The questions and labels of the question test were written by Claude Code before the first run.

## Data and credits

- Roads, railways, rivers, lakes and parks: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License.
- Population: [WorldPop](https://www.worldpop.org/) 2020, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The home lights on the map are calculated from it, one for every 100 people.
- Building heights: Google [Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/), 2023, under CC BY 4.0, made from Copernicus Sentinel-2 images. W. Sirko, E. A. Brempong, J. T. C. Marcos, et al. "High-Resolution Building and Road Detection from Sentinel-2", [arXiv:2310.11622](https://arxiv.org/abs/2310.11622), 2023. The heights are estimates and only draw the city. The traffic model does not use them.
- Junction counts: Kanpur Comprehensive Mobility Plan, draft, Urban Mass Transit Company Limited.
- Storm reports: Amar Ujala and The Daily Jagran. [`data/storms.json`](data/storms.json) links to the report for each storm. The news text is not in the repository.
- Font: [Anek Devanagari](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License, from [Fontsource](https://fontsource.org/).
- App: [React](https://react.dev/), [MapLibre GL JS](https://maplibre.org/), [Three.js](https://threejs.org/), [Vite](https://vite.dev/) and [TypeScript](https://www.typescriptlang.org/).
- Model: [NumPy](https://numpy.org/), [SciPy](https://scipy.org/) and [Rasterio](https://rasterio.readthedocs.io/).
- Tests: [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/) and [pytest](https://pytest.org/).

Other projects have looked at related questions. [BaadhDrishti](https://builder.aws.com/content/3KY89U51xxhZcBmo0v9XJ4cOi4o/which-villages-lost-every-road-to-a-hospital-building-baadhdrishti-on-aws) finds settlements cut off from hospitals after a flood, and researchers have studied how flooding disrupts traffic in [Newcastle](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4892443/).

## Licence

The code is under the [MIT licence](LICENSE). The map and population data keep their own licences, listed under "Data and credits". This includes the files in `web/public/data/` that are calculated from them.
