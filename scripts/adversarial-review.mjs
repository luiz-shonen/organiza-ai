/**
 * Adversarial code review: nobody approves their own work.
 *
 * 1. Three attackers, each with one lens, try to PROVE the PR is wrong (bug, wrong problem,
 *    broken project rule). They answer only claims with file, line and evidence (JSON).
 * 2. A judge checks every claim against the diff: valid, invalid or uncertain, and gives the
 *    valid ones a priority. It cannot add claims of its own.
 * 3. The comment goes back to the author, who decides each valid point: apply, or not and why.
 *    Valid is not the same as useful.
 *
 * Pure functions only (prompts, schemas, merging, rendering): the Gemini and GitHub calls
 * stay in gemini-pr-review.mjs, so this file is tested without the network.
 */

export const ATTACKERS = [
  {
    id: 'A1',
    lens: 'Está quebrado',
    mission: `Prove que o código deste PR tem BUG. Procure: casos de borda (lista vazia, null/undefined,
zero, valores negativos, datas na virada de mês/ano, fuso), estado inconsistente entre signals,
condições de corrida e efeitos que rodam duas vezes, assinaturas sem cancelamento, erros engolidos,
contas e arredondamentos errados, regressões em comportamento que já funcionava.`,
  },
  {
    id: 'A2',
    lens: 'Entendeu errado o problema',
    mission: `Prove que este PR NÃO resolve o que o título e a descrição prometem: o critério de aceite não é
atendido, resolve outro problema, deixa de fora um caso que a descrição cita, ou o teste incluído não
prova o que diz provar (testa a implementação e não o comportamento, ou passaria mesmo com o bug).`,
  },
  {
    id: 'A3',
    lens: 'Quebra as regras do projeto',
    mission: `Prove que este PR VIOLA as regras do projeto (diretrizes abaixo, AGENTS.md, DESIGN.md e
docs/knowledge/), a segurança (dados de outra pessoa acessíveis, validação só no cliente, segredo no
código) ou a acessibilidade (WCAG 2.1 AA, alvos de toque < 48px, ARIA ausente).`,
  },
];

const ATTACK_RULES = `
REGRAS DO ATAQUE:
- Sua única tarefa é encontrar o que está errado. Não elogie, não resuma, não aprove.
- Cada alegação precisa citar o arquivo e a linha do diff e a evidência (o trecho exato ou o
  raciocínio passo a passo que mostra a falha). Sem evidência, não alegue.
- Prefira poucas alegações fortes a muitas fracas. Se não encontrar nada concreto dentro da sua
  lente, devolva a lista vazia: isso também é um resultado útil.
- Fique dentro da sua lente; as outras são cobertas por outros revisores.
- Responda em português (pt-BR).`;

export const SEVERITIES = ['P1', 'P2', 'P3'];

/** What each attacker answers (Gemini responseSchema, OpenAPI subset). */
export const ATTACK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    claims: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          file: { type: 'STRING' },
          line: { type: 'INTEGER' },
          title: { type: 'STRING' },
          claim: { type: 'STRING' },
          evidence: { type: 'STRING' },
          severity: { type: 'STRING', enum: SEVERITIES },
        },
        required: ['file', 'title', 'claim', 'evidence', 'severity'],
      },
    },
  },
  required: ['claims'],
};

export const JUDGE_STATUSES = ['valida', 'invalida', 'incerta'];

/** What the judge answers: one verdict per claim id, plus an optional out-of-scope issue. */
export const JUDGE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    verdicts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          status: { type: 'STRING', enum: JUDGE_STATUSES },
          priority: { type: 'STRING', enum: SEVERITIES },
          reason: { type: 'STRING' },
          suggestion: { type: 'STRING' },
          duplicateOf: { type: 'STRING' },
        },
        required: ['id', 'status', 'priority', 'reason'],
      },
    },
    issue: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        title: { type: 'STRING' },
        body: { type: 'STRING' },
      },
      required: ['title', 'body'],
    },
  },
  required: ['summary', 'verdicts'],
};

