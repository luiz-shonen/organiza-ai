import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTACKERS,
  ATTACK_SCHEMA,
  JUDGE_SCHEMA,
  buildAttackerPrompt,
  buildJudgeInput,
  buildJudgePrompt,
  collectClaims,
  mergeVerdicts,
  renderReview,
} from './adversarial-review.mjs';
import {
  ISSUE_PROPOSAL_MARKER,
  REVIEW_COMMENT_MARKER,
  jsonGenerationConfig,
  parseIssueProposal,
  runAdversarialReview,
} from './gemini-pr-review.mjs';

const claim = (overrides = {}) => ({
  file: 'src/app/x.ts',
  line: 10,
  title: 'Lista vazia quebra o total',
  claim: 'reduce sem valor inicial lança erro com lista vazia',
  evidence: 'items.reduce((a, b) => a + b)',
  severity: 'P1',
  ...overrides,
});

test('adversarial: three attackers, each told to prove the PR wrong through one lens', () => {
  assert.equal(ATTACKERS.length, 3);
  for (const attacker of ATTACKERS) {
    const prompt = buildAttackerPrompt(attacker, 'REGRAS DO PROJETO');
    assert.ok(prompt.includes(attacker.lens));
    assert.ok(prompt.includes('Prove que'));
    assert.ok(prompt.includes('REGRAS DO PROJETO'));
    assert.ok(prompt.includes('Sem evidência, não alegue'));
  }
});

test('adversarial: the judge checks claims and may not add its own', () => {
  const prompt = buildJudgePrompt('REGRAS', 'TAXONOMIA', 'ISSUE');
  assert.ok(prompt.includes('NÃO crie alegações novas'));
  for (const status of ['"valida"', '"invalida"', '"incerta"']) assert.ok(prompt.includes(status));
  assert.ok(prompt.includes('TAXONOMIA'));
  const input = buildJudgeInput('CONTEXTO', [{ id: 'A1-1', ...claim() }]);
  assert.ok(input.startsWith('CONTEXTO'));
  assert.ok(input.includes('"id": "A1-1"'));
});

test('adversarial: answers are JSON bound to a schema', () => {
  const config = jsonGenerationConfig(ATTACK_SCHEMA);
  assert.equal(config.responseMimeType, 'application/json');
  assert.equal(config.responseSchema, ATTACK_SCHEMA);
  assert.deepEqual(config.thinkingConfig, { thinkingLevel: 'high' });
  assert.deepEqual(JUDGE_SCHEMA.required, ['summary', 'verdicts']);
});

test('adversarial: claims get ids per attacker and failed attackers are named', () => {
  const { claims, failed } = collectClaims([
    { status: 'fulfilled', value: { claims: [claim(), claim({ title: 'outra' })] } },
    { status: 'rejected', reason: new Error('429') },
    { status: 'fulfilled', value: { claims: [] } },
  ]);
  assert.deepEqual(
    claims.map((c) => c.id),
    ['A1-1', 'A1-2'],
  );
  assert.equal(claims[0].lens, ATTACKERS[0].lens);
  assert.deepEqual(failed, [ATTACKERS[1].lens]);
});

test('adversarial: verdicts join their claims, duplicates go, forgotten claims stay uncertain', () => {
  const claims = [
    { ...claim({ severity: 'P3' }), id: 'A1-1' },
    { ...claim(), id: 'A2-1' },
    { ...claim(), id: 'A3-1' },
  ];
  const merged = mergeVerdicts(claims, [
    { id: 'A1-1', status: 'valida', priority: 'P1', reason: 'confirmado na linha 10' },
    { id: 'A2-1', status: 'valida', priority: 'P1', reason: 'igual', duplicateOf: 'A1-1' },
    { id: 'X-9', status: 'valida', priority: 'P1', reason: 'inventada pelo juiz' },
  ]);
  assert.deepEqual(
    merged.map((f) => [f.id, f.status, f.priority]),
    [
      ['A1-1', 'valida', 'P1'],
      ['A3-1', 'incerta', 'P1'],
    ],
  );
});

