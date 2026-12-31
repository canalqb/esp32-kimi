// Motor de grupos WhatsApp: espelhamento de clones, link camuflado com failover por lotacao
// e moderacao progressiva de 3 strikes com remocao automatica.

import { db } from './util.ts';
import {
  cleanGraphVersion,
  createWhatsAppOfficialGroup,
  normalizePhone,
  parseWhatsAppGroupInviteCode,
  sendWhatsAppText,
} from './whatsapp.ts';

function digitsOnly(v: unknown): string {
  return String(v || '').replace(/\D+/g, '');
}

export const DEFAULT_GROUP_RULES =
  'Regras do grupo:\n'
  + '1. Assunto exclusivo: impressoras, procedimentos tecnicos, pecas e solucoes relacionadas.\n'
  + '2. Proibido uso de palavroes, ofensas ou desrespeito.\n'
  + '3. Proibido falar de politica, religiao ou assuntos fora do tema do grupo.\n'
  + '4. O agente IA e o unico administrador do grupo e responde quem chama-lo.\n'
  + '5. Sistema de moderacao: 1o strike (aviso) -> 2o strike (ultimo aviso) -> 3o strike (desligamento e remocao do grupo).';

export const DEFAULT_ALLOWED_TOPIC = 'Impressoras, manutencao, procedimentos tecnicos e solucoes relacionadas';

