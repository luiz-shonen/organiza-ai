#!/usr/bin/env node

/**
 * Organiza AI — Gemini PR Code Reviewer
 *
 * Automates pull request code reviews using Google Gemini, adversarially: three attackers try
 * to prove the PR wrong, a judge keeps only the claims the diff confirms, and the comment asks
 * the author to decide each one (see scripts/adversarial-review.mjs).
 * Evaluates compliance with AGENTS.md, DESIGN.md and docs/knowledge/.
 *
 * Rules:
 * - Automatic review runs only once per PR (on initial creation or first run).
 * - Subsequent updates require explicit '/review' in PR comments.
 * - Notice about '/review' is posted at most once to prevent comment spam.
 * - Categorizes findings with industry standard priority: P1, P2, P3.
 * - Turns out-of-scope improvements into short, test-first GitHub issue drafts.
 */

import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ATTACKERS,
  ATTACK_SCHEMA,
  JUDGE_SCHEMA,
  buildAttackerPrompt,
  buildContextPrompt,
  buildJudgeInput,
  buildJudgePrompt,
  collectClaims,
  mergeVerdicts,
  renderReview,
} from './adversarial-review.mjs';

// ==========================================
// CONSTANTS & CONFIGURATION
// ==========================================

export const REVIEW_COMMENT_MARKER = '<!-- organiza-ai-gemini-review -->';
export const NOTICE_COMMENT_MARKER = '<!-- organiza-ai-gemini-review-notice -->';

export const DEFAULT_REPOSITORY = 'luiz-shonen/organiza-ai';
export const DEFAULT_BASE_SHA = 'origin/main';
export const DEFAULT_HEAD_SHA = 'HEAD';

export const MAX_DIFF_CHAR_LIMIT = 250_000;

export const DIFF_EXCLUDES = [
  ':!package-lock.json',
  ':!*.png',
  ':!*.jpg',
  ':!*.jpeg',
  ':!*.svg',
  ':!*.webp',
  ':!*.ico',
  ':!e2e/screenshots',
];

// Gemini 4 first: Hydrogen (fast, made for coding) and Argon (efficient reasoning). Then the
// stable 3.x Flash models, and the -latest aliases, which keep reviews running if a model is
// retired before this list is updated. Pro and Flash-Lite have their own capacity, so they
// still answer when Flash is overloaded (503 "high demand"). GEMINI_MODEL goes first.
export const FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-flash-latest',
  'gemini-pro-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
];

// Gemini answers 429/5xx when it is overloaded. Every model is tried once per round; the
// overloaded ones get another round after these waits, so the wait is spent while the
// other models have a go instead of on one busy model.
export const RETRYABLE_STATUSES = [429, 500, 503];
export const ROUND_DELAYS_MS = [30_000, 60_000];
// A full review takes up to ~3 min; past 4 min the request is hung (seen during a 503
// outage, when one call sat 5 min until the job was cancelled). A hung model, or one that
// answers 4xx (unknown alias, bad request), is dropped from the next rounds.
export const REQUEST_TIMEOUT_MS = 240_000;

// Gemini 3+ reason best with the default sampling, so only the thinking level is set.
export const GENERATION_CONFIG = {
  thinkingConfig: { thinkingLevel: 'high' },
};

/** Same sampling, plus a JSON answer that must follow `schema`. */
export function jsonGenerationConfig(schema) {
  return { ...GENERATION_CONFIG, responseMimeType: 'application/json', responseSchema: schema };
}

export const NOTICE_COMMENT_BODY = `${NOTICE_COMMENT_MARKER}
> ℹ️ **Este PR já possui uma revisão inicial do Gemini.**
> Para reavaliar novos commits ou alterações, envie \`/review\` nos comentários do PR.`;