test('adversarial: the comment asks the author to decide valid points and folds the discarded', () => {
  const md = renderReview({
    title: 'Review',
    marker: REVIEW_COMMENT_MARKER,
    summary: 'Resumo.',
    findings: [
      {
        ...claim(),
        id: 'A1-1',
        lens: 'Está quebrado',
        status: 'valida',
        priority: 'P1',
        reason: 'r',
        suggestion: 'usar reduce(…, 0)',
      },
      {
        ...claim({ title: 'Falso' }),
        id: 'A3-1',
        lens: 'Regras',
        status: 'invalida',
        priority: 'P3',
        reason: 'o token existe',
      },
    ],
    failed: ['Entendeu errado o problema'],
    issue: { title: 'feat(x): algo', body: '- **Problema**: y' },
    issueMarker: ISSUE_PROPOSAL_MARKER,
  });
  assert.ok(md.startsWith(REVIEW_COMMENT_MARKER));
  assert.ok(md.includes('Para o autor decidir'));
  assert.ok(md.includes('- [ ] 🔴 **[P1] Lista vazia quebra o total** — `src/app/x.ts:10`'));
  assert.ok(md.includes('usar reduce(…, 0)'));
  assert.ok(md.includes('<details><summary>🗑️ Descartadas pelo juiz (1)</summary>'));
  assert.ok(md.includes('Não responderam: Entendeu errado o problema'));
  assert.equal(parseIssueProposal(md)?.title, 'feat(x): algo');
});

test('adversarial: one attacker answering is enough; the judge sees only its claims', async () => {
  const calls = [];
  const md = await runAdversarialReview(
    '+ diff',
    { title: 't', body: 'b' },
    async (system, user, schema) => {
      calls.push(schema);
      if (schema === JUDGE_SCHEMA) {
        assert.ok(user.includes('"id": "A2-1"'));
        return {
          summary: 'ok',
          verdicts: [{ id: 'A2-1', status: 'valida', priority: 'P2', reason: 'r' }],
        };
      }
      if (system.includes(ATTACKERS[1].lens)) return { claims: [claim({ severity: 'P2' })] };
      throw new Error('429');
    },
  );
  assert.equal(calls.filter((s) => s === ATTACK_SCHEMA).length, 3);
  assert.equal(calls.filter((s) => s === JUDGE_SCHEMA).length, 1);
  assert.ok(md.includes('**[P2] Lista vazia quebra o total**'));
  assert.ok(md.includes('Não responderam'));
});

test('adversarial: no claims means no judge call; no attacker at all fails the review', async () => {
  let judged = false;
  const clean = await runAdversarialReview('+ diff', undefined, async (_s, _u, schema) => {
    if (schema === JUDGE_SCHEMA) judged = true;
    return { claims: [] };
  });
  assert.equal(judged, false);
  assert.ok(clean.includes('Nenhuma alegação se sustentou'));

  await assert.rejects(
    runAdversarialReview('+ diff', undefined, async () => {
      throw new Error('503');
    }),
    /Nenhum revisor adversário respondeu/,
  );
});

test('adversarial: the verdict is pessimistic and ignores false alarms', async () => {
  const { decideVerdict, P2_LIMIT } = await import('./adversarial-review.mjs');
  const f = (status, priority) => ({ status, priority });
  assert.equal(decideVerdict([]), 'aprovado');
  assert.equal(decideVerdict([f('invalida', 'P1')]), 'aprovado');
  assert.equal(decideVerdict([f('valida', 'P3')]), 'sugestoes');
  assert.equal(decideVerdict([f('incerta', 'P2')]), 'sugestoes');
  assert.equal(decideVerdict([f('incerta', 'P1')]), 'mudancas');
  assert.equal(decideVerdict([f('valida', 'P1')]), 'mudancas');
  const p2 = Array.from({ length: P2_LIMIT }, () => f('valida', 'P2'));
  assert.equal(decideVerdict(p2.slice(1)), 'sugestoes');
  assert.equal(decideVerdict(p2), 'mudancas');
});
