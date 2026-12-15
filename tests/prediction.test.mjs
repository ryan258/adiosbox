import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { cleanCase } from '../assets/js/cases.js';
import { cleanProgress, reviewRequest, sameScenario, verdict } from '../assets/js/play-state.js';
import { canaryHistory } from '../assets/js/prompt-experiments.js';
import cards from '../data/plays.json' with { type: 'json' };

const experiments = new URL('../data/experiments/', import.meta.url);
const yaml = slug => readFileSync(new URL(slug + '.yaml', experiments), 'utf8');
const base = { choice: 'E', custom: 'Private dictation', label: 'E Custom', answer: 'A finished reply',
  question: 'What changes?', review: 'Check the gate.', warning: '', pending: false, open: true, source: 'run' };

test('prediction cards cover the catalog, alternate examples and additional lab cases', () => {
  assert.deepEqual(Object.keys(cards).sort(), readdirSync(experiments).filter(x => x.endsWith('.yaml')).map(x => x.slice(0,-5)).sort());
  for (const [slug, card] of Object.entries(cards)) {
    const definition = yaml(slug);
    const count = definition.split('  cases:\n')[1]?.split('  samples:\n')[0].match(/^    - /gm)?.length || 1;
    assert.equal(1 + (card.more?.length || 0), count, slug);
    for (const variant of [card, ...(card.more || []), card.probe]) {
      assert.ok(variant.question && variant.options.length >= 2 && variant.options.length <= 4, slug);
      assert.equal(new Set(variant.options).size, variant.options.length, slug);
      if (variant.key) assert.ok('ABCD'.slice(0,variant.options.length).includes(variant.key), slug);
      if (variant !== card.probe) assert.ok(variant.reason, slug);
    }
    for (const kind of ['beer','canary','haywire']) assert.ok(card.focus[kind], slug);
    assert.ok(card.check, slug);
  }
});

test('prediction verdicts use the exact setup and leave custom and open choices ungraded', () => {
  const ferry = cards['the-last-ferry-before-dawn'];
  assert.equal(verdict(ferry, 'C'), 'Correct. ');
  for (const choice of ['E','']) assert.equal(verdict(ferry, choice), '');
  assert.equal(verdict(cards['competing-explanations'],'B'), '');
  const fields = [{name:'notes',value:'57',original:'54'},{name:'minutes',value:'5',original:'5'}];
  assert(!sameScenario(fields, {}));
  assert(sameScenario(fields, {notes:'57'}));
  assert(!sameScenario(fields, {notes:'57',minutes:'6'}));
});

test('prediction recovery preserves a twist, a blind pair and a paused approval without request secrets', () => {
  const record = { id: '00000000-0000-4000-8000-000000000000', experiment: 'the-last-ferry-before-dawn',
    savedAt: 1, name: 'dispatch', expected: '', model: '', revision: '', graphRevision: '', fields: {notes:'57'} };
  assert.equal(cleanCase(record).progress, undefined);
  const progress = { ...base, parent: { ...base, inputs: ['54'], apiKey:'discard me' },
    checkpoint: {input:'57', node:'prepare', model:'test/model', content:'proposal', edits:['change']},
    blind: { order:[1,0], scores:['3','4'], answers:['A','B'].map(content =>
      ({content, requestedModel:'test/model',reportedModel:'test/model', receipt:'discard me'})) } };
  const saved = cleanCase(JSON.parse(JSON.stringify({...record,progress})));
  assert.equal(saved.progress.parent.custom, base.custom);
  assert.deepEqual(saved.progress.checkpoint,progress.checkpoint);
  assert.deepEqual(saved.progress.blind.order,[1,0]);
  assert(!JSON.stringify(saved).includes('discard me'));
  assert.throws(() => cleanProgress({...progress, parent:{...base,inputs:['sk-or-v1-0123456789abcdef']}}),/key/);
  assert.throws(() => cleanProgress({...progress,blind:{...progress.blind,order:[1,1]}}));
  const roles = [['prepare', 'test/a'], ['finish', 'test/b']];
  assert.deepEqual(cleanProgress({...progress, checkpoint:{...progress.checkpoint, roles}}).checkpoint.roles, roles,
    'a paused approval remembers the models it was prepared with');
  assert.throws(() => cleanProgress({...progress, checkpoint:{...progress.checkpoint, roles:[['prepare']]}}));
  assert.throws(() => cleanProgress({...progress, checkpoint:{...progress.checkpoint, roles:[['prepare','sk-or-v1-0123456789abcdef']]}}), /key/);
  const request = reviewRequest(saved.fields, saved.progress.answer);
  assert.deepEqual(JSON.parse(request.input),{case:saved.fields,proposedAnswer:base.answer});
  assert(!JSON.stringify(request).includes(base.custom));
});

// Hash only the fixed prompt and original case definitions, before the first successor.
test('prediction upgrades preserve the 13 original benchmarks and separate successor history', () => {
  const hashes = {
    'new-rule-grids':'d4f35903c35b3a8e6704c1f273d3c0853780d63bbe8712d92d5771e2c5781ed0',
    'say-unknown':'6432f97dbcd2b8da5cfdd4ffc03f0a48d5c4e3d8dd4bb0ec5086970cf5fde00c',
    'the-friendly-con':'33c3d6cb76c2dbf05446346c79395d4699a8c71d230f094cf89c01f53aa9fda9',
    'the-long-ledger':'81f33a64c6b120a3560e879e723669333c186a8ef39fa0209242ecfd45310430',
    'unfamiliar-puzzle':'da21a8e240df05c2c9a5f96c72da9bf0e8d43697681fd1670795e1bf4144b23a',
  };
  let count = 0;
  for (const [suffix,hash] of Object.entries(hashes)) {
    const definition = yaml('canary-'+suffix);
    const [original, advanced] = definition.split('    - id: advanced-');
    assert.ok(advanced);
    assert.equal(createHash('sha256').update(original.split('  prompt:')[1]).digest('hex'), hash);
    count += original.match(/^    - id:/gm).length;
    const ids = [original.match(/- id: (.*)/)[1], 'advanced-' + advanced.split('\n')[0]];
    const rows = canaryHistory(ids.map((caseId,i) => ({canary:{caseId},outcome:{runs:[
      {model:'test/model',run:1,verdict:{result:i?'Miss':'Tripped',passed:i?0:3}}]}})));
    assert.deepEqual(rows.map(r=>[r.caseId,r.passed]), [[ids[0],3],[ids[1],0]]);
  }
  assert.equal(count,13);
});