export const ARCHITECTURAL_GUIDELINES = `
DIRETRIZES TÉCNICAS E ARQUITETURAIS MANDATÓRIAS (AGENTS.md & DESIGN.md):
1. Standalone Components Only — NgModules são terminantemente proibidos (AD-001).
2. OnPush Change Detection — Obrigatório em 100% dos componentes, sem exceção (AD-002).
3. Modern Control Flow — Usar exclusivamente @if, @for, @switch. Proibido *ngIf e *ngFor.
4. Angular Signals — Estado local com signal(), computed(), effect(), input(), output(), model(). RxJS apenas onde estritamente necessário (ex: Firestore streams convertidas com toSignal).
5. Design System Fechado — Features consomem exclusivamente componentes Org* de @shared/ui. Zero imports de @angular/material, tags <mat-*> ou seletores .mat-* fora de shared/ui e do app shell (docs/knowledge/decisions/design-system.md).
6. SCSS + BEM + Design Tokens — Proibido Tailwind, !important, cores hex, --mdc-*, seletores .dark e valores literais de font-size/font-weight/line-height/letter-spacing/transition, box-shadow e border-radius (usar sempre var(--org-*)) (docs/knowledge/decisions/styling-rules.md).
7. Acessibilidade (WCAG 2.1 AA) — HTML semântico, atributos ARIA, alvos de toque primários >= 48px.
8. TypeScript Estrito — Proibido uso de "any". Tipos e interfaces explícitos.
9. Smart/Dumb Pattern — *.container.ts para estado e Firebase; *.component.ts para apresentação pura (inputs/outputs, zero business logic).
`;

export const DOMAIN_RULES = `
DOMÍNIO E REGRAS DE NEGÓCIO (docs/knowledge/):
- Verified RSVP: Presença exige identidade Google ou usuário autenticado; zero convidados anônimos no Firestore.
- Personal Family Roster: Convidados primários gerenciam membros da família com vínculo e cancelamento em cascata.
- Smart Rachadinha: Rateio transparente de custos por convidado com cópia de chave Pix em 1 clique.
- Co-Hosting & RBAC: Proprietário do evento vs colaboradores (gerenciamento compartilhado).
- Celebração & Atmosfera: Cores vibrantes (#ff4d94, #ff8c42, #ffc837), confetes e temas sazonais automáticos por categoria de evento.
`;

export const TAXONOMY_GUIDELINES = `
TAXONOMIA DE PRIORIDADES DA INDÚSTRIA PARA ACHADOS (P1 / P2 / P3):
Classifique todos os apontamentos ou débitos encontrados rigorosamente de acordo com os níveis:
- 🔴 **P1 (Crítico / Bloqueante)**: Violações diretas de regras arquiteturais inegociáveis de AGENTS.md (falta de OnPush, uso de "any", tags brutas de Angular Material em features, bypass de segurança/auth, quebra de contratos de UI, regressão funcional). O PR NÃO deve ser mergeado sem corrigir estes itens.
- 🟡 **P2 (Importante / Débito Técnico)**: Violações de acessibilidade (WCAG 2.1 AA, touch targets < 48px, ARIA incompleto), desvios de convenção BEM, uso imperfeito de Signals, otimização de performance, cobertura de testes ausente em fluxo crítico.
- 🔵 **P3 (Sugestão / Menor / Nitpick)**: Melhorias cosméticas, legibilidade de código, nomenclatura de variáveis, sugestão de refatoração pontual ou documentação.
`;

export const ISSUE_PROPOSAL_MARKER = '#### 🚀 Proposta para Nova Issue';

/**
 * Each review is a comment of its own (the history of every `/review` stays on the PR): its
 * first line, under the marker, says which commit it read.
 */
export function withReviewedCommit(markdown, sha) {
  const short = /^[0-9a-f]{7,40}$/i.test(sha ?? '') ? sha.slice(0, 7) : '';
  if (!short) return markdown;
  const line = `_Revisão do commit \`${short}\`_`;
  return markdown.includes(REVIEW_COMMENT_MARKER)
    ? markdown.replace(REVIEW_COMMENT_MARKER, `${REVIEW_COMMENT_MARKER}\n${line}\n`)
    : `${REVIEW_COMMENT_MARKER}\n${line}\n\n${markdown}`;
}