/** The shared context every reviewer reads: the PR's goal and its diff. */
export function buildContextPrompt(diff, pr = { title: '', body: '' }) {
  return `
Título do Pull Request: ${pr.title || '(sem título)'}

Descrição do Pull Request (objetivo e critério de aceite):
${pr.body?.trim() || '(sem descrição)'}

Git diff do Pull Request:

\`\`\`diff
${diff}
\`\`\`
`;
}

/** System prompt of one attacker: its lens, the project rules and the attack rules. */
export function buildAttackerPrompt(attacker, projectRules) {
  return `
Você é um revisor ADVERSÁRIO deste Pull Request. Sua lente: "${attacker.lens}".
${attacker.mission}

${projectRules}
${ATTACK_RULES}`;
}

/** System prompt of the judge: check claims against the diff, never add new ones. */
export function buildJudgePrompt(projectRules, taxonomy, issueGuidelines) {
  return `
Você é o JUIZ de um code review adversarial. Três revisores tentaram provar que este Pull Request
está errado. Você recebe o diff, o objetivo do PR e todas as alegações deles.

Para CADA alegação (pelo id):
- "valida": o diff confirma a falha; você consegue apontar onde.
- "invalida": o diff mostra que não acontece, a alegação entendeu errado o código ou contraria as
  regras do projeto; diga por quê em uma frase.
- "incerta": depende de algo fora do diff (outro arquivo, dado de produção); diga o que verificar.
- Se duas alegações apontam o mesmo problema, marque a mais fraca com "duplicateOf" = id da outra.
- Dê a prioridade (P1/P2/P3) pela taxonomia abaixo, não pela que o revisor sugeriu.
- Em "suggestion", a menor correção possível, quando houver.
- NÃO crie alegações novas. Você só julga as que recebeu.

Em "summary", 1 a 3 frases sobre o que o PR faz e o risco que sobrou.
Em "issue", só se uma alegação válida estiver FORA do escopo do PR (senão, null), seguindo:
${issueGuidelines}

${projectRules}

${taxonomy}

Responda em português (pt-BR).`;
}

/**
 * Gives every claim an id ("A1-1", "A2-3"…) and its attacker's lens; attackers that failed
 * are listed so the comment says which lens is missing.
 */
export function collectClaims(results) {
  const claims = [];
  const failed = [];
  results.forEach((result, index) => {
    const attacker = ATTACKERS[index];
    if (result.status !== 'fulfilled' || !Array.isArray(result.value?.claims)) {
      failed.push(attacker.lens);
      return;
    }
    result.value.claims.forEach((claim, i) => {
      claims.push({ ...claim, id: `${attacker.id}-${i + 1}`, lens: attacker.lens });
    });
  });
  return { claims, failed };
}

/** The judge's prompt body: the claims, as JSON, after the shared context. */
export function buildJudgeInput(context, claims) {
  return `${context}
Alegações dos revisores adversários (JSON):

\`\`\`json
${JSON.stringify(claims, null, 2)}
\`\`\`
`;
}

/**
 * Joins each verdict to its claim, drops duplicates and verdicts for ids the judge invented,
 * and sorts by priority. A claim the judge forgot is kept as "incerta", never silently lost.
 */
export function mergeVerdicts(claims, verdicts) {
  const byId = new Map((verdicts ?? []).map((v) => [v.id, v]));
  const rank = (p) => SEVERITIES.indexOf(p);
  return claims
    .map((claim) => {
      const verdict = byId.get(claim.id) ?? {
        id: claim.id,
        status: 'incerta',
        priority: claim.severity,
        reason: 'O juiz não avaliou esta alegação.',
      };
      return { ...claim, ...verdict, id: claim.id };
    })
    .filter((item) => !item.duplicateOf)
    .sort((a, b) => rank(a.priority) - rank(b.priority));
}

/** From this many valid P2 findings on, the PR needs changes even without a P1. */
export const P2_LIMIT = 3;