export function slugifyGroupName(name: string): string {
  const base = String(name || 'grupo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `grupo-${Date.now().toString(36)}`;
}

export function buildCloakedUrls(slug: string): { esp_url: string; cloud_url: string } {
  const clean = encodeURIComponent(String(slug || '').trim());
  const sbBase = String(Deno.env.get('SUPABASE_URL') || 'https://ouwaaeiqemiguqdmwnib.supabase.co').replace(/\/+$/, '');
  return {
    esp_url: `https://esp32.canalqb.com.br/g/${clean}`,
    cloud_url: `${sbBase}/functions/v1/wa-group-redirect?g=${clean}`,
  };
}

export async function generateUniqueGroupSlug(name: string): Promise<string> {
  const base = slugifyGroupName(name);
  const { data } = await db
    .from('whatsapp_groups')
    .select('cloaked_slug')
    .ilike('cloaked_slug', `${base}%`)
    .limit(50);
  const existing = new Set((data || []).map((r: any) => String(r.cloaked_slug || '').toLowerCase()));
  if (!existing.has(base)) return base;
  for (let i = 2; i < 500; i++) {
    const cand = `${base}-${i}`;
    if (!existing.has(cand)) return cand;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function removeWhatsAppGroupParticipant(
  graphVersion: string,
  metaGroupId: string,
  accessToken: string,
  phoneE164: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const gid = String(metaGroupId || '').trim();
  const phone = digitsOnly(phoneE164);
  if (!gid || !accessToken || !phone) {
    return { ok: false, status: 400, error: 'group_id, token ou telefone ausente' };
  }
  const ver = cleanGraphVersion(graphVersion);
  try {
    const res = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(gid)}/participants`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        participants: [{ user: phone }],
      }),
    });
    const raw = await res.text();
    let j: any = null;
    try { j = JSON.parse(raw); } catch (_) {}
    if (!res.ok) {
      return { ok: false, status: res.status, error: String(j?.error?.message || raw.slice(0, 240)) };
    }
    return { ok: true, status: res.status };
  } catch (e) {
    return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function updateWhatsAppGroupMetaSettings(
  graphVersion: string,
  metaGroupId: string,
  accessToken: string,
  opts: { subject?: string; description?: string },
): Promise<{ ok: boolean; error?: string }> {
  const gid = String(metaGroupId || '').trim();
  if (!gid || !accessToken) return { ok: false, error: 'sem meta_group_id' };
  const ver = cleanGraphVersion(graphVersion);
  const payload: Record<string, string> = {};
  if (opts.subject) payload.subject = opts.subject.slice(0, 128);
  if (opts.description !== undefined) payload.description = opts.description.slice(0, 2048);
  if (!Object.keys(payload).length) return { ok: true };
  try {
    const res = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(gid)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, error: txt.slice(0, 220) };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Propaga todas as configuracoes do grupo original (master) para todos os clones espelhados.
 */
export async function mirrorMasterToClones(
  masterId: string,
  metaAuth?: { accessToken: string; graphVersion: string },
): Promise<number> {
  const { data: master } = await db
    .from('whatsapp_groups')
    .select('*')
    .eq('id', masterId)
    .maybeSingle();
  if (!master) return 0;

  const { data: clones } = await db
    .from('whatsapp_groups')
    .select('id, clone_index, meta_group_id')
    .eq('parent_group_id', masterId)
    .order('clone_index', { ascending: true });
  if (!clones || !clones.length) return 0;

  const nowIso = new Date().toISOString();
  for (const cl of clones) {
    const clonedName = `${master.name} #${cl.clone_index}`;
    await db
      .from('whatsapp_groups')
      .update({
        name: clonedName,
        description: master.description,
        icon_url: master.icon_url,
        initial_phone: master.initial_phone,
        join_approval_mode: master.join_approval_mode,
        agent_only_admin: master.agent_only_admin,
        only_admins_send: master.only_admins_send,
        only_admins_edit_info: master.only_admins_edit_info,
        rules_text: master.rules_text,
        allowed_topic: master.allowed_topic,
        block_profanity: master.block_profanity,
        block_politics: master.block_politics,
        block_religion: master.block_religion,
        block_off_topic: master.block_off_topic,
        max_strikes: master.max_strikes,
        max_members: master.max_members,
        updated_at: nowIso,
      })
      .eq('id', cl.id);

    if (cl.meta_group_id && metaAuth?.accessToken) {
      await updateWhatsAppGroupMetaSettings(metaAuth.graphVersion, cl.meta_group_id, metaAuth.accessToken, {
        subject: clonedName,
        description: master.description,
      });
    }
  }
  return clones.length;
}

/**
 * Cria um grupo clone SOMENTE quando o grupo ativo da familia atingir o limite max_members.
 * Espelha 100% das configuracoes do grupo original e readiciona/convida o initial_phone.
 */
export async function ensureCloneIfFull(
  groupOrMasterId: string,
  metaAuth?: { phoneId: string; accessToken: string; graphVersion: string },
): Promise<{ cloned: boolean; activeGroup: any; newClone?: any }> {
  const { data: target } = await db
    .from('whatsapp_groups')
    .select('*')
    .eq('id', groupOrMasterId)
    .maybeSingle();
  if (!target) return { cloned: false, activeGroup: null };

  const masterId = target.parent_group_id || target.id;
  const { data: family } = await db
    .from('whatsapp_groups')
    .select('*')
    .or(`id.eq.${masterId},parent_group_id.eq.${masterId}`)
    .order('clone_index', { ascending: true });
  const list = family || [target];
  const master = list.find((g: any) => !g.parent_group_id) || list[0];

  // Procura primeiro grupo ainda com vaga
  const available = list.find((g: any) => !g.is_full && Number(g.member_count || 0) < Number(g.max_members || 1024));
  if (available) {
    return { cloned: false, activeGroup: available };
  }

  // Todos os grupos existentes atingiram o limite -> clona agora!
  const last = list[list.length - 1];
  const nextIndex = Math.max(2, Number(last?.clone_index || 1) + 1);
  const cloneName = `${master.name} #${nextIndex}`;
  const cloneSlug = await generateUniqueGroupSlug(`${master.cloaked_slug}-${nextIndex}`);

  let metaGroupId = '';
  let inviteUrl = '';
  let inviteCode = '';
  let status = 'local_ready';
  let lastError = '';

  if (metaAuth?.phoneId && metaAuth?.accessToken) {
    const createRes = await createWhatsAppOfficialGroup(
      metaAuth.phoneId,
      metaAuth.accessToken,
      cloneName,
      master.description || '',
      master.join_approval_mode === 'approval_required' ? 'approval_required' : 'auto_approve',
      metaAuth.graphVersion,
    );
    if (createRes.ok) {
      metaGroupId = createRes.groupId || '';
      const parsedInv = parseWhatsAppGroupInviteCode(createRes.inviteLink || '');
      inviteUrl = parsedInv.url || createRes.inviteLink || '';
      inviteCode = parsedInv.code || '';
      status = 'active_meta';
    } else {
      status = /131215|not eligible/i.test(String(createRes.error || '')) ? 'meta_ineligible' : 'local_ready';
      lastError = String(createRes.error || '').slice(0, 350);
    }
  }

  const { data: inserted, error: insErr } = await db
    .from('whatsapp_groups')
    .insert({
      device_id: master.device_id,
      owner_email: master.owner_email,
      parent_group_id: master.id,
      clone_index: nextIndex,
      cloaked_slug: cloneSlug,
      name: cloneName,
      description: master.description,
      icon_url: master.icon_url,
      initial_phone: master.initial_phone,
      meta_group_id: metaGroupId,
      invite_url: inviteUrl,
      invite_code: inviteCode,
      join_approval_mode: master.join_approval_mode,
      agent_only_admin: master.agent_only_admin,
      only_admins_send: master.only_admins_send,
      only_admins_edit_info: master.only_admins_edit_info,
      rules_text: master.rules_text,
      allowed_topic: master.allowed_topic,
      block_profanity: master.block_profanity,
      block_politics: master.block_politics,
      block_religion: master.block_religion,
      block_off_topic: master.block_off_topic,
      max_strikes: master.max_strikes,
      max_members: master.max_members,
      member_count: master.initial_phone ? 2 : 1,
      is_full: false,
      status,
      last_error: lastError,
    })
    .select('*')
    .single();

  if (insErr || !inserted) {
    return { cloned: false, activeGroup: last };
  }

  // Readiciona/convida automaticamente o initial_phone (ex.: 5511946829458) no grupo clone
  if (master.initial_phone) {
    await db.from('whatsapp_group_members').upsert({
      group_id: inserted.id,
      phone_e164: digitsOnly(master.initial_phone),
      display_name: 'Membro Inicial Autorizado',
      role: 'initial_member',
      status: 'invited',
      strikes: 0,
    }, { onConflict: 'group_id,phone_e164' });

    if (metaAuth?.phoneId && metaAuth?.accessToken) {
      const urls = buildCloakedUrls(master.cloaked_slug);
      const msg = [
        `Grupo clonado automaticamente por lotacao!`,
        `Novo grupo espelhado: *${cloneName}*`,
        `Seu numero foi adicionado novamente como membro inicial.`,
        inviteUrl ? `Link direto WhatsApp: ${inviteUrl}` : `Link camuflado principal: ${urls.cloud_url}`,
        `O link camuflado (${urls.esp_url}) ja esta redirecionando novos membros para este grupo.`,
      ].join('\n');
      await sendWhatsAppText(metaAuth.phoneId, metaAuth.accessToken, digitsOnly(master.initial_phone), msg, metaAuth.graphVersion, 'individual').catch(() => {});
    }
  }

  return { cloned: true, activeGroup: inserted, newClone: inserted };
}

function foldPt(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const PROFANITY_RE = /\b(porra|caralho|krl|crlh|puta|putaria|fdp|filho da puta|vai se foder|se fuder|foda-se|fodase|desgraca|arrombado|arrombada|buceta|cuzao|cuzona|viado|bicha|corno|merda|bosta|otario|idiota|imbecil|babaca|vagabundo|vagabunda|pau no cu|tomar no cu|vsf|tnc|pqp)\b/i;

const POLITICS_RE = /\b(lula|bolsonaro|bolsonarista|petista|pt\b|psdb|psol|pl\b|stf|alexandre de moraes|deputado|senador|vereador|prefeito|governador|presidente da republica|eleicao|eleicoes|urna eletronica|esquerda|direita|comunista|fascista|esquerdopata|gado politico|partido politico|camara dos deputados|congresso nacional|impeachment|voto impresso|campanha eleitoral)\b/i;

const RELIGION_RE = /\b(igreja|pastor|padre|evangelico|catolico|espirita|umbanda|candomble|biblia|alcorao|jesus cristo|deus te abencoe|culto religioso|missa|dizimo|pecado|diabo|satanas|oracao|rezar|jejum|profecia|apocalipse|religiao|fe crista|ateu|ateismo|batismo|espiritismo|macumba|terreiro)\b/i;

const OFF_TOPIC_SIGNALS_RE = /\b(flamengo|corinthians|palmeiras|sao paulo fc|vasco|gremio|internacional|futebol|campeonato|libertadores|brasileirao|tigrinho|jogo do bicho|betano|blaze|aposta esportiva|novela|bbb|big brother|fofoca|horoscopo|signo|criptomoeda|bitcoin|renda extra|piramide|compre agora|promocao imperdivel|receita de bolo)\b/i;

const PRINTER_TECH_RE = /\b(impressora|impresora|zebra|xerox|lexmark|epson|hp|brother|ricoh|kyocera|toner|cartucho|ribbon|etiqueta|termica|termico|cabeca de impressao|printhead|rolo|rolete|fusor|cilindro|drum|papel|atolamento|atolando|mancha|falha|erro|codigo|firmware|driver|rede|ip|porta|usb|serial|snmp|chamado|incidente|tecnoset|trservice|techub|procedimento|manutencao|peca|sensor|calibracao|calibrar|reset|zpl|epl|pdf|spooler|fila de impressao|suprimento|limpeza|scanner|copiadora|multifuncional|suporte|tecnico|brsp|unidade)\b/i;

export function evaluateGroupMessageModeration(
  group: {
    block_profanity?: boolean;
    block_politics?: boolean;
    block_religion?: boolean;
    block_off_topic?: boolean;
    allowed_topic?: string;
  },
  messageText: string,
): { violated: boolean; category: string; reason: string } {
  const raw = String(messageText || '').trim();
  if (!raw || raw.length < 3) return { violated: false, category: '', reason: '' };
  const f = foldPt(raw);

  // Saudacoes simples e curtas nunca geram strike
  if (/^(oi|ola|bom dia|boa tarde|boa noite|obrigado|obrigada|valeu|ok|beleza|blz|show|top|sim|nao|certo|entendi|tudo bem|td bem)[!.,?\s]*$/i.test(f)) {
    return { violated: false, category: '', reason: '' };
  }

  if (group.block_profanity !== false && PROFANITY_RE.test(f)) {
    return {
      violated: true,
      category: 'profanity',
      reason: 'uso de palavroes ou linguagem ofensiva',
    };
  }
  if (group.block_politics !== false && POLITICS_RE.test(f)) {
    return {
      violated: true,
      category: 'politics',
      reason: 'assunto de politica (nao permitido neste grupo)',
    };
  }
  if (group.block_religion !== false && RELIGION_RE.test(f)) {
    return {
      violated: true,
      category: 'religion',
      reason: 'assunto de religiao (nao permitido neste grupo)',
    };
  }

  if (group.block_off_topic !== false) {
    // Extrai palavras-chave do tema permitido configurado no grupo
    const topicTokens = foldPt(group.allowed_topic || DEFAULT_ALLOWED_TOPIC)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    const matchesCustomTopic = topicTokens.some((w) => f.includes(w));
    const matchesPrinterTech = PRINTER_TECH_RE.test(f);

    if (!matchesCustomTopic && !matchesPrinterTech) {
      if (OFF_TOPIC_SIGNALS_RE.test(f)) {
        return {
          violated: true,
          category: 'off_topic',
          reason: `assunto fora do tema do grupo (${group.allowed_topic || DEFAULT_ALLOWED_TOPIC})`,
        };
      }
      // Mensagens longas (>= 80 caracteres) sem nenhuma relacao com o tema permitido
      if (f.length >= 80 && !/\b(ajuda|duvida|problema|erro|funciona|configurar|instalar|manual|tutorial|passo a passo)\b/.test(f)) {
        return {
          violated: true,
          category: 'off_topic',
          reason: `conversa extensa fora do foco do grupo (${group.allowed_topic || DEFAULT_ALLOWED_TOPIC})`,
        };
      }
    }
  }

  return { violated: false, category: '', reason: '' };
}

export async function applyGroupModerationStrike(params: {
  group: any;
  phoneE164: string;
  displayName?: string;
  category: string;
  reason: string;
  messageExcerpt: string;
  metaAuth?: { phoneId: string; accessToken: string; graphVersion: string };
}): Promise<{
  strikeNumber: number;
  maxStrikes: number;
  removed: boolean;
  removeError?: string;
  noticeText: string;
}> {
  const { group, category, reason, messageExcerpt, metaAuth } = params;
  const phone = digitsOnly(params.phoneE164);
  const maxStrikes = Math.max(1, Number(group.max_strikes || 3) || 3);
  const who = params.displayName ? `${params.displayName} (${phone})` : phone;

  const { data: ex } = await db
    .from('whatsapp_group_members')
    .select('*')
    .eq('group_id', group.id)
    .eq('phone_e164', phone)
    .maybeSingle();

  const nextStrike = Number(ex?.strikes || 0) + 1;
  const shouldRemove = nextStrike >= maxStrikes;
  const nowIso = new Date().toISOString();

  let removed = false;
  let removeError = '';
  if (shouldRemove && group.meta_group_id && metaAuth?.accessToken) {
    const rm = await removeWhatsAppGroupParticipant(
      metaAuth.graphVersion,
      group.meta_group_id,
      metaAuth.accessToken,
      phone,
    );
    removed = rm.ok;
    if (!rm.ok) removeError = rm.error || `HTTP ${rm.status}`;
  } else if (shouldRemove) {
    removed = true; // marcado como removido localmente se nao houver meta_group_id
  }

  await db.from('whatsapp_group_members').upsert({
    group_id: group.id,
    phone_e164: phone,
    display_name: params.displayName || ex?.display_name || '',
    role: ex?.role || 'member',
    status: shouldRemove ? 'removed' : 'active',
    strikes: nextStrike,
    last_strike_reason: reason,
    last_strike_at: nowIso,
    removed_at: shouldRemove ? nowIso : null,
    updated_at: nowIso,
  }, { onConflict: 'group_id,phone_e164' });

  await db.from('whatsapp_group_moderation_logs').insert({
    group_id: group.id,
    phone_e164: phone,
    strike_number: nextStrike,
    category,
    reason,
    message_excerpt: String(messageExcerpt || '').slice(0, 300),
    action_taken: shouldRemove ? (removeError ? 'remove_failed' : 'removed') : 'strike',
  });

  let noticeText = '';
  if (nextStrike === 1 && !shouldRemove) {
    noticeText = `⚠️ *STRIKE 1/${maxStrikes}* — ${who}\nMotivo: ${reason}.\nPor favor, mantenha as mensagens dentro das regras do grupo (*${group.name}*: ${group.allowed_topic || DEFAULT_ALLOWED_TOPIC}).`;
  } else if (nextStrike === 2 && !shouldRemove) {
    noticeText = `🚨 *STRIKE 2/${maxStrikes} (ÚLTIMO AVISO)* — ${who}\nMotivo: ${reason}.\nNo próximo desrespeito às regras do grupo (*${group.name}*), você será desligado e removido automaticamente.`;
  } else {
    noticeText = `⛔ *STRIKE ${nextStrike}/${maxStrikes} — DESLIGAMENTO DO GRUPO* — ${who}\nVocê foi desligado do grupo *${group.name}* por desrespeito reiterado às regras (${reason}).`;
  }

  return {
    strikeNumber: nextStrike,
    maxStrikes,
    removed: shouldRemove && !removeError,
    removeError: removeError || undefined,
    noticeText,
  };
}