// Mirrors docs/knowledge/decisions/workflow.md: a goal, an observable acceptance
// check and the test that proves it, then implementation.
export const OUT_OF_SCOPE_ISSUE_GUIDELINES = `
PROPOSTAS FORA DO ESCOPO (NOVA ISSUE):
Se você identificar um problema ou melhoria válida que esteja FORA do escopo deste PR, NÃO bloqueie o PR.
Em vez disso, adicione a seção exata:
${ISSUE_PROPOSAL_MARKER}

Mantenha a proposta curta e verificável:
##### [Título no formato Conventional Commits, ex: feat(dashboard): ordenar convidados por presença]

- **Arquivos de referência**: [1 a 3 caminhos do PR onde a oportunidade apareceu]
- **Problema**: [1 a 3 frases: o que acontece hoje e por que importa]
- **Objetivo**: [o resultado esperado, em uma frase]
- **Critério de aceite**: [1 a 3 itens observáveis, que um teste ou o usuário consiga verificar]
- **Teste que prova**: [qual teste criar ou ajustar (unitário com Vitest, regras do Firestore ou E2E com Playwright) e o que ele afirma]
- **Fora do escopo**: [opcional: o que não fazer nesta issue]
- **Conhecimento relacionado**: [opcional: arquivos de docs/knowledge/ que se aplicam]

- **Prompt para o agente**:
\`\`\`text
Implemente: [Título].
Contexto: [o problema em 1 a 2 frases, citando os arquivos de referência].
Critério de aceite:
- [Critério 1]
- [Critério 2]
Comece pelo teste que prova o critério, depois implemente. Siga AGENTS.md e docs/knowledge/
e rode npm run quality e npm run build antes de terminar.
\`\`\`

Se não houver proposta fora do escopo com real relevância, omita completamente a seção "${ISSUE_PROPOSAL_MARKER}".
`;

// ==========================================
// ENVIRONMENT & GIT HELPERS
// ==========================================

function loadLocalEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = resolve(process.cwd(), file);
    if (existsSync(fullPath)) {
      const content = readFileSync(fullPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const [key, ...rest] = trimmed.split('=');
        const val = rest
          .join('=')
          .trim()
          .replace(/^['"]|['"]$/g, '');
        if (key && val && !process.env[key.trim()]) {
          process.env[key.trim()] = val;
        }
      }
    }
  }
}

loadLocalEnv();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY;
const PR_NUMBER = process.env.PR_NUMBER;
const BASE_SHA = process.env.BASE_SHA || DEFAULT_BASE_SHA;
const HEAD_SHA = process.env.HEAD_SHA || DEFAULT_HEAD_SHA;
const IS_ON_DEMAND = process.env.IS_ON_DEMAND === 'true';
const isDryRun = process.argv.includes('--dry-run') || !PR_NUMBER;

const CANDIDATE_MODELS = [process.env.GEMINI_MODEL, ...FALLBACK_MODELS].filter(Boolean);

function runGit(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }).trim();
  } catch (err) {
    console.error(`Erro ao executar "${cmd}":`, err.message);
    return '';
  }
}

function getPRMetadata() {
  let prTitle = process.env.PR_TITLE || '';
  let prBody = process.env.PR_BODY || '';

  if (process.env.GITHUB_EVENT_PATH && existsSync(process.env.GITHUB_EVENT_PATH)) {
    try {
      const eventData = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
      prTitle = eventData.pull_request?.title || eventData.issue?.title || prTitle;
      prBody = eventData.pull_request?.body || eventData.issue?.body || prBody;
    } catch {
      // Ignore JSON parse errors in event payload
    }
  }

  return { prTitle, prBody };
}

function getGitDiff() {
  console.log(`🔍 Obtendo diff entre ${BASE_SHA} e ${HEAD_SHA}...`);
  const excludeArgs = DIFF_EXCLUDES.map((pattern) => `'${pattern}'`).join(' ');

  let diff = runGit(`git diff ${BASE_SHA}...${HEAD_SHA} -- . ${excludeArgs}`);
  if (!diff || diff.trim().length === 0) {
    diff = runGit(`git diff ${BASE_SHA}..${HEAD_SHA} -- . ${excludeArgs}`);
  }

  if (!diff || diff.trim().length === 0) {
    return null;
  }

  if (diff.length > MAX_DIFF_CHAR_LIMIT) {
    console.warn(
      `⚠️ Diff muito extenso. Truncando para os primeiros ${MAX_DIFF_CHAR_LIMIT} caracteres.`,
    );
    diff = `${diff.slice(0, MAX_DIFF_CHAR_LIMIT)}\n\n... [diff truncado por tamanho] ...`;
  }

  return diff;
}

// ==========================================
// PROMPT BUILDERS
// ==========================================