/**
 * The review's overall verdict, from the judged findings (never from a reviewer's opinion).
 * Pessimistic on purpose: an uncertain P1 is treated as real until someone checks it, and
 * many valid P2 add up to a blocker. Discarded findings (false alarms) never count.
 * Returns 'aprovado', 'sugestoes' or 'mudancas'.
 */
export function decideVerdict(findings) {
  const open = findings.filter((f) => f.status === 'valida' || f.status === 'incerta');
  const validP2 = open.filter((f) => f.status === 'valida' && f.priority === 'P2').length;
  if (open.some((f) => f.priority === 'P1') || validP2 >= P2_LIMIT) return 'mudancas';
  return open.length > 0 ? 'sugestoes' : 'aprovado';
}

const VERDICT_LABELS = {
  aprovado: '🟢 **Aprovado**',
  sugestoes: '🟡 **Aprovado com Sugestões**',
  mudancas: '🔴 **Atenção Requerida (Mudanças Necessárias)**',
};

const PRIORITY_ICONS = { P1: '🔴', P2: '🟡', P3: '🔵' };

function location(item) {
  return item.line ? `\`${item.file}:${item.line}\`` : `\`${item.file}\``;
}

/**
 * The PR comment, written for the author: each valid finding is a point to decide (apply, or
 * not and why); uncertain ones say what to check; discarded ones stay folded, so a reviewer can
 * see what the judge threw away and why.
 */
export function renderReview({ title, marker, summary, findings, failed, issue, issueMarker }) {
  const valid = findings.filter((f) => f.status === 'valida');
  const uncertain = findings.filter((f) => f.status === 'incerta');
  const discarded = findings.filter((f) => f.status === 'invalida');
  const lines = [
    marker,
    `### ${title}`,
    '',
    '#### 🎯 Veredito',
    VERDICT_LABELS[decideVerdict(findings)],
    '',
  ];

  lines.push('#### 🔍 Resumo', summary || '(sem resumo)', '');
  lines.push(
    `> 3 revisores tentaram provar que o PR está errado; um juiz conferiu cada alegação no diff: ` +
      `**${valid.length} válida(s)**, ${uncertain.length} incerta(s), ${discarded.length} descartada(s).`,
  );
  if (failed.length > 0) {
    lines.push(`> ⚠️ Não responderam: ${failed.join(', ')}. Essas lentes ficaram de fora.`);
  }
  lines.push('');

  if (valid.length > 0) {
    lines.push(
      '#### ✍️ Para o autor decidir',
      '_Responda cada item: **aplicar** ou **não aplicar, porque…**. Válido não quer dizer útil._',
      '',
    );
    for (const f of valid) {
      lines.push(
        `- [ ] ${PRIORITY_ICONS[f.priority]} **[${f.priority}] ${f.title}** — ${location(f)} _(${f.lens})_`,
      );
      lines.push(`  - **Problema:** ${f.claim}`);
      lines.push(`  - **Por que procede:** ${f.reason}`);
      if (f.suggestion) lines.push(`  - **Sugestão:** ${f.suggestion}`);
    }
    lines.push('');
  } else {
    lines.push(
      '#### ✅ Nenhuma alegação se sustentou',
      'Os revisores atacaram o PR e o juiz não confirmou nenhuma falha.',
      '',
    );
  }

  if (uncertain.length > 0) {
    lines.push('#### ❓ Verificar antes do merge');
    for (const f of uncertain) {
      lines.push(`- **[${f.priority}] ${f.title}** — ${location(f)}: ${f.reason}`);
    }
    lines.push('');
  }

  if (discarded.length > 0) {
    lines.push(`<details><summary>🗑️ Descartadas pelo juiz (${discarded.length})</summary>`, '');
    for (const f of discarded) {
      lines.push(`- ~~${f.title}~~ — ${location(f)}: ${f.reason}`);
    }
    lines.push('', '</details>', '');
  }

  if (issue?.title && issue?.body) {
    lines.push(issueMarker, `##### ${issue.title}`, '', issue.body, '');
  }

  return lines.join('\n');
}
