import { once } from 'node:events';
import { access, mkdir, readFile } from 'node:fs/promises';
import { dirname, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import httpServer from 'http-server';
import { chromium } from 'playwright';

const generatorRoot = new URL('../generator/', import.meta.url);
const presetsFile = new URL('./lib/print-presets.json', import.meta.url);
const usage = 'Usage: node tools/render.mjs <deck.json> [--preset letter-poker-3x3] '
  + '[--out dist/pdf/<deckname>.pdf] [--arrangement doublesided|front_only]';

async function readJson(path, description) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${description}: ${error.message}`);
  }
}

async function openPage(context, url) {
  const page = await context.newPage();
  const response = await page.goto(url);
  if (!response?.ok()) {
    throw new Error(`Could not load ${url} (HTTP ${response?.status() ?? 'unknown'}).`);
  }
  return page;
}

async function printDeck(baseUrl, deck, preset, overrides, path) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const editor = await openPage(context, `${baseUrl}/index.html`);
    const rendered = await editor.evaluate(({ deck, preset, overrides }) => {
      const options = { ...default_card_options(), ...preset, ...overrides };
      const cards = legacy_card_data(deck);
      const renderIcon = window.card_element_icon;

      // Add deck context to the renderer's existing error for unknown icons.
      window.card_element_icon = (card, options) => {
        try {
          return renderIcon(card, options);
        } catch (error) {
          const index = cards.findIndex(entry => entry === card || entry.back === card);
          const title = cards[index]?.title || card.title || 'Untitled';
          const position = index >= 0 ? ` (#${index + 1})` : '';
          throw new Error(`Could not render icons for card ${JSON.stringify(title)}${position}: ${error.message}`);
        }
      };
      try {
        return { ...card_pages_generate_html(cards, options), options };
      } finally {
        window.card_element_icon = renderIcon;
      }
    }, { deck, preset, overrides });
    await editor.close();

    const output = await openPage(context, `${baseUrl}/output.html`);
    await output.evaluate(async ({ style, html, pages, options }) => {
      await new Promise((done) => insertCards(style, html, done));
      if (options.crop_marks) cropMarks(pages, options);
      await document.fonts.ready;
    }, rendered);

    await mkdir(dirname(path), { recursive: true });
    await output.pdf({ path, preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      preset: { type: 'string', default: 'letter-poker-3x3' },
      out: { type: 'string' },
      arrangement: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (positionals.length !== 1) throw new Error(`Expected one deck JSON file.\n${usage}`);

  const presets = await readJson(presetsFile, 'print presets');
  if (!Object.hasOwn(presets, values.preset)) {
    throw new Error(`Unknown preset ${JSON.stringify(values.preset)}. Choose ${Object.keys(presets).join(' or ')}.`);
  }
  const overrides = {};
  if (values.arrangement !== undefined) {
    if (!['doublesided', 'front_only'].includes(values.arrangement)) {
      throw new Error('Expected --arrangement doublesided or front_only.');
    }
    overrides.card_arrangement = values.arrangement;
  }

  const [deckFile] = positionals;
  const deck = await readJson(deckFile, `deck ${JSON.stringify(deckFile)}`);
  if (!Array.isArray(deck) || !deck.length || deck.some(card => !card || typeof card !== 'object' || Array.isArray(card))) {
    throw new Error(`Deck ${JSON.stringify(deckFile)} must be a non-empty JSON array of cards.`);
  }
  const path = resolve(values.out ?? `dist/pdf/${parse(deckFile).name}.pdf`);

  try {
    await access(new URL('css/icons.css', generatorRoot));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.warn('Warning: generator/css/icons.css is missing. Run npm run build to generate the icons.');
  }

  const server = httpServer.createServer({ root: fileURLToPath(generatorRoot) });
  const host = '127.0.0.1';
  const listening = once(server.server, 'listening');
  server.listen(0, host);
  await listening;
  try {
    await printDeck(`http://${host}:${server.server.address().port}`, deck, presets[values.preset], overrides, path);
  } finally {
    await promisify(server.server.close.bind(server.server))();
  }
  console.log(`Wrote ${path}`);
}

main().catch(error => {
  console.error(`PDF generation failed: ${error.message}`);
  process.exitCode = 1;
});