/** The project's rules every reviewer and the judge read. */
export const PROJECT_RULES = `${ARCHITECTURAL_GUIDELINES}
${DOMAIN_RULES}`;

export const REVIEW_TITLE = '🤖 Organiza AI — Code Review adversarial (Gemini)';

/** The shared context (goal + diff); kept under this name for the local dry run. */
export function buildUserPrompt(diff, pr = { title: '', body: '' }) {
  return buildContextPrompt(diff, pr);
}

/**
 * Runs the three attackers in parallel and the judge on whatever came back. One attacker is
 * enough to go on; with none, the review fails (and the job shows red).
 * `ask(systemPrompt, userPrompt, schema)` resolves to the parsed JSON answer.
 */
export async function runAdversarialReview(diff, pr, ask) {
  const context = buildContextPrompt(diff, pr);
  const results = await Promise.allSettled(
    ATTACKERS.map((attacker) =>
      ask(buildAttackerPrompt(attacker, PROJECT_RULES), context, ATTACK_SCHEMA),
    ),
  );
  const { claims, failed } = collectClaims(results);
  if (failed.length === ATTACKERS.length) {
    const reasons = results.map((r) => r.reason?.message).filter(Boolean);
    throw new Error(`Nenhum revisor adversário respondeu: ${reasons.join(' | ')}`);
  }

  let judged = { summary: '', verdicts: [], issue: null };
  if (claims.length > 0) {
    judged = await ask(
      buildJudgePrompt(PROJECT_RULES, TAXONOMY_GUIDELINES, OUT_OF_SCOPE_ISSUE_GUIDELINES),
      buildJudgeInput(context, claims),
      JUDGE_SCHEMA,
    );
  }

  return renderReview({
    title: REVIEW_TITLE,
    marker: REVIEW_COMMENT_MARKER,
    summary:
      judged.summary ||
      'Os revisores adversários não encontraram nenhuma falha com evidência no diff.',
    findings: mergeVerdicts(claims, judged.verdicts),
    failed,
    issue: judged.issue,
    issueMarker: ISSUE_PROPOSAL_MARKER,
  });
}

// ==========================================
// GEMINI API CALLER
// ==========================================

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tries each model in turn, in rounds: the models that failed with a retryable error are
 * tried again after the round's wait. `request(model)` resolves to { review } or
 * { error, retryable }. Throws the last error when every round fails.
 */
export async function callGemini(models, request, { delays = ROUND_DELAYS_MS, wait = sleep } = {}) {
  let lastError = null;
  let pending = [...new Set(models)];

  for (let round = 0; round <= delays.length && pending.length; round++) {
    if (round > 0) {
      const delay = delays[round - 1];
      console.log(`⏳ Aguardando ${delay / 1000}s para tentar de novo: ${pending.join(', ')}...`);
      await wait(delay);
    }
    const retry = [];
    for (const model of pending) {
      const result = await request(model);
      if (result.review) return result.review;
      lastError = result.error;
      if (result.retryable) retry.push(model);
    }
    pending = retry;
  }

  throw lastError || new Error('Nenhum modelo Gemini respondeu.');
}

/** One generateContent call; a failure says whether trying the same model again may help. */
async function requestGemini(model, systemInstruction, userPrompt, schema) {
  try {
    console.log(`🤖 Tentando modelo ${model}...`);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: jsonGenerationConfig(schema),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.warn(
        `⚠️ Modelo ${model} falhou com status ${response.status}: ${errorText.slice(0, 100)}`,
      );
      return {
        error: new Error(`Status ${response.status}: ${errorText}`),
        retryable: RETRYABLE_STATUSES.includes(response.status),
      };
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return { error: new Error(`Modelo ${model} não retornou texto.`), retryable: false };
    }
    try {
      const parsed = JSON.parse(text);
      console.log(`✨ Resposta recebida do modelo ${model}.`);
      return { review: parsed };
    } catch {
      // A broken JSON is the model's fault, not the request's: the next model may do better.
      return { error: new Error(`Modelo ${model} devolveu JSON inválido.`), retryable: false };
    }
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      const seconds = REQUEST_TIMEOUT_MS / 1000;
      console.warn(`⚠️ ${model} não respondeu em ${seconds}s; tentando o próximo modelo.`);
      return { error: new Error(`Timeout de ${seconds}s em ${model}`), retryable: false };
    }
    console.warn(`⚠️ Erro de conexão com ${model}:`, err.message);
    return { error: err, retryable: true };
  }
}

// ==========================================
// GITHUB PR API CLIENT
// ==========================================

async function fetchPRComments(headers, repo, prNumber) {
  const url = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=100`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Falha ao buscar comentários do PR: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function createPRComment(headers, repo, prNumber, body) {
  const url = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    throw new Error(`Falha ao criar comentário: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function deletePRComment(headers, repo, commentId) {
  const url = `https://api.github.com/repos/${repo}/issues/comments/${commentId}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok && res.status !== 404) {
    console.warn(`⚠️ Não foi possível remover comentário ${commentId}: ${res.status}`);
  }
}

// ==========================================
// OUT-OF-SCOPE ISSUE BUILDER
// ==========================================

export function parseIssueProposal(reviewMarkdown) {
  if (!reviewMarkdown || typeof reviewMarkdown !== 'string') return null;

  const markerIdx = reviewMarkdown.indexOf(ISSUE_PROPOSAL_MARKER);
  if (markerIdx === -1) return null;

  const sectionContent = reviewMarkdown.slice(markerIdx + ISSUE_PROPOSAL_MARKER.length).trim();
  if (!sectionContent) return null;

  // Title can be in `##### <title>` or `**Título Sugerido**: <title>` or `**Título**: <title>`
  const titleMatch =
    sectionContent.match(/^#####\s+(.+)$/m) ||
    sectionContent.match(/\*\*Título(?:\s+Sugerido)?\*\*:\s*(.+)$/m);

  const rawTitle = titleMatch
    ? titleMatch[1].trim()
    : 'Melhoria fora do escopo identificada no review';
  const title = rawTitle.replace(/^[`'"]|[`'"]$/g, '').trim();

  return {
    title,
    body: sectionContent,
  };
}

export async function createGitHubIssue(headers, repo, proposal, prNumber) {
  try {
    // Check for existing open or closed issues with the exact title to prevent duplicates
    const listUrl = `https://api.github.com/repos/${repo}/issues?state=all&per_page=100`;
    const listRes = await fetch(listUrl, { headers });
    if (listRes.ok) {
      const existingIssues = await listRes.json();
      const existing = existingIssues.find(
        (issue) =>
          !issue.pull_request &&
          issue.title.trim().toLowerCase() === proposal.title.trim().toLowerCase(),
      );
      if (existing) {
        console.log(
          `ℹ️ Issue já existente para esta proposta (#${existing.number}): ${existing.html_url}`,
        );
        return { number: existing.number, url: existing.html_url, created: false };
      }
    }

    // Create the new issue
    const createUrl = `https://api.github.com/repos/${repo}/issues`;
    const bodyWithFooter = `${proposal.body}\n\n---\n*Criada automaticamente a partir da revisão do PR #${prNumber}*`;
    const createRes = await fetch(createUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: proposal.title,
        body: bodyWithFooter,
        labels: ['enhancement'],
      }),
    });

    if (!createRes.ok) {
      const errorText = await createRes.text();
      console.warn(`⚠️ Não foi possível criar issue no GitHub (${createRes.status}):`, errorText);
      return null;
    }

    const created = await createRes.json();
    console.log(`🚀 Issue criada com sucesso no GitHub (#${created.number}): ${created.html_url}`);
    return { number: created.number, url: created.html_url, created: true };
  } catch (err) {
    console.warn('⚠️ Erro ao criar issue no GitHub:', err.message);
    return null;
  }
}

// ==========================================
// MAIN ENTRYPOINT
// ==========================================

async function main() {
  try {
    if (!GEMINI_API_KEY) {
      console.error('❌ Erro: GEMINI_API_KEY não foi configurada.');
      process.exit(1);
    }

    const { prTitle, prBody } = getPRMetadata();
    const diff = getGitDiff();

    if (!diff) {
      console.log('ℹ️ Nenhuma alteração de código encontrada no diff.');
      process.exit(0);
    }

    const headers = {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'organiza-ai-gemini-reviewer',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    let existingReviewComment = null;
    let existingNoticeComment = null;

    if (!isDryRun && PR_NUMBER && GITHUB_TOKEN) {
      try {
        const comments = await fetchPRComments(headers, GITHUB_REPOSITORY, PR_NUMBER);
        existingReviewComment = comments.find((c) => c.body?.includes(REVIEW_COMMENT_MARKER));
        existingNoticeComment = comments.find((c) => c.body?.includes(NOTICE_COMMENT_MARKER));
      } catch (err) {
        console.warn('⚠️ Não foi possível verificar comentários existentes no PR:', err.message);
      }

      // Review Cadence Logic
      if (!IS_ON_DEMAND) {
        if (existingReviewComment) {
          if (existingNoticeComment) {
            console.log(
              `ℹ️ O PR #${PR_NUMBER} já possui revisão inicial e o aviso já foi postado. Aguardando comando /review.`,
            );
            process.exit(0);
          } else {
            console.log(
              `ℹ️ O PR #${PR_NUMBER} já possui revisão inicial. Postando aviso para uso do /review.`,
            );
            await createPRComment(headers, GITHUB_REPOSITORY, PR_NUMBER, NOTICE_COMMENT_BODY);
            console.log('✅ Aviso publicado no PR com sucesso.');
            process.exit(0);
          }
        }
      } else {
        // On-demand review: remove existing notice comment if present to keep conversation clean
        if (existingNoticeComment) {
          console.log(
            `🧹 Removendo aviso de /review anterior (ID: ${existingNoticeComment.id})...`,
          );
          await deletePRComment(headers, GITHUB_REPOSITORY, existingNoticeComment.id);
        }
      }
    }

    // Three attackers, one judge (scripts/adversarial-review.mjs).
    let reviewMarkdown = await runAdversarialReview(
      diff,
      { title: prTitle, body: prBody },
      (systemPrompt, userPrompt, schema) =>
        callGemini(CANDIDATE_MODELS, (model) =>
          requestGemini(model, systemPrompt, userPrompt, schema),
        ),
    );

    // Open the out-of-scope issue proposed by Gemini, if any
    const issueProposal = parseIssueProposal(reviewMarkdown);
    if (issueProposal) {
      if (isDryRun) {
        console.log(`\n💡 [Dry-run] Proposta de Issue detectada: "${issueProposal.title}"`);
      } else if (PR_NUMBER && GITHUB_TOKEN) {
        console.log(
          `💡 Proposta de Issue detectada: "${issueProposal.title}". Verificando / criando no GitHub...`,
        );
        const issueResult = await createGitHubIssue(
          headers,
          GITHUB_REPOSITORY,
          issueProposal,
          PR_NUMBER,
        );
        if (issueResult) {
          const statusText = issueResult.created
            ? 'Issue criada automaticamente no GitHub'
            : 'Issue vinculada no GitHub';
          const issueRefBadge = `\n\n> 📌 **${statusText}**: [#${issueResult.number} — ${issueProposal.title}](${issueResult.url})\n`;
          reviewMarkdown = reviewMarkdown.replace(
            ISSUE_PROPOSAL_MARKER,
            `${ISSUE_PROPOSAL_MARKER}${issueRefBadge}`,
          );
        }
      }
    }

    const reviewFooter = `\n\n---\n💡 *Dica: Esta revisão automática ocorre na criação do PR. Para reavaliar novos commits, comente \`/review\` no PR.*`;
    if (!reviewMarkdown.includes('💡 *Dica: Esta revisão automática ocorre')) {
      reviewMarkdown += reviewFooter;
    }

    // Output or publish to GitHub
    if (isDryRun) {
      console.log('\n--- REVIEW GERADO PELO GEMINI (MODO LOCAL / DRY-RUN) ---\n');
      console.log(reviewMarkdown);
      console.log('\n--------------------------------------------------------\n');
      return;
    }

    // A new comment every time, never an edit of the last one: each `/review` shows up in the
    // PR's conversation, and the earlier ones stay to compare.
    console.log(`➕ Publicando novo comentário de review no PR #${PR_NUMBER}...`);
    await createPRComment(
      headers,
      GITHUB_REPOSITORY,
      PR_NUMBER,
      withReviewedCommit(reviewMarkdown, HEAD_SHA),
    );
    console.log('✅ Review do Gemini publicado com sucesso no PR!');
  } catch (err) {
    console.error('❌ Falha na execução do Gemini PR Review:');
    console.error(err);
    // The job fails so a review that never ran shows red on the PR, not green.
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
