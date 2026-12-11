import { useState, useEffect, useCallback } from "react";

// ── TOKENS ──────────────────────────────────────────────────
const T = {
  bg: "#F0F1F6", card: "#FFFFFF", brand: "#E63946", green: "#147832",
  yellow: "#FFCC00", navy: "#1D3557", text: "#1D1D1F", sub: "#6B6B72",
  border: "#E5E5EA", inputBg: "#F8F8FA",
};

// ── SUPABASE ─────────────────────────────────────────────────
const SB_URL = "https://syakniwyvcfdqsrwsalk.supabase.co";
const APP_URL = "https://multeam.ch"; // endereço público da app (convites e partilhas)
const SB_KEY = "sb_publishable_MRMHqVQ-key1c5kf7UOLUA_rwyu85BI";
const VAPID_PUBLIC = "BG6saRvz-Eh318LO9cY2w5zSN7sAdDYekBYxqPdrrQ671pN_vUzBsV9iRFVOnO37rQ81o-cYoOuTCwmo--CQnEk";

// ── Diagnóstico de notificações push (só no cliente) ──
// Motivo da falha ao ativar as notificações neste dispositivo -> texto em português para Geral.
const PUSH_FAIL_KEY = "multeam_push_send_fail";
const isIOSDevice = () => { try { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); } catch(e) { return false; } };
const isStandaloneApp = () => { try { return window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches; } catch(e) { return false; } };
const pushIssueText = issue => {
  if (!issue) return "";
  const d = issue.detail ? ` (${issue.detail})` : "";
  switch (issue.code) {
    case "ios-instalar": return "No iPhone/iPad as notificações só funcionam com a app instalada: no Safari toca em Partilhar, escolhe «Adicionar ao ecrã principal» e abre a app a partir do ícone.";
    case "sem-suporte": return "Este browser não suporta notificações push.";
    case "bloqueado": return "As notificações estão bloqueadas neste dispositivo. Ativa-as nas definições do browser ou do telemóvel e toca em Tentar novamente.";
    case "sw": return "O serviço da app ainda não está pronto. Recarrega a app e tenta outra vez.";
    case "subscrever": return `Não foi possível ativar as notificações neste dispositivo${d}.`;
    case "gravar": return `Não foi possível guardar a subscrição das notificações${d}.`;
    default: return "Não foi possível ativar as notificações.";
  }
};
// contador local (só deste dispositivo) de envios de push que falharam
const readPushFails = () => { try { const o = JSON.parse(window.localStorage.getItem(PUSH_FAIL_KEY) || "null"); return o && typeof o.count === "number" ? o : { count:0 }; } catch(e) { return { count:0 }; } };
const notePushFail = why => {
  console.error("Push send failed:", why);
  try { const c = readPushFails(); window.localStorage.setItem(PUSH_FAIL_KEY, JSON.stringify({ count:c.count + 1, last:String(why).slice(0, 120), at:new Date().toISOString() })); } catch(e) {}
};
const clearPushFails = () => { try { window.localStorage.removeItem(PUSH_FAIL_KEY); } catch(e) {} };

// ── MODO LEITURA (super admin) ───────────────────────────────
// Com RO.on ligado, nenhum pedido que não seja GET (ou o POST às rpc de leitura de RO_RPCS) sai da app.
const RO_MSG = "Modo leitura: não é possível alterar.";
const RO = { on:false };
const RO_RPCS = ["get_team_as_admin", "get_all_teams_admin", "get_app_admin_stats", "get_app_activity_totals", "get_admin_teams_overview", "get_app_growth_stats", "get_admin_teams_locations", "get_app_feedback", "get_app_status", "get_site_visits", "get_recent_site_visits", "get_activity_heatmap", "get_activity_weekly", "list_team_claims"];
const roAllows = (url, method) => {
  const m = String(method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD") return true;
  if (m === "POST") { // exceção única: renovar a sessão (POST /auth/v1/token?grant_type=refresh_token); login, registo, logout e qualquer outra escrita continuam bloqueados
    const parts = String(url).split("?");
    if (parts[0] === `${SB_URL}/auth/v1/token` && /(^|&)grant_type=refresh_token(&|$)/.test(parts[1] || "")) return true;
  }
  return m === "POST" && RO_RPCS.some(f => String(url).split("?")[0] === `${SB_URL}/rest/v1/rpc/${f}`);
};
const roCheck = (url, method) => { if (RO.on && !roAllows(url, method)) throw new Error(RO_MSG); };
// camada central: também apanha qualquer fetch direto que alguém se esqueça de esconder
if (typeof window !== "undefined" && typeof window.fetch === "function" && !window.fetch.__ro) {
  const realFetch = window.fetch.bind(window);
  const guardedFetch = (input, init) => {
    try { roCheck(typeof input === "string" ? input : (input && input.url) || String(input), (init && init.method) || (input && input.method)); }
    catch (e) { return Promise.reject(e); }
    return realFetch(input, init);
  };
  guardedFetch.__ro = true;
  window.fetch = guardedFetch;
}

const api = {
  h(tok) { return { 'apikey':SB_KEY, 'Authorization':`Bearer ${tok||SB_KEY}`, 'Content-Type':'application/json', 'Prefer':'return=representation' }; },
  async get(p,tok)      { const r=await fetch(`${SB_URL}/rest/v1/${p}`,p.startsWith('fine_types')?{headers:this.h(tok),cache:'no-store'}:{headers:this.h(tok)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); return r.json(); },
  async post(p,b,tok)   { roCheck(`${SB_URL}/rest/v1/${p}`, 'POST'); const r=await fetch(`${SB_URL}/rest/v1/${p}`,{method:'POST',headers:this.h(tok),body:JSON.stringify(b)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); return r.json(); },
  async insert(p,b,tok) { roCheck(`${SB_URL}/rest/v1/${p}`, 'POST'); const r=await fetch(`${SB_URL}/rest/v1/${p}`,{method:'POST',headers:{...this.h(tok),'Prefer':'return=minimal'},body:JSON.stringify(b)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); return r.status; },
  async patch(p,b,tok)  { roCheck(`${SB_URL}/rest/v1/${p}`, 'PATCH'); const r=await fetch(`${SB_URL}/rest/v1/${p}`,{method:'PATCH',headers:this.h(tok),body:JSON.stringify(b)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); return r.json(); },
  async del(p,tok)      { roCheck(`${SB_URL}/rest/v1/${p}`, 'DELETE'); const r=await fetch(`${SB_URL}/rest/v1/${p}`,{method:'DELETE',headers:this.h(tok)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); },
  async upsert(p,b,tok) { roCheck(`${SB_URL}/rest/v1/${p}`, 'POST'); const r=await fetch(`${SB_URL}/rest/v1/${p}`,{method:'POST',headers:{...this.h(tok),'Prefer':'resolution=merge-duplicates,return=representation'},body:JSON.stringify(b)}); if(!r.ok)throw new Error((await r.json()).message||'Erro'); return r.json(); },
  async signIn(email,password) { const r=await fetch(`${SB_URL}/auth/v1/token?grant_type=password`,{method:'POST',headers:{'apikey':SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password})}); const d=await r.json(); if(d.error)throw new Error(d.error_description||d.error); return d; },
  async signUp(email,password,name) { const r=await fetch(`${SB_URL}/auth/v1/signup`,{method:'POST',headers:{'apikey':SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password,data:{name}})}); const d=await r.json(); if(d.error)throw new Error(d.error_description||d.msg||'Erro'); return d; },
  async resetPassword(email) { await fetch(`${SB_URL}/auth/v1/recover`,{method:'POST',headers:{'apikey':SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({email})}); },
  async updatePassword(newPass, accessToken) { const r=await fetch(`${SB_URL}/auth/v1/user`,{method:'PUT',headers:{'apikey':SB_KEY,'Authorization':`Bearer ${accessToken}`,'Content-Type':'application/json'},body:JSON.stringify({password:newPass})}); const d=await r.json(); if(d.error)throw new Error(d.error_description||'Erro'); return d; },
};

// ── SESSÃO PERSISTENTE ───────────────────────────────────────
// A sessão (access + refresh token) fica em localStorage ("multeam.sessao") para o login sobreviver a fechar e reabrir a app.
// Não depende das definições de Auth do Supabase: a validade vem da resposta (expires_at, expires_in ou o próprio JWT) e funciona com a rotação
// do refresh token ligada ou desligada (se a resposta não trouxer refresh_token novo, mantém-se o antigo).
const SESSION_KEY = "multeam.sessao";
const sessRead = () => { try { const j = JSON.parse(window.localStorage.getItem(SESSION_KEY) || "null"); return j && typeof j === "object" && j.rt && j.uid && j.at ? j : null; } catch(e) { return null; } };
// Entre janelas, uma escrita em localStorage pode demorar uns milissegundos a ficar visível na outra janela. Por isso cada escrita leva um número de sequência (seq)
// e é também anunciada por BroadcastChannel; cada janela guarda a sessão mais recente de que tem notícia (sessLatest) e usa sempre a de maior seq.
let sessLatest = null;
const sessSeq = o => (o && o.seq) || 0;
const sessNewest = () => { const a = sessRead(); return sessSeq(sessLatest) > sessSeq(a) ? sessLatest : a; };
let sessBC = null;
try {
  if (typeof BroadcastChannel !== "undefined") {
    sessBC = new BroadcastChannel("multeam-sessao");
    sessBC.onmessage = e => { const o = e.data; if (o && o.fim) { sessLatest = null; return; } if (o && o.rt && sessSeq(o) > sessSeq(sessLatest)) sessLatest = o; };
  }
  if (typeof window !== "undefined") window.addEventListener("storage", e => {
    if (e.key !== "multeam.sessao") return;
    if (!e.newValue) { sessLatest = null; return; }
    try { const o = JSON.parse(e.newValue); if (o && o.rt && sessSeq(o) >= sessSeq(sessLatest)) sessLatest = o; } catch(err) {}
  });
} catch(e) {}
const sessWrite = o => {
  const n = { ...o, seq: sessSeq(sessNewest()) + 1 };
  sessLatest = n;
  try { window.localStorage.setItem(SESSION_KEY, JSON.stringify(n)); } catch(e) {}
  try { sessBC && sessBC.postMessage(n); } catch(e) {}
  return n;
};
const sessClear = () => { sessLatest = null; try { window.localStorage.removeItem(SESSION_KEY); } catch(e) {} try { sessBC && sessBC.postMessage({ fim:true }); } catch(e) {} };
const jwtExpMs = t => { try { const q = JSON.parse(atob(String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); return q && q.exp ? q.exp * 1000 : 0; } catch(e) { return 0; } };
// resposta do Supabase (token, signup ou link) → sessão a guardar; m = margem de renovação (1/3 da validade, entre 2 s e 5 min)
const sessFromAuth = (d, prev) => {
  if (!d || typeof d !== "object") return null;
  const at = d.access_token || (d.session && d.session.access_token);
  const rt = d.refresh_token || (d.session && d.session.refresh_token) || (prev && prev.rt) || "";
  const uid = (d.user && d.user.id) || (d.session && d.session.user && d.session.user.id) || (prev && prev.uid) || "";
  if (!at || !rt || !uid) return null;
  const now = Date.now();
  const exp = d.expires_at ? d.expires_at * 1000 : (d.expires_in ? now + d.expires_in * 1000 : (jwtExpMs(at) || now + 50 * 60000));
  return { at, rt, uid, exp, m: Math.min(300000, Math.max(2000, Math.round(Math.max(exp - now, 1000) / 3))) };
};
// uma chamada de renovação: "ok" | "invalid" (o refresh token já não vale) | "transient" (rede, 5xx, 429: a sessão guarda-se)
const sessCall = async (rt, uid) => {
  let ctl = null, timer = null;
  try { ctl = typeof AbortController !== "undefined" ? new AbortController() : null; timer = setTimeout(() => { try { ctl && ctl.abort(); } catch(e) {} }, 15000); } catch(e) {}
  try {
    const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, { method:"POST", headers:{ "apikey":SB_KEY, "Content-Type":"application/json" }, body:JSON.stringify({ refresh_token: rt }), signal: ctl ? ctl.signal : undefined });
    let d = null; try { d = await r.json(); } catch(e) { d = null; }
    if (r.ok && d && d.access_token) { const o = sessFromAuth(d, { rt, uid }); return o ? { status:"ok", s:o } : { status:"transient" }; }
    if ([400, 401, 403, 404, 422].includes(r.status)) return { status:"invalid" };
    return { status:"transient" };
  } catch(e) { return { status:"transient" }; }
  finally { if (timer) clearTimeout(timer); }
};
let sessInflight = null; // dentro desta janela, uma renovação de cada vez
// dá uns instantes (voltas de mensagens, não depende de setTimeout) para a escrita desta janela chegar às outras antes de largar o bloqueio
const sessSettle = async () => { try { const mc = new MessageChannel(), t0 = performance.now(); for (let i = 0; i < 2000 && performance.now() - t0 < 40; i++) await new Promise(res => { mc.port1.onmessage = () => res(); mc.port2.postMessage(0); }); } catch(e) {} };
// Web Locks: uma janela de cada vez. Se tivemos de esperar pelo bloqueio, outra janela acabou de renovar: assenta antes de ler. Sem Web Locks (ou sem permissão), corre na mesma.
const sessLock = async fn => {
  try {
    if (typeof navigator !== "undefined" && navigator.locks && navigator.locks.request) {
      const free = await navigator.locks.request("multeam-auth", { ifAvailable:true }, async lock => lock ? { v: await fn(false) } : null);
      if (free) return free.v;
      return await navigator.locks.request("multeam-auth", () => fn(true));
    }
  } catch(e) { if (!(e && e.name === "SecurityError")) throw e; }
  return fn(false);
};
// Renova se for preciso. Entre janelas: Web Locks (uma de cada vez) e, já dentro do bloqueio, volta a ler o armazenamento, porque outra janela pode
// ter renovado entretanto (o refresh token pode ser de uso único): nesse caso usa o que lá está em vez de renovar outra vez.
const sessRenew = force => {
  if (sessInflight) return sessInflight;
  sessInflight = sessLock(async (esperou) => {
    if (esperou) await sessSettle();
    const cur = sessNewest();
    if (!cur) return { status:"none" };
    if (!force && cur.exp - Date.now() > cur.m) return { status:"ok", s:cur, same:true };
    let r = await sessCall(cur.rt, cur.uid);
    if (r.status === "invalid") {
      await sessSettle();
      const again = sessNewest();
      if (!again) return { status:"none" };
      if (again.rt !== cur.rt) { if (again.exp - Date.now() > 1000) return { status:"ok", s:again, same:true }; r = await sessCall(again.rt, again.uid); }
    }
    if (r.status === "ok") { r.s = sessWrite(r.s); await sessSettle(); } // só larga o bloqueio depois de a escrita ter chegado às outras janelas
    else if (r.status === "invalid") { sessClear(); await sessSettle(); }
    return r;
  }).finally(() => { sessInflight = null; });
  return sessInflight;
};
// terminar sessão: revoga no servidor (sem bloquear nem falhar o logout local)
const sessServerLogout = tok => { if (!tok) return; try { fetch(`${SB_URL}/auth/v1/logout`, { method:"POST", headers:{ "apikey":SB_KEY, "Authorization":`Bearer ${tok}`, "Content-Type":"application/json" }, keepalive:true }).catch(() => {}); } catch(e) {} };

// ── DATA ADAPTERS ────────────────────────────────────────────
const mk = s => s ? s.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase() : '??';
const aTeam = t => ({ id:t.id, name:t.name, emoji:t.emoji||'⚽', emojiRaw:t.emoji||'', color:t.color||'#1D3557', season:t.season||'2025/26', inviteCode:t.invite_code, country:t.country, sport:t.sport, currency:t.currency, city:t.city, postal:t.postal, tactic:t.tactic||'', forceRsvp:t.force_rsvp===true, leagueUrl:typeof t.league_url === 'string' ? t.league_url : '', createdBy:t.created_by });
// Modo leitura do super admin e painel: NUNCA telefones nem aniversários (a rpc get_team_as_admin devolve-os nos perfis; aqui deixam de entrar na app)
// Dados de saúde (lesões, notas e indisponibilidade): também nunca no modo leitura. Os membros entram sem indisponibilidade/nota/emoji de lesão e o histórico de lesões/ausências não entra.
const semSaude = m => ({ ...m, unavailable:false, unavailableNote:'', unavailableSince:'', unavailableEmoji:'🤕' });
const semDadosPrivados = p => (p && typeof p === "object") ? { ...p, phone:null, birthday:null } : p;
const aMember = (m, sport) => ({ id:m.id, teamId:m.team_id, userId:m.user_id, role:m.role, name:m.profiles?.name||'Utilizador', initials:mk(m.profiles?.name||'U'), position:isFreeSport(sport)?(m.position||''):(m.position||m.profiles?.position||'Jogador'), phone:m.profiles?.phone||'', birthday:m.profiles?.birthday||'', avatarUrl:m.profiles?.avatar_url||null, unavailable:!!m.unavailable, unavailableNote:m.unavailable_note||'', unavailableSince:m.unavailable_since||'', unavailableEmoji:m.unavailable_emoji||'🤕' });
const aFine = f => {
  const localDate = f.created_at ? (() => { const d = new Date(f.created_at); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })() : '';
  return { id:f.id, teamId:f.team_id, memberId:f.member_id ?? null, memberName:f.member_name || null, amount:Number(f.amount), reason:f.reason||'', emoji:iconForFine(f.reason, f.emoji), paid:f.paid, paidAt:f.paid_at||null, date:f.date||localDate };
};
// Multas de membros removidos: ficam na equipa (member_id passa a nulo e o nome fica em member_name, gravado por um trigger).
// Sem nome (SQL antigo ou multa antiga) cai para "Jogador (removido)". Dois removidos nunca se misturam (chave n:<nome>).
const fineSemMembro = f => !!f && (f.memberId === null || f.memberId === undefined || f.memberId === "");
const fineNomeRemovido = f => `${(f && f.memberName && String(f.memberName).trim()) || "Jogador"} (removido)`;
const fineChave = f => fineSemMembro(f) ? `n:${(f.memberName || "").trim()}` : `m:${f.memberId}`;
// Agrupa multas por membro; os removidos ficam no fim. gm = procura do membro atual pelo id.
const fineGrupos = (list, gm) => {
  const g = new Map();
  (list || []).forEach(f => {
    const k = fineChave(f);
    if (!g.has(k)) {
      const rem = fineSemMembro(f);
      const m = rem ? null : gm(f.memberId);
      const nome = rem ? fineNomeRemovido(f) : (m?.name || "?");
      g.set(k, { key:k, removed:rem, id:k, name:nome, initials:rem ? mk(nome.replace(/ \(removido\)$/, "") || "J") : (m?.initials || "?"), avatarUrl:rem ? null : (m?.avatarUrl || null), fines:[], total:0, unpaid:0 });
    }
    const x = g.get(k);
    x.fines.push(f); x.total += f.amount; if (!f.paid) x.unpaid += f.amount;
  });
  const arr = [...g.values()];
  return [...arr.filter(x => !x.removed), ...arr.filter(x => x.removed)];
};
// ── ÍCONE AUTOMÁTICO das multas e dos tipos de multa (nada é gravado para multas antigas) ──
// Regras por palavra-chave, por prioridade (nome sem maiúsculas nem acentos). Cartão amarelo/vermelho/expulsão primeiro, para nunca mudar o 🟥 desses nomes.
// "ícone" especial: a imagem da app (multas "não registadas na app"). iconForFine devolve este marcador; FineIcon desenha a imagem. Nunca se grava na base (storableIcon).
const MULTEAM_ICON = "multeam";
const storableIcon = ic => ic === MULTEAM_ICON ? "⚪" : ic;
const ICON_RULES = [
  [/cartao\s+amarelo/, "🟨"], [/cartao\s+vermelho|\bvermelho\b|expuls/, "🟥"],
  [/multeam|(?=.*\bregistar\b)(?=.*\baplicacao\b)/, MULTEAM_ICON],
  [/\bfum(ar|o)\b|cigarro|tabaco/, "🚭"],
  [/\bbolos?\b|aniversar/, "🎂"],
  [/atras|chegar.*(tarde|depois)|ultimo a entrar|\bchegar tarde/, "⏰"],
  [/falt\w*.*\bjogos?\b/, "⚽"],
  [/\bfalt|\bnao vir\b|\bnao (ir|aparecer)\b/, "❌"],
  [/equipament|\bmaterial|\bfatos?\b|\bkit\b|chuteira|camisola|roupa/, "👕"],
  [/telemovel|telefone/, "📵"],
  [/\blixo|migalha|\bsuj|balneario/, "🧹"],
  [/\bfalar\b|gritar|\bbocas?\b|arbitr|histori|barulho/, "🗣️"],
  [/derrota/, "😞"], [/vitoria/, "🏆"], [/golos? sofrid/, "🥅"], [/golos? marcad/, "⚽"],
  [/pagamento|\bmultas?\b|divida/, "💶"],
  [/carrinha|viatura|boleia/, "🚐"],
  [/lanche|comida|jantar|consumo|\bcomer\b/, "🍽️"],
  [/assinar|convocatoria/, "✍️"], [/penalt/, "🎯"], [/dormir|adormec/, "😴"],
];
const normFineName = name => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// 1) emoji guardado que não seja o 🟥 por defeito: manda (escolha da equipa). 2) 🟥 ou vazio: regra por palavra-chave. 3) sem regra: 🟥 só para cartão/vermelho/expulsão, senão ⚪.
const iconForFine = (name, emoji) => {
  const e = String(emoji == null ? '' : emoji).trim();
  if (e && e !== '🟥' && e !== '⚪') return e;   // ⚪ = neutro (não é escolha da equipa): as regras podem substituí-lo
  const n = normFineName(name);
  for (const [re, ic] of ICON_RULES) if (re.test(n)) return ic;
  return /cartao|vermelho|expuls/.test(n) ? '🟥' : '⚪';
};
const aFineType = ft => ({ id:ft.id, teamId:ft.team_id, name:ft.name, amount:Number(ft.amount), emoji:iconForFine(ft.name, ft.emoji) });
const aCard = c => ({ id:c.id, teamId:c.team_id, memberId:c.member_id, kind:c.kind,
  date:c.match_date||'', opponent:c.opponent||'', note:c.note||'', consumed:!!c.consumed });
const aExpense = e => ({ id:e.id, teamId:e.team_id, description:e.description, amount:Number(e.amount), date:(() => { const d = e.created_at ? new Date(e.created_at) : null; return d && !isNaN(d) ? localDateStr(d) : ''; })() });
const aTraining = t => ({ id:t.id, teamId:t.team_id, type:t.type||'treino', date:t.date||'', time:(t.time||'').slice(0,5), location:t.location||'', notes:t.notes||'', recurring:t.recurring||false, days:t.days||[], opponent:t.opponent||'', homeAway:t.home_away||'casa', squad:t.squad||[], scorers:limpaMarcadores(t.scorers), keepers:limpaGuardaRedes(t.keepers), tactic:t.tactic||'', goalsFor:Number.isInteger(t.goals_for)?t.goals_for:null, goalsAgainst:Number.isInteger(t.goals_against)?t.goals_against:null, createdBy:t.created_by });

const aAbsence = a => ({ id:a.id, teamId:a.team_id, memberId:a.member_id||null, memberName:a.member_name||'Jogador', kind:a.kind==='ausencia'?'ausencia':'lesao', emoji:a.emoji||'🤕', note:a.note||'', start:a.start_date||'', end:a.end_date||null });

const DAYS_PT = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];

// ── HELPERS ──────────────────────────────────────────────────
const isPast = d => new Date(d + "T23:59:59") < new Date();
// ── JOGOS: arquivo automático, resultado e classificação ─────────────────────────────────────────────────────────
// Tudo em hora da Suíça (Europe/Zurich), qualquer que seja o fuso do aparelho. A data e a hora do jogo são a hora de parede da Suíça.
// Arquivo automático: o jogo vai para o arquivo 2 h depois do início. Classificação: só jogos com resultado da época atual por data (1 jul – 30 jun).
const JOGO_DURACAO_MIN = 120;
const zurichParts = (quando = new Date()) => {
  try {
    const p = {}; new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Zurich", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).formatToParts(quando).forEach(x => { p[x.type] = x.value; });
    const o = { y:+p.year, m:+p.month, d:+p.day, h:+p.hour, mi:+p.minute };
    return Object.values(o).every(Number.isFinite) ? o : null;
  } catch (e) { return null; }
};
const zurichWallMin = (quando = new Date()) => { const z = zurichParts(quando); return z ? Date.UTC(z.y, z.m - 1, z.d, z.h, z.mi) / 6e4 : null; };
// Início do jogo (hora de parede, em minutos). Sem hora conta como as 12:00.
const jogoInicioMin = t => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec((t && t.date) || ""); if (!m) return null;
  const h = /^(\d{1,2}):(\d\d)/.exec((t && t.time) || "");
  return Date.UTC(+m[1], +m[2] - 1, +m[3], h ? +h[1] : 12, h ? +h[2] : 0) / 6e4;
};
const jogoArquivado = (t, quando = new Date()) => { const ini = jogoInicioMin(t), ag = zurichWallMin(quando); return ini != null && ag != null && ag >= ini + JOGO_DURACAO_MIN; };
const temResultado = t => !!t && Number.isInteger(t.goalsFor) && Number.isInteger(t.goalsAgainst);
const jogosDaEquipa = (trainings, teamId) => (trainings || []).filter(t => t.teamId === teamId && t.type === "jogo").sort((a, b) => (jogoInicioMin(a) ?? 0) - (jogoInicioMin(b) ?? 0));
// atual = 1.º jogo por arquivar, próximo = o seguinte, outros = os restantes (todos os futuros); arquivo = já terminados, o mais recente primeiro
const jogosPlano = (trainings, teamId, quando = new Date()) => {
  const todos = jogosDaEquipa(trainings, teamId), abertos = todos.filter(t => !jogoArquivado(t, quando));
  return { atual:abertos[0] || null, proximo:abertos[1] || null, outros:abertos.slice(2), arquivo:todos.filter(t => jogoArquivado(t, quando)).reverse() };
};
// Época atual por data (hora da Suíça): de 1 de julho a 30 de junho. Não usa team.season.
const epocaAtual = (quando = new Date()) => { const z = zurichParts(quando); if (!z) return null; const a = z.m >= 7 ? z.y : z.y - 1; return { ini:`${a}-07-01`, fim:`${a + 1}-06-30` }; };
const naEpoca = (t, ep) => { const d = String((t && t.date) || "").slice(0, 10); return !!ep && d >= ep.ini && d <= ep.fim; };
// Vitória 3, empate 1, derrota 0. Só conta jogos com resultado (golos nossos / do adversário) da época atual.
const classificacao = (trainings, teamId, quando = new Date()) => {
  const ep = epocaAtual(quando), r = { ep, j:0, v:0, e:0, d:0, gm:0, gs:0, dg:0, pts:0, semResultado:0 };
  if (!ep) return r;
  jogosDaEquipa(trainings, teamId).forEach(t => {
    if (!naEpoca(t, ep)) return;
    if (!temResultado(t)) { if (jogoArquivado(t, quando)) r.semResultado++; return; }
    r.j++; r.gm += t.goalsFor; r.gs += t.goalsAgainst;
    const l = jogoLetra(t); if (l === "V") r.v++; else if (l === "E") r.e++; else r.d++; r.pts += jogoPontos(t);
  });
  r.dg = r.gm - r.gs; return r;
};
const jogoLetra = t => !temResultado(t) ? "" : t.goalsFor > t.goalsAgainst ? "V" : t.goalsFor === t.goalsAgainst ? "E" : "D";
// Equipa da casa e equipa de fora (a nossa equipa conforme home_away) e o resultado na ordem casa–fora
const jogoEquipas = (t, team) => (t.homeAway === "fora" ? { casa:t.opponent || "Adversário", fora:team.name } : { casa:team.name, fora:t.opponent || "Adversário" });
// Pontos que o jogo dá: vitória 3, empate 1, derrota 0 (sem resultado: null). Usada no cartão e na classificação.
const jogoPontos = t => { const l = jogoLetra(t); return l === "V" ? 3 : l === "E" ? 1 : l === "D" ? 0 : null; };
// Linhas do placar na ordem casa → fora (nome, golos, se é a nossa equipa): a ÚNICA fonte do placar. O cartão, o painel e jogoPlacar usam-na,
// por isso nunca discordam (num jogo fora a casa é o adversário e os golos dele vêm primeiro).
const jogoLinhasPlacar = (t, team) => {
  if (!temResultado(t)) return [];
  const eq = jogoEquipas(t, team || { name:"" }), fora = t.homeAway === "fora";
  return [{ nome:eq.casa, golos:fora ? t.goalsAgainst : t.goalsFor, nos:!fora, chave:fora ? "adv" : "nos" }, { nome:eq.fora, golos:fora ? t.goalsFor : t.goalsAgainst, nos:fora, chave:fora ? "nos" : "adv" }];
};
const jogoPlacar = t => jogoLinhasPlacar(t).map(l => l.golos).join("–");
// ── Golos por jogador (scorers) e guarda-redes (keepers) de um jogo ──
// Listas [{ m:<id do membro, tal como em squad>, g:<golos> }]. O id guarda-se como vem do membro (m.id: número ou texto, conforme a base) e compara-se SEMPRE como texto.
const idTxt = id => String(id == null ? "" : id);
const limpaLista = (l, min) => {
  const mapa = new Map();
  (Array.isArray(l) ? l : []).forEach(x => { if (x && x.m != null && x.m !== "" && Number.isInteger(x.g) && x.g >= min) { const k = idTxt(x.m), a = mapa.get(k); mapa.set(k, a ? { m:a.m, g:a.g + x.g } : { m:x.m, g:x.g }); } });
  return [...mapa.values()];
};
const limpaMarcadores = l => limpaLista(l, 1);     // quem não marcou não entra
const limpaGuardaRedes = l => limpaLista(l, 0);    // 0 golos sofridos também conta (jogo sem sofrer)
const somaG = l => (Array.isArray(l) ? l : []).reduce((s, x) => s + x.g, 0);
// Mensagem de erro se a atribuição não cabe no resultado ("" = tudo certo)
const atribuicaoErro = (gf, ga, scorers, keepers) => {
  const s = somaG(scorers), k = somaG(keepers);
  if (Array.isArray(keepers) && keepers.length > 2) return "No máximo 2 guarda-redes por jogo.";
  if (s > gf) return `Os marcadores somam ${s} ${s === 1 ? "golo" : "golos"}, mais do que os ${gf} do resultado. Ajusta os marcadores.`;
  if (k > ga) return `Os golos sofridos atribuídos aos guarda-redes somam ${k}, mais do que os ${ga} do resultado. Ajusta os guarda-redes.`;
  return "";
};
// Ao apagar o resultado (ou deixá-lo vazio) limpam-se os golos atribuídos NO MESMO pedido; sem nada atribuído o pedido fica como sempre
const limpaAtribuicao = t => ((t && t.scorers && t.scorers.length) || (t && t.keepers && t.keepers.length)) ? { scorers:[], keepers:[] } : {};
// Estatísticas da época atual (a mesma época da classificação): só jogos com resultado
const estatisticasEpoca = (trainings, teamId, quando = new Date()) => {
  const ep = epocaAtual(quando), r = { ep, jogos:0, golos:0, semAutor:0, marcadores:[], guardaRedes:[] };
  if (!ep) return r;
  const mar = new Map(), gr = new Map();
  jogosDaEquipa(trainings, teamId).forEach(t => {
    if (!naEpoca(t, ep) || !temResultado(t)) return;
    r.jogos++; r.golos += t.goalsFor;
    const sc = limpaMarcadores(t.scorers), atrib = Math.min(somaG(sc), t.goalsFor);
    r.semAutor += t.goalsFor - atrib;
    sc.forEach(x => { const k = idTxt(x.m), a = mar.get(k); mar.set(k, a ? { m:a.m, g:a.g + x.g } : { m:x.m, g:x.g }); });
    limpaGuardaRedes(t.keepers).forEach(x => { const k = idTxt(x.m), a = gr.get(k); gr.set(k, a ? { m:a.m, jogos:a.jogos + 1, sofridos:a.sofridos + x.g } : { m:x.m, jogos:1, sofridos:x.g }); });
  });
  r.marcadores = [...mar.values()].sort((a, b) => b.g - a.g || idTxt(a.m).localeCompare(idTxt(b.m)));
  r.guardaRedes = [...gr.values()].map(x => ({ ...x, media:x.sofridos / x.jogos })).sort((a, b) => b.sofridos - a.sofridos || a.jogos - b.jogos || idTxt(a.m).localeCompare(idTxt(b.m)));
  return r;
};
// Golos de um jogador na época atual (perfil do jogador)
const golosEpocaMembro = (trainings, teamId, memberId, quando = new Date()) => { const k = idTxt(memberId), x = estatisticasEpoca(trainings, teamId, quando).marcadores.find(m => idTxt(m.m) === k); return x ? x.g : 0; };

// ── Link da classificação da liga (teams.league_url): só https, sem espaços, máx. 300 ──
const LEAGUE_URL_MAX = 300;
// Devolve { ok, url, host, erro }. Vazio = apagar (url null). Sem esquema ("www.x.pt") acrescenta https://. O texto guarda-se como foi escrito (com ?, , e # finais).
const normalizaLinkLiga = valor => {
  const v = String(valor == null ? "" : valor).trim();
  if (!v) return { ok:true, url:null, host:"" };
  const mau = erro => ({ ok:false, url:null, host:"", erro });
  if (/\s/.test(v)) return mau("O link não pode ter espaços.");
  if (/^(javascript|data|vbscript|file|blob|about|mailto|tel|ftp):/i.test(v)) return mau("Este tipo de link não é aceite. Usa um link https:// de uma página da liga.");
  if (/^http:/i.test(v)) return mau("Só são aceites links https:// (seguros). Troca http:// por https://.");
  if (v.startsWith("//") || (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) && !/^https:\/\//i.test(v))) return mau("O link tem de começar por https://");
  const url = /^https:\/\//i.test(v) ? "https://" + v.slice(8) : "https://" + v;
  if (url.length > LEAGUE_URL_MAX) return mau(`O link é demasiado comprido (máximo ${LEAGUE_URL_MAX} caracteres).`);
  let u; try { u = new URL(url); } catch (e) { return mau("O link não é válido. Exemplo: https://liga.pt/classificacao"); }
  if (u.protocol !== "https:" || !u.hostname || !u.hostname.includes(".") || u.username || u.password) return mau("O link não é válido. Exemplo: https://liga.pt/classificacao");
  return { ok:true, url, host:u.hostname };
};
const hostDoLink = url => { try { return new URL(String(url)).hostname; } catch (e) { return ""; } };
// Golos dos formulários: as duas caixas vazias = sem resultado; ou as duas com inteiros 0–99
const parseGolos = (gf, ga) => {
  const a = String(gf == null ? "" : gf).trim(), b = String(ga == null ? "" : ga).trim();
  if (!a && !b) return { ok:true, vazio:true, f:null, a:null };
  const n = x => /^\d{1,2}$/.test(x) ? parseInt(x, 10) : null;
  return n(a) != null && n(b) != null ? { ok:true, vazio:false, f:n(a), a:n(b) } : { ok:false };
};
const GOLOS_ERRO = "Preenche os golos das duas equipas (0 a 99) ou deixa as duas caixas vazias.";
const UNAVAIL_EMOJIS = ["🤕","🩼","🩹","🧊","⚕️","🏥"];
// Cor sólida para texto branco: usa a cor dada se tiver contraste >= 3 com o branco, senão o azul-escuro.
const solidForWhite = c => {
  const m = /^#([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return T.navy;
  const ch = i => { const v = parseInt(m[1].slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
  return 1.05 / (L + 0.05) >= 3 ? c : T.navy;
};
// "YYYY-MM-DD" -> "DD/MM" (só texto, sem Date: sem fuso)
const fmtDM = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ""); return m ? `${m[3]}/${m[2]}` : ""; };
// "Jogador" é o texto de reserva do aMember (e o valor predefinido ao adicionar): não é uma posição a mostrar
const realPosition = p => { const t = (p || "").trim(); return t && t.toLowerCase() !== "jogador" ? t : ""; };
// "1 membro" / "2 membros" (0 fica no plural)
const plural = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
// ── LESÕES E AUSÊNCIAS (tabela member_absences; escritas só pelas funções absence_*) ──
const ABS_KINDS = { lesao:{ one:"lesão", many:"lesões", label:"Lesão" }, ausencia:{ one:"ausência", many:"ausências", label:"Ausência" } };
// chamada a uma função SQL; devolve o JSON ou lança com a mensagem da base de dados
const rpcCall = async (fn, body, tok) => {
  roCheck(`${SB_URL}/rest/v1/rpc/${fn}`, 'POST');
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method:'POST', headers:api.h(tok), body:JSON.stringify(body) });
  let j = null;
  try { j = await r.json(); } catch(e) { j = null; }
  if (!r.ok) throw new Error((j && j.message) || `Erro ${r.status}`);
  return j;
};
// ── ESTADO DE MANUTENÇÃO (interruptor manual do super admin; rpc get_app_status / set_app_status) ──
// Falha segura: leitura que falha, vem vazia, com outro formato ou demora mais de 3 s = verde (nada aparece, nada bloqueia).
const STATUS_MAX = 200, STATUS_TIMEOUT = 3000, STATUS_EVERY = 60000, STATUS_LONG_H = 6;
const STATUS_DEFAULT = "Estamos a atualizar a Multeam. Podes usar a app, mas algumas coisas podem falhar durante alguns minutos.";
const statusText = v => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, STATUS_MAX).trim();
// resposta → { modo, texto, desde:Date } ou null (formato inesperado)
const parseStatusRow = raw => {
  const r = Array.isArray(raw) ? (raw.length === 1 ? raw[0] : null) : raw;
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  if (r.modo !== "verde" && r.modo !== "laranja") return null;
  if (typeof r.texto !== "string") return null;
  const d = new Date(r.desde);
  if (!r.desde || isNaN(d.getTime())) return null;
  return { modo:r.modo, texto:statusText(r.texto), desde:d };
};
// para a faixa: só devolve algo quando está laranja e válido
const parseAppStatus = raw => { const r = parseStatusRow(raw); return r && r.modo === "laranja" ? r : null; };
const pad2 = n => String(n).padStart(2, "0");
// "desde as 14:05" se for de hoje; "desde 29/10 às 14:05" se for de outro dia (hora local do aparelho)
const statusSince = (d, now) => {
  const n = now || new Date();
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate())
    ? `desde as ${hm}` : `desde ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} às ${hm}`;
};
const statusLong = (d, now) => (now ? now.getTime() : Date.now()) - d.getTime() > STATUS_LONG_H * 3600000;
// leitura com limite de 3 s; qualquer falha lança (quem chama trata como verde)
const readAppStatus = async tok => {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timer = null;
  const limite = new Promise((_, rej) => { timer = setTimeout(() => { try { ctl && ctl.abort(); } catch(e) { /* nada */ } rej(new Error("tempo")); }, STATUS_TIMEOUT); });
  try {
    const pedido = (async () => {
      const r = await fetch(`${SB_URL}/rest/v1/rpc/get_app_status`, { method:"POST", headers:api.h(tok), body:"{}", cache:"no-store", signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error(`Erro ${r.status}`);
      return await r.json();
    })();
    return await Promise.race([pedido, limite]);
  } finally { clearTimeout(timer); }
};
// Mensagens de erro para o utilizador: sempre em português claro e curto. O texto original (da base de dados, do Supabase ou do
// navegador) fica só no console.error. Mensagens que já estão em português passam iguais.
const ERR_GENERIC = "Ocorreu um erro. Tenta outra vez.";
// aviso quando a rpc get_team_profiles falha (a leitura direta de profiles só serve de reserva)
const PROFILES_WARN = "Não foi possível carregar os perfis.";
const errPt = (e, fallback) => {
  const raw = e == null ? "" : (typeof e === "string" ? e : (e.message !== undefined && e.message !== null ? String(e.message) : ""));
  const out = (txt) => { if (txt !== raw && raw) { try { console.error("[erro original]", raw); } catch (x) { /* sem console */ } } return txt; };
  if (!raw.trim()) return fallback || ERR_GENERIC;
  if (/JWT|token is expired|session expired/i.test(raw)) return out("A sessão expirou. Entra outra vez.");
  if (/row-level security|violates .*polic|permission denied|not authorized|\b42501\b/i.test(raw)) return out("Sem permissão.");
  if (/Failed to fetch|NetworkError|Load failed|network request failed/i.test(raw)) return out("Sem ligação. Verifica a rede e tenta outra vez.");
  if (/duplicate key|already registered|already exists/i.test(raw)) return out("Esse registo já existe.");
  if (/Invalid login credentials|invalid_grant/i.test(raw)) return out("Email ou password incorretos.");
  if (/Email not confirmed|email_not_confirmed/i.test(raw)) return out("Confirma primeiro o teu email (vê a caixa de entrada) e depois entra.");
  { const pw = /Password should be at least (\d+)/i.exec(raw); if (pw) return out(`A password tem de ter pelo menos ${pw[1]} caracteres.`); }
  if (/Unable to validate email address|invalid format|email_address_invalid/i.test(raw)) return out("O email não é válido. Confirma como o escreveste.");
  if (/rate limit|too many requests|over_.*_rate_limit|\b429\b/i.test(raw)) return out("Demasiadas tentativas. Espera um pouco e tenta outra vez.");
  // já está em português (acentos ou palavras próprias das mensagens da app)? fica igual
  if (/[À-ÿ]/.test(raw) || /\b(erro|sem|tenta|equipa|registo|multa|incorret|escreve|mete|coincidem|obrigat|permiss|membro|guardar|apagar|administradores|ficou|continua)/i.test(raw)) return raw;
  return out(ERR_GENERIC);
};

// Nome de equipa (criar e editar): normalização, limites, verificação na base (rpc team_name_available) e mensagens em português
const TEAM_NAME_MIN = 2, TEAM_NAME_MAX = 40;
const TEAM_NAME_TAKEN = "Já existe uma equipa com este nome. Escolhe outro, por exemplo acrescenta a localidade.";
const TEAM_NAME_CHECK_FAIL = "Não foi possível verificar o nome. Tenta novamente.";
const normTeamName = s => String(s == null ? "" : s).trim().replace(/\s+/g, " ");
// Cidade e código postal: a mesma limpeza do nome da equipa (corta as pontas e junta espaços repetidos)
const normPlace = s => normTeamName(s);
// chave para comparar locais: sem espaços a mais, maiúsculas nem acentos ("Campo A " = "campo  a")
const placeKey = s => normPlace(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// local a gravar ao EDITAR: limpo; se só diferir do guardado em espaços, mantém-se o valor guardado (não se mexe nos dados existentes)
const placeToSave = (novo, antigo) => normPlace(novo) === normPlace(antigo) ? (antigo == null ? "" : antigo) : normPlace(novo);
const teamNameIssue = s => { const n = normTeamName(s); if (n.length < TEAM_NAME_MIN) return `O nome tem de ter pelo menos ${TEAM_NAME_MIN} caracteres.`; if (n.length > TEAM_NAME_MAX) return `O nome pode ter no máximo ${TEAM_NAME_MAX} caracteres.`; return ""; };
// 409 / 23505 por nome repetido (não confunde com o código de convite nem com a chave da equipa)
const isTeamNameDup = e => { const m = String(e && e.message || ""); return /duplicate key|23505|unique constraint/i.test(m) && !/invite|pkey/i.test(m); };
const teamErrPt = (e, fallback) => isTeamNameDup(e) ? TEAM_NAME_TAKEN : errPt(e, fallback);
// true = livre. Qualquer falha (rede, rpc em falta, resposta inesperada) não deixa criar nem renomear.
const checkTeamName = async (name, excludeId, tok) => {
  let livre;
  try { livre = await rpcCall("team_name_available", { p_name:name, p_exclude:excludeId || null }, tok); }
  catch(e) { if (e && e.message === RO_MSG) throw e; try { console.error("[erro original]", e && e.message); } catch(x) { /* sem console */ } throw new Error(TEAM_NAME_CHECK_FAIL); }
  if (livre === true) return;
  if (livre === false) throw new Error(TEAM_NAME_TAKEN);
  throw new Error(TEAM_NAME_CHECK_FAIL);
};

// Desporto "Outro" (criar e editar): o texto escrito é o que fica em teams.sport (2 a 30 caracteres, sem espaços a mais)
const SPORT_OTHER = "Outro", SPORT_MIN = 2, SPORT_MAX = 30;
const normSport = s => String(s == null ? "" : s).trim().replace(/\s+/g, " ");
// valor da lista que coincide (sem distinguir maiúsculas), sem contar o próprio "Outro"
const sportListed = v => SPORTS.find(x => x !== SPORT_OTHER && x.toLowerCase() === normSport(v).toLowerCase());
// legacy = equipa antiga que já tem "Outro" gravado: pode ficar assim
const sportOtherIssue = (text, legacy) => {
  const n = normSport(text);
  if (!n) return legacy ? "" : "Escreve qual é o desporto.";
  if (n.toLowerCase() === SPORT_OTHER.toLowerCase()) return "Escreve o nome do desporto, não a palavra \"Outro\".";
  if (n.length < SPORT_MIN) return `O desporto tem de ter pelo menos ${SPORT_MIN} caracteres.`;
  if (n.length > SPORT_MAX) return `O desporto pode ter no máximo ${SPORT_MAX} caracteres.`;
  return "";
};
// valor guardado → o que mostram o select e o campo de texto
const sportSplit = v => {
  const n = normSport(v);
  if (!n) return { sel:"", text:"" };
  if (SPORTS.includes(n)) return { sel:n, text:"" };
  if (n.toLowerCase() === SPORT_OTHER.toLowerCase()) return { sel:SPORT_OTHER, text:"" };
  return { sel:SPORT_OTHER, text:n };
};
// select + texto → valor a guardar (o valor da lista tem prioridade; texto vazio em equipa antiga mantém o que lá estava)
const sportJoin = (sel, text, keep) => {
  if (sel !== SPORT_OTHER) return sel;
  const n = normSport(text);
  if (!n) return keep == null ? SPORT_OTHER : keep;
  return sportListed(n) || n;
};
// ── TÁTICA (modelo de jogo) ──────────────────────────────────
// Guardada como texto (coluna tactic, opcional) na equipa e em cada treino/jogo. Lista por desporto + "Outra (escrever)";
// desportos sem lista = texto livre. Se o desporto mudar, a tática guardada mantém-se como texto.
const TACTIC_MAX = 20;
const TACTICS_F11 = ["4-4-2","4-3-3","4-2-3-1","3-5-2","3-4-3","4-1-4-1","5-3-2","4-5-1"];
const TACTICS_BY_SPORT = {
  "Futebol 11": TACTICS_F11,
  "Futebol 7": ["2-3-1","3-2-1","2-2-2","3-1-2"],
  "Futebol 5 / Futsal": ["2-2","3-1","1-2-1","4-0"],
  "Futebol de Praia": ["2-2","3-1","1-2-1"],
  "Futebol Feminino": TACTICS_F11,
  "Futebol Júnior": TACTICS_F11,
};
const tacticList = sport => TACTICS_BY_SPORT[sportSplit(sport).sel] || null;
const normTactic = v => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, TACTIC_MAX).trim();
const TACTIC_OTHER = "__outra";
// Linha pequena de tática (cartões); sem tática (do evento ou da equipa) = linha escondida
const tacticOf = (t, team) => (t && t.tactic) || (team && team.tactic) || "";
// Posição por desporto: nas equipas com desporto livre ("Outro") a posição é texto livre (opcional, máx. 30, sem espaços a mais)
// e grava-se só em team_members.position (nunca em profiles.position). Nos desportos da lista mantém-se a lista de posições.
const POSITION_MAX = 30;
const isFreeSport = sport => !!normSport(sport) && sportSplit(sport).sel === SPORT_OTHER;
// Palavra do papel 'player' no ecrã: "Membro/Membros" em desporto livre ("Outro"), "Jogador/Jogadores" nos outros ou quando o desporto não é conhecido.
// Só muda o texto mostrado: o valor guardado continua 'player'.
const roleWord = (sport, plural, lower) => { const w = isFreeSport(sport) ? (plural ? "Membros" : "Membro") : (plural ? "Jogadores" : "Jogador"); return lower ? w.toLowerCase() : w; };
// Ícone antes da posição de um membro: em desporto livre ("Outro") é o emoji da equipa (👤 se não houver); nos outros desportos continua 🏃.
const posIcon = team => {
  if (!team || !isFreeSport(team.sport)) return "🏃";
  const raw = team.emojiRaw !== undefined ? team.emojiRaw : team.emoji;
  return String(raw == null ? "" : raw).trim() || "👤";
};
const positionIssue = text => normSport(text).length > POSITION_MAX ? `A posição pode ter no máximo ${POSITION_MAX} caracteres.` : "";
// uma escrita bloqueada por RLS responde com sucesso mas sem linhas: tratar como erro
const needRows = res => { if (!Array.isArray(res) || !res.length) throw new Error("sem permissão, ou o registo já não existe"); return res; };
// "YYYY-MM-DD" -> dias do calendário (UTC só como contador, sem fuso)
const dayNum = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ""); return m ? Date.UTC(+m[1], +m[2]-1, +m[3]) / 86400000 : NaN; };
// duração em dias, contando o primeiro e o último; em curso conta até hoje; nunca menos de 1
const absDays = a => { const n = dayNum(a.end || todayLocal()) - dayNum(a.start) + 1; return isNaN(n) ? 0 : Math.max(1, n); };
// época de 1 de julho a 30 de junho, a partir da data de início: "2025/26"
const absSeason = start => { const m = /^(\d{4})-(\d\d)/.exec(start || ""); if (!m) return ""; const y = +m[1], mo = +m[2], s = mo >= 7 ? y : y - 1; return `${s}/${String((s + 1) % 100).padStart(2, "0")}`; };
// Dia LOCAL em "AAAA-MM-DD" a partir de "AAAA-MM-DD" ou de um timestamp completo ("…T21:24:58.631954+00:00", "… 21:24:58+00", "…Z");
// "" se vazio ou inválido. Texto simples: sem Date. Timestamp: getFullYear/getMonth/getDate (nunca slice(0,10) nem toISOString).
const daysIn = (y, m) => [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const validYMD = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); return !!m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= daysIn(+m[1], +m[2]); };
const localDay = v => {
  if (v instanceof Date) return isNaN(v) ? "" : localDateStr(v);
  const s = String(v == null ? "" : v).trim();
  if (!s) return "";
  if (validYMD(s)) return s;
  const m = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d)?)(?:[.,](\d+))?\s*(Z|[+-]\d\d(?::?\d\d)?)?$/i.exec(s);
  if (!m || !validYMD(m[1])) return "";
  const tz = !m[4] ? "" : /^z$/i.test(m[4]) ? "Z" : m[4].length === 3 ? `${m[4]}:00` : m[4].includes(":") ? m[4] : `${m[4].slice(0, 3)}:${m[4].slice(3)}`;
  const d = new Date(`${m[1]}T${m[2]}${m[3] ? "." + m[3].slice(0, 3).padEnd(3, "0") : ""}${tz}`);
  return isNaN(d) ? "" : localDateStr(d);
};
// "DD/MM/AAAA" no dia local; vazio ou inválido: "Sem data"
const fmtDay = v => { const d = localDay(v); return d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "Sem data"; };
const fmtDMY = fmtDay;
// mais recente primeiro; sem data (ou inválida) no fim
const byDayDesc = (a, b) => localDay(b.date).localeCompare(localDay(a.date));
const MESES_PT = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const unavailText = m => `Indisponível${m.unavailableSince ? ` desde ${fmtDate(m.unavailableSince)}` : ""}${m.unavailableNote ? ` · ${m.unavailableNote}` : ""}`;
const fmtDate = d => { if (!d) return "—"; const dt = new Date(d + "T00:00:00"); return dt.toLocaleDateString("pt-PT", { day:"2-digit", month:"long", year:"numeric" }); };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

// ── PREVISÃO DO TEMPO (Open-Meteo, sem chave; localização = cidade da equipa) ──
const weatherEmoji = c => {
  if (c === 0) return "☀️";
  if (c === 1 || c === 2) return "🌤️";
  if (c === 3) return "☁️";
  if (c === 45 || c === 48) return "🌫️";
  if (c >= 51 && c <= 57) return "🌦️";
  if (c >= 61 && c <= 67) return "🌧️";
  if (c >= 71 && c <= 77) return "❄️";
  if (c >= 80 && c <= 82) return "🌧️";
  if (c === 85 || c === 86) return "❄️";
  if (c >= 95 && c <= 99) return "⛈️";
  return "";
};
const localDateStr = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Ocorrência (data local YYYY-MM-DD) de um treino recorrente: a de hoje se hoje for um dos dias (mantém-se até à meia-noite,
// mesmo depois da hora do treino); senão a próxima, dentro de 7 dias; "" só se não houver dias. A hora já não conta.
const nextOccurrence = (days, time, now = new Date()) => {
  if (!days || !days.length) return "";
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (!days.includes(d.getDay())) continue;
    return localDateStr(d);
  }
  return "";
};
// Respostas de presença → { [idDoTreino]: { [idDoMembro]: estado } }. Treino único: a resposta do par. Recorrente: só as da ocorrência
// de hoje/próxima (occurrence_date); linhas antigas sem data contam para essa ocorrência se o membro não tiver linha com data.
const presenceView = (rows, trainings, now = new Date()) => {
  const byId = {}; (trainings || []).forEach(t => { byId[t.id] = t; });
  const occ = {}; const view = {};
  const put = (tid, mid, st) => { if (!view[tid]) view[tid] = {}; view[tid][mid] = st; };
  const occOf = t => (t.id in occ) ? occ[t.id] : (occ[t.id] = nextOccurrence(t.days, t.time, now));
  const list = Array.isArray(rows) ? rows : [];
  list.forEach(p => { // 1.º: treinos únicos e linhas antigas sem data dos recorrentes
    const t = byId[p.training_id];
    if (!t || t.type !== "recorrente") put(p.training_id, p.member_id, p.status);
    else if (!p.occurrence_date) put(p.training_id, p.member_id, p.status);
  });
  list.forEach(p => { // 2.º: as linhas com a data da ocorrência de hoje/próxima mandam
    const t = byId[p.training_id];
    if (t && t.type === "recorrente" && p.occurrence_date && String(p.occurrence_date).slice(0, 10) === occOf(t)) put(p.training_id, p.member_id, p.status);
  });
  return view;
};
// hourly: { "YYYY-MM-DDTHH:00": {temp, code} } → { [idDoTreino]: {temp, code, emoji} }
const matchForecast = (hourly, trainings, now = new Date()) => {
  const out = {};
  if (!hourly) return out;
  (trainings || []).forEach(t => {
    const date = t.type === "recorrente" ? nextOccurrence(t.days, t.time, now) : t.date;
    const hh = (t.time || "").slice(0, 2);
    if (!date || !/^\d\d$/.test(hh)) return;
    const h = hourly[`${date}T${hh}:00`];
    if (!h || h.temp == null) return;
    const emoji = weatherEmoji(h.code);
    if (!emoji) return;
    out[t.id] = { temp: Math.round(h.temp), code: h.code, emoji };
  });
  return out;
};
// Próximo treino/jogo (com data) ou recorrente, nos próximos 7 dias, para pedir confirmação de presença.
const nextPresenceEvent = (trainings, teamId, now = new Date()) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let best = null;
  (trainings || []).forEach(t => {
    if (t.teamId !== teamId) return;
    const date = t.type === "recorrente" ? nextOccurrence(t.days, t.time, now) : t.date;
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date || "");
    if (!m) return;
    const day = new Date(+m[1], +m[2] - 1, +m[3]);
    const diff = Math.round((day - today) / 864e5);
    if (diff < 0 || diff > 6) return;
    const hh = parseInt((t.time || "").slice(0, 2), 10), mm = parseInt((t.time || "").slice(3, 5), 10) || 0;
    if (diff === 0 && !isNaN(hh) && now.getHours() > hh) return; // hoje mas a hora já passou
    const key = day.getTime() + (isNaN(hh) ? 0 : hh * 36e5 + mm * 6e4);
    if (!best || key < best.key) best = { t, day, diff, key };
  });
  return best;
};
// Treinos/jogos da equipa que começam nas próximas `horas` horas (recorrentes: a ocorrência de hoje/próxima), do mais próximo para o mais distante.
const eventsWithin = (trainings, teamId, now = new Date(), horas = 48) => {
  const out = [];
  (trainings || []).forEach(t => {
    if (t.teamId !== teamId) return;
    const date = t.type === "recorrente" ? nextOccurrence(t.days, t.time, now) : t.date;
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(date || "");
    if (!m) return;
    const hh = parseInt((t.time || "").slice(0, 2), 10), mm = parseInt((t.time || "").slice(3, 5), 10) || 0;
    const start = new Date(+m[1], +m[2] - 1, +m[3], isNaN(hh) ? 12 : hh, isNaN(hh) ? 0 : mm);
    const ms = start - now;
    if (ms < 0 || ms > horas * 3600000) return;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = new Date(+m[1], +m[2] - 1, +m[3]);
    out.push({ t, day, diff: Math.round((day - today) / 864e5), start });
  });
  return out.sort((a, b) => a.start - b.start);
};
const presenceTitle = ev => {
  const when = ev.diff === 0 ? "hoje" : ev.diff === 1 ? "amanhã" : ev.day.toLocaleDateString("pt-PT", { weekday:"long" });
  return `${ev.t.type === "jogo" ? "Jogo" : "Treino"} ${when}${ev.t.time ? ` · ${ev.t.time}` : ""}`;
};
// Data de um evento para mostrar ("sex 30/10"; o ano só aparece se for diferente do atual). Sempre o dia LOCAL: a data guardada é "AAAA-MM-DD"
// e constrói-se com new Date(ano, mês, dia), nunca com new Date("AAAA-MM-DD") (que é UTC).
const parseEventDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const eventDayMonth = (day, now = new Date()) => day instanceof Date && !isNaN(day) ? `${String(day.getDate()).padStart(2, "0")}/${String(day.getMonth() + 1).padStart(2, "0")}${day.getFullYear() !== now.getFullYear() ? `/${day.getFullYear()}` : ""}` : "";
const eventDateShort = (day, now = new Date()) => day instanceof Date && !isNaN(day) ? `${DAYS_PT[day.getDay()].toLowerCase()} ${eventDayMonth(day, now)}` : "";
const fcText = f => f ? ` · ${f.emoji} ${f.temp}°` : "";
const FC_TTL = 60 * 60 * 1000;
const fcCache = {}; // chave da equipa → { at, hourly, promise } — partilhada entre separadores
// País (nome em PT/EN/DE ou código) → ISO 3166-1 alpha-2; tolerante a maiúsculas e acentos.
const normCountry = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const COUNTRY_ISO = {};
[["PT","portugal"],["CH","suica","switzerland","schweiz","suisse","svizzera"],["ES","espanha","spain","espana"],
 ["FR","franca","france","frankreich"],["DE","alemanha","germany","deutschland"],["IT","italia","italy","italien"],
 ["BR","brasil","brazil"],["AO","angola"],["MZ","mocambique","mozambique"],["CV","cabo verde","cape verde"],
 ["GB","reino unido","united kingdom","uk","gb","great britain"],["NL","holanda","paises baixos","netherlands","niederlande"],
 ["BE","belgica","belgium","belgien"],["LU","luxemburgo","luxembourg"],["AT","austria","osterreich"],["LI","liechtenstein"]
].forEach(([iso, ...names]) => { COUNTRY_ISO[iso.toLowerCase()] = iso; names.forEach(n => { COUNTRY_ISO[n] = iso; }); });
const countryISO = c => COUNTRY_ISO[normCountry(c)] || "";
const fetchHourly = (city, country) => {
  const base = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt`;
  const iso = countryISO(country);
  const geocode = iso
    ? fetch(`${base}&countryCode=${iso}`).then(r => r.json()).catch(() => null)
        .then(g => (g && g.results && g.results[0]) ? g : fetch(base).then(r => r.json()))
    : fetch(base).then(r => r.json());
  return geocode
    .then(g => {
      const p = g && g.results && g.results[0];
      if (!p) return null;
      return fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&hourly=temperature_2m,weather_code&timezone=auto&forecast_days=7`)
        .then(r => r.json())
        .then(w => {
          const h = w && w.hourly;
          if (!h || !h.time) return null;
          const m = {};
          h.time.forEach((k, i) => { m[k] = { temp: h.temperature_2m[i], code: h.weather_code[i] }; });
          return m;
        });
    });
};
// UMA geocodificação + UMA previsão por equipa, no máximo de hora a hora. Falha sempre em silêncio.
const useForecast = (team, trainings) => {
  const city = ((team && team.city) || "").trim();
  const key = city ? `${team.id}|${city}|${team.country || ""}` : "";
  const [hourly, setHourly] = useState(null);
  useEffect(() => {
    if (!key) { setHourly(null); return; }
    let alive = true;
    let c = fcCache[key];
    if (c && !c.promise && Date.now() - c.at < FC_TTL) { setHourly(c.hourly); return; }
    if (!c || !c.promise) {
      const p = Promise.resolve().then(() => fetchHourly(city, team.country)).catch(() => null);
      c = fcCache[key] = { at: Date.now(), hourly: null, promise: p };
      p.then(m => { fcCache[key] = { at: Date.now(), hourly: m, promise: null }; });
    }
    setHourly(null); // cidade/país mudaram: não mostrar a previsão do sítio antigo
    c.promise.then(m => { if (alive) setHourly(m); }).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  try { return matchForecast(hourly, trainings); } catch (e) { return {}; }
};

const cardCount = (cards, teamId, memberId) => {
  const mine = cards.filter(c => c.teamId===teamId && String(c.memberId)===String(memberId));
  return {
    yellows: mine.filter(c => c.kind==='amarelo' && !c.consumed).length,
    yellowsTotal: mine.filter(c => c.kind==='amarelo').length,
    reds: mine.filter(c => c.kind==='vermelho').length,
    all: mine,
  };
};
// 0-2 normal · 3 atenção · 4 EM RISCO · >=5 SUSPENSO
const cardStatus = y => y>=5 ? {label:"SUSPENSO", color:"#B00020"}
                   : y===4 ? {label:"PRÓXIMO SUSPENDE", color:T.brand}
                   : y===3 ? {label:"Atenção", color:T.yellow}
                   : null;
const age = d => d ? Math.floor((new Date() - new Date(d)) / (365.25*24*3600*1000)) : null;

// ícone de uma multa/tipo: o emoji, ou (caso especial) a imagem local da app (icon-192.png, em cache do service worker); mesmo tamanho, cantos arredondados, sem deformar
const FineIcon = ({ icon, size = 24, style }) => icon === MULTEAM_ICON
  ? <img src="icon-192.png" alt="Multeam" draggable={false} width={Math.round(size*1.1)} height={Math.round(size*1.1)} style={{ width:Math.round(size*1.1), height:Math.round(size*1.1), borderRadius:Math.round(size*0.28), objectFit:"cover", verticalAlign:"middle", flexShrink:0, ...style }} />
  : <span style={{ fontSize:size, ...style }}>{icon}</span>;
// ── FOTO AMPLIADA (lightbox): um único componente partilhado por todos os avatares com foto ──
// LB.n: lightbox aberto; LB.guard: popstate provocado por nós (o botão "atrás" do modo leitura não deve reagir a eles)
const LB = { n:0, guard:0 };
const PhotoLightbox = ({ src, name, onClose }) => {
  const closeRef = React.useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    LB.n++;
    let byPop = false, pushed = false;
    try { window.history.pushState({ multeamLB:true }, "", window.location.href); pushed = true; } catch(e) {}
    const onPop = () => { byPop = true; closeRef.current(); };
    const onKey = e => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      setTimeout(() => { LB.n = Math.max(0, LB.n - 1); }, 0);
      if (pushed && !byPop) { LB.guard++; try { window.history.back(); } catch(e) { LB.guard--; } } // consome a entrada de histórico
    };
  }, []);
  const stop = e => e.stopPropagation();
  const node = (
    <div role="dialog" aria-label={`Foto de ${name || "jogador"}`} data-photo-lightbox onClick={e => { e.stopPropagation(); closeRef.current(); }} onMouseDown={stop} onTouchStart={stop}
      style={{ position:"fixed", inset:0, zIndex:10000, background:"rgba(0,0,0,0.94)", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"16px", boxSizing:"border-box" }}>
      <button aria-label="Fechar foto" onClick={e => { e.stopPropagation(); closeRef.current(); }} style={{ position:"absolute", top:12, right:12, width:48, height:48, borderRadius:24, border:"2px solid #fff", background:"#000", color:"#fff", fontSize:22, fontWeight:800, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"inherit" }}>✕</button>
      <img src={src} alt={name || ""} onClick={stop} style={{ maxWidth:"92vw", maxHeight:"72vh", objectFit:"contain", borderRadius:12, boxShadow:"0 8px 40px rgba(0,0,0,0.6)" }} />
      {name && <p style={{ margin:"16px 0 0", color:"#fff", fontSize:20, fontWeight:900, textAlign:"center", maxWidth:"92vw", overflowWrap:"anywhere" }}>{name}</p>}
    </div>
  );
  return (typeof ReactDOM !== "undefined" && ReactDOM.createPortal) ? ReactDOM.createPortal(node, document.body) : node;
};
// foto do jogador: tocar abre a foto ampliada (sem abrir/fechar o cartão onde está); sem foto, quem a usa mostra só iniciais
// onTapGesture (opcional): em vez de abrir logo, entrega a função "abrir" a quem decide quando (ex.: gesto dos 3 toques do super admin em Geral)
const ZoomPhoto = ({ src, name, style, onTapGesture }) => {
  const [open, setOpen] = useState(false);
  return (<>
    <img src={src} alt={name || ""} onClick={e => { e.stopPropagation(); if (onTapGesture) onTapGesture(() => setOpen(true)); else setOpen(true); }} style={{ ...style, cursor:"zoom-in" }} />
    {open && <PhotoLightbox src={src} name={name} onClose={() => setOpen(false)} />}
  </>);
};
// texto escuro sobre fundos claros (ex.: medalhas prata/ouro), branco nos restantes
const readableOn = c => { const m = /^#([0-9a-f]{6})$/i.exec(String(c || "")); if (!m) return "#fff"; const v = [0,2,4].map(i => { const x = parseInt(m[1].slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; return (1.05 / (L + 0.05)) >= 4.5 ? "#fff" : "#1a1a1f"; };
const Avatar = ({ initials, color = T.navy, size = 38, photo, name, onTapGesture }) => (
  photo
    ? <div style={{ width:size, height:size, borderRadius:size/2, overflow:"hidden", flexShrink:0 }}><ZoomPhoto src={photo} name={name} onTapGesture={onTapGesture} style={{ width:"100%", height:"100%", objectFit:"cover" }} /></div>
    : <div style={{ width:size, height:size, borderRadius:size/2, background:color, display:"flex", alignItems:"center", justifyContent:"center", color:readableOn(color), fontWeight:800, fontSize:size*0.33, flexShrink:0, letterSpacing:-0.5 }}>{initials}</div>
);
// ── MOEDA: os montantes aparecem na moeda da equipa ("3.00 €", "27.00 CHF"), sempre com 2 casas; o código sai do texto guardado ("EUR (€)", "CHF (Fr.)" ou "CHF")
const curCode = v => { const m = /^\s*([A-Za-z]{3})(?![A-Za-z])/.exec(String(v == null ? "" : v)); return m ? m[1].toUpperCase() : ""; };
const teamCur = t => curCode(t && t.currency) || "EUR"; // equipa antiga sem moeda guardada continua em €
const curSym = code => code === "EUR" ? "€" : code;
const fmtMoney = (n, code) => { const v = Number(n); const s = (isFinite(v) ? v : 0).toFixed(2); return code ? `${s} ${curSym(code)}` : s; };
const MoneyCtx = React.createContext("EUR");
const useMoney = () => { const c = React.useContext(MoneyCtx); const f = n => fmtMoney(n, c); f.sym = curSym(c); return f; };

const Badge = ({ label, color }) => (
  <span style={{ display:"inline-block", padding:"3px 8px", borderRadius:6, background:`${color}22`, color, fontSize:11, fontWeight:700 }}>{label}</span>
);

// Professional role badges with SVG icons
const ShieldIcon = ({ size=12, color="#fff" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/>
  </svg>
);
const PersonIcon = ({ size=12, color="#fff" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
  </svg>
);

const RoleBadge = ({ role, teamColor, size="sm", sport }) => {
  const isAdmin = role === "admin";
  const bg = isAdmin ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.1)";
  const border = isAdmin ? "1px solid rgba(255,255,255,0.35)" : "1px solid rgba(255,255,255,0.15)";
  const p = size === "lg" ? "5px 12px" : "3px 8px";
  const fs = size === "lg" ? 13 : 11;
  return (
    <div style={{ display:"inline-flex", alignItems:"center", gap:4, background:bg, border, borderRadius:7, padding:p }}>
      {isAdmin ? <ShieldIcon size={fs} color="#fff" /> : <PersonIcon size={fs} color="rgba(255,255,255,0.7)" />}
      <span style={{ color:isAdmin?"#fff":"rgba(255,255,255,0.75)", fontSize:fs, fontWeight:700, letterSpacing:0.3 }}>
        {isAdmin ? "Admin" : roleWord(sport)}
      </span>
    </div>
  );
};

// Standalone admin badge for headers (dark background version)
const AdminHeaderBadge = ({ teamColor }) => (
  <div style={{ display:"inline-flex", alignItems:"center", gap:5, background:"rgba(255,255,255,0.15)", border:"1px solid rgba(255,255,255,0.3)", borderRadius:8, padding:"4px 10px", backdropFilter:"blur(4px)", marginTop:2 }}>
    <ShieldIcon size={12} color="#fff" />
    <span style={{ color:"#fff", fontSize:12, fontWeight:700, letterSpacing:0.5 }}>Admin</span>
  </div>
);

// Role badge on light background (for lists/cards)
const RoleBadgeLight = ({ role, sport }) => {
  const cfg = {
    admin:     { label:"Admin",     color:"#1D3557" },
    treinador: { label:"Treinador", color:"#2E7D32" },
    diretor:   { label:"Diretor",   color:"#7B1FA2" },
    player:    { label:roleWord(sport), color:"#6B6B72" },
  };
  const c = cfg[role]||cfg.player;
  return (
    <div style={{ display:"inline-flex", alignItems:"center", gap:4, background:`${c.color}12`, border:`1px solid ${c.color}30`, borderRadius:6, padding:"3px 8px" }}>
      <span style={{ color:c.color, fontSize:11, fontWeight:700 }}>{c.label}</span>
    </div>
  );
};
const Chip = ({ active, color, onClick, children }) => (
  <button onClick={onClick} style={{ padding:"7px 14px", minHeight:44, borderRadius:20, border:"none", cursor:"pointer", background:active ? color : T.card, color:active ? "#fff" : T.sub, fontWeight:600, fontSize:13, fontFamily:"inherit" }}>{children}</button>
);
// ── Realce ao passar o rato (PC) nos cartões e linhas clicáveis das listas ──
// Classe .mt-hover. Só em ecrãs com rato (hover: hover + pointer: fine): telemóveis e ecrãs tácteis ficam como estão. É só um contorno por dentro (outline com offset negativo)
// e uma sombra subtil: não muda o tamanho, a posição nem o conteúdo, e não mexe no foco por teclado. Transição curta; sem animação com prefers-reduced-motion.
// Regras genéricas para tudo o que é clicável (botões, separadores, ligações e cartões com cursor:pointer): só contorno (outline) e uma banda interior clara (box-shadow inset),
// que se vê tanto em fundos claros como escuros. Sem filter, transform nem opacity (criariam contexto de empilhamento e partiriam folhas position:fixed dentro de cartões clicáveis).
// Fora: inputs, textarea, select, desativados, os que já têm .mt-hover e o foco por teclado (:focus-visible mantém o anel do navegador). Fundos de janelas (cursor por defeito) não casam.
const HOVER_ALVOS = ['button', '[role="button"]', '[role="tab"]', 'a[href]', 'summary', '[style*="cursor: pointer"]']
  .map(a => `${a}:not(:disabled):not([aria-disabled="true"]):not(.mt-hover):not(input):not(textarea):not(select)`);
const HOVER_BASE = HOVER_ALVOS.map(a => `${a}:not(:focus-visible)`).join(",\n  ");
const HOVER_ON = HOVER_ALVOS.map(a => `${a}:hover:not(:focus-visible)`).join(",\n  ");
const HOVER_CSS = `@media (hover: hover) and (pointer: fine) {
  .mt-hover { transition: outline-color 150ms ease, filter 150ms ease; outline: 2px solid transparent; outline-offset: -2px; }
  .mt-hover:hover { outline-color: ${T.navy}66; filter: drop-shadow(0 2px 6px rgba(20, 33, 61, 0.16)); }
  ${HOVER_BASE} { transition: outline-color 150ms ease, box-shadow 150ms ease; outline: 2px solid transparent; outline-offset: -2px; }
  ${HOVER_ON} { outline-color: ${T.navy}66; box-shadow: inset 0 0 0 4px rgba(255, 255, 255, 0.45); }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: reduce) { .mt-hover { transition: none; } }
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: reduce) { ${HOVER_BASE} { transition: none; } }`;
// Largura da coluna principal: uma só variável CSS (--mt-w) que segue a janela (media query; sem JS, sem recarregar): 480 px até 480 px de janela (telemóvel: nada muda) e,
// acima de 480 px, a largura da janela com máximo de 960 px (a partir de 1100 px: máximo de 1280 px e o Início em duas colunas, em CSS multi-coluna: a ordem é a mesma, só flui da coluna da esquerda para a da direita) (min(100vw, 960px): em vw, para o cálculo do botão + flutuante, calc((100vw - var(--mt-w)) / 2 + 20px)).
// Usada pelo contentor, pela barra de baixo, pelo aviso "A atualizar…", pelas folhas e pelos ecrãs "Ver mais"/certificado.
const LARGURA_CSS = `:root { --mt-w: 480px; }
@media (min-width: 481px) { :root { --mt-w: min(100vw, 960px); } }
@media (min-width: 1100px) { :root { --mt-w: min(100vw, 1280px); } }
@media (min-width: 1100px) { .mt-inicio { column-count: 2; column-gap: 16px; } .mt-inicio > * { break-inside: avoid; } }`;
if (typeof document !== "undefined") {
  try {
    if (!document.getElementById("mt-largura-css")) { const st = document.createElement("style"); st.id = "mt-largura-css"; st.textContent = LARGURA_CSS; document.head.appendChild(st); }
  } catch (e) { /* sem DOM completo: o fallback 480px de var(--mt-w, 480px) mantém o layout de sempre */ }
}
if (typeof document !== "undefined") {
  try {
    if (!document.getElementById("mt-hover-css")) { const st = document.createElement("style"); st.id = "mt-hover-css"; st.textContent = HOVER_CSS; document.head.appendChild(st); }
  } catch (e) { /* sem DOM completo: nada a fazer */ }
}

const Sec = ({ label }) => (
  <p style={{ margin:"18px 0 8px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:1 }}>{label}</p>
);

// ── LISTAS LONGAS: minimizar + filtro ─────────────────────────────────────────────────────
// Regra: só os primeiros itens à vista e "Ver todos (N)" / "Mostrar menos" a um toque; a partir de 8 itens aparece a pesquisa por nome (e chips simples, se houver).
// Nada é removido nem fica escondido para sempre. Ao mudar resetKey (ex.: trocar de equipa) volta ao estado por defeito.
const minNorm = x => String(x == null ? "" : x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const MinList = ({ itens, renderItem, vis = 5, limiar = 8, filtrar, chips, placeholder = "Pesquisar por nome…", resetKey, dataId, vazio = "Sem resultados", forcarTodos = false }) => {
  const [q, setQ] = React.useState("");
  const [chip, setChip] = React.useState("todos");
  const [todas, setTodas] = React.useState(false);
  React.useEffect(() => { setQ(""); setChip("todos"); setTodas(false); }, [resetKey]);
  const lst = Array.isArray(itens) ? itens : [];
  const comFiltro = !!filtrar && lst.length >= limiar;
  const nq = comFiltro ? minNorm(q) : "";
  const cAtivo = comFiltro && chips ? chips.find(c => c.id === chip) : null;
  let lista = lst;
  if (nq) lista = lista.filter(x => filtrar(x, nq));
  if (cAtivo) lista = lista.filter(cAtivo.test);
  const filtrando = !!nq || !!cAtivo;
  const aMostrar = (todas || filtrando || forcarTodos) ? lista : lista.slice(0, vis);
  const btn = { width:"100%", minHeight:44, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:12, padding:"0 12px", fontSize:14, fontWeight:700, color:T.navy, cursor:"pointer", fontFamily:"inherit", marginBottom:8 };
  return (
    <div data-minlist={dataId || "lista"}>
      {comFiltro && (
        <div style={{ marginBottom:8 }}>
          <input data-minlist-q type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder}
            style={{ width:"100%", boxSizing:"border-box", minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, fontSize:15, fontFamily:"inherit", outline:"none" }} />
          {chips && chips.length > 0 && (
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginTop:6 }}>
              {[{ id:"todos", label:"Todos" }, ...chips].map(c => (
                <button type="button" key={c.id} data-minlist-chip={c.id} aria-pressed={chip === c.id} onClick={() => setChip(c.id)}
                  style={{ minHeight:44, padding:"0 14px", borderRadius:22, border:`1.5px solid ${chip === c.id ? T.navy : T.border}`, background:chip === c.id ? T.navy : T.card, color:chip === c.id ? "#fff" : T.navy, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{c.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {lista.length === 0 && lst.length > 0 && (
        <div data-minlist-vazio style={{ textAlign:"center", padding:"10px 0 14px", color:T.sub, fontSize:14 }}>
          <p style={{ margin:"0 0 6px" }}>{vazio}</p>
          <button type="button" data-minlist-limpar onClick={() => { setQ(""); setChip("todos"); }} style={{ ...btn, width:"auto", padding:"0 18px", marginBottom:0 }}>Limpar filtro</button>
        </div>
      )}
      {aMostrar.map((x, i) => renderItem(x, i))}
      {!filtrando && !forcarTodos && lista.length > vis && (
        <button type="button" data-minlist-mais aria-expanded={todas} onClick={() => setTodas(v => !v)} style={btn}>{todas ? "Mostrar menos" : `Ver todos (${lista.length})`}</button>
      )}
    </div>
  );
};
// Secção longa com cabeçalho que minimiza/expande (com contador); fechada por defeito quando tem mais de 8 itens.
const MinSec = ({ titulo, n, limiar = 8, resetKey, dataId, children }) => {
  const [ov, setOv] = React.useState(null);
  React.useEffect(() => { setOv(null); }, [resetKey]);
  const aberto = ov === null ? n <= limiar : ov;
  return (
    <div data-minsec={dataId || titulo}>
      <button type="button" aria-expanded={aberto} onClick={() => setOv(!aberto)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, background:"transparent", border:"none", cursor:"pointer", padding:"8px 0", fontFamily:"inherit" }}>
        <span style={{ fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:1 }}>{titulo} ({n})</span>
        <span aria-hidden="true" style={{ fontSize:14, color:T.sub }}>{aberto ? "▼" : "▶"}</span>
      </button>
      {aberto && children}
    </div>
  );
};

// ── SHARED BOTTOM SHEET ───────────────────────────────────────
const Sheet = ({ onClose, title, children }) => (
  <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", display:"flex", alignItems:"flex-end", zIndex:200 }}
    onClick={e => e.target === e.currentTarget && onClose()}>
    <div style={{ background:T.card, borderRadius:"22px 22px 0 0", padding:"0 20px 36px", width:"100%", boxSizing:"border-box", maxHeight:"85vh", overflowY:"auto", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      <div style={{ width:36, height:4, borderRadius:2, background:T.border, margin:"12px auto 20px" }} />
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:22 }}>
        <h3 style={{ margin:0, fontSize:20, fontWeight:800 }}>{title}</h3>
        <button aria-label="Fechar" onClick={onClose} style={{ background:T.bg, border:"none", borderRadius:10, width:44, height:44, fontSize:20, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
      </div>
      {children}
    </div>
  </div>
);
const FL = ({ children }) => <p style={{ margin:"0 0 6px", fontWeight:700, fontSize:12, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>{children}</p>;
const FI = ({ style, ...props }) => <input style={{ width:"100%", padding:"12px 14px", borderRadius:12, border:`1.5px solid ${T.border}`, fontSize:15, background:T.inputBg, boxSizing:"border-box", outline:"none", fontFamily:"inherit", marginBottom:14, ...style }} {...props} />;
const FSel = ({ value, onChange, children }) => (
  <select value={value} onChange={onChange} style={{ width:"100%", padding:"12px 14px", borderRadius:12, border:`1.5px solid ${T.border}`, fontSize:15, background:T.inputBg, boxSizing:"border-box", outline:"none", fontFamily:"inherit", marginBottom:14 }}>
    {children}
  </select>
);
const PrimaryBtn = ({ onClick, disabled, color = T.brand, children }) => (
  <button onClick={onClick} disabled={disabled} style={{ width:"100%", padding:"15px", borderRadius:14, border:"none", background:disabled ? T.border : color, color:"#fff", fontSize:16, fontWeight:800, cursor:disabled ? "default" : "pointer", fontFamily:"inherit", marginTop:4 }}>
    {children}
  </button>
);

// Seletor da tática (só mostrado a admins). emptyLabel = texto da opção "sem valor" ("Por definir" na equipa; "Da equipa (…)" nos eventos).
const TacticField = ({ sport, value, onChange, emptyLabel, color }) => {
  const list = tacticList(sport);
  const v = value || "";
  const [other, setOther] = useState(() => !!v && !!list && !list.includes(v));
  const showText = !list || other;
  const selVal = !list ? "" : other ? TACTIC_OTHER : (list.includes(v) ? v : "");
  return (
    <div data-tactic-field>
      <FL>Tática</FL>
      {list && (
        <FSel value={selVal} onChange={e=>{ const x = e.target.value; if (x === TACTIC_OTHER) { setOther(true); onChange(""); } else { setOther(false); onChange(x); } }}>
          <option value="">{emptyLabel}</option>
          {list.map(x=><option key={x} value={x}>{x}</option>)}
          <option value={TACTIC_OTHER}>Outra (escrever)</option>
        </FSel>
      )}
      {showText && <FI value={v} maxLength={TACTIC_MAX} onChange={e=>onChange(e.target.value)} placeholder={list ? "Escreve a tática" : `Opcional (${emptyLabel})`} data-tactic-input style={{ borderColor:color }} />}
    </div>
  );
};
// Valor da tática em destaque (letra grande, negrito)
const TacticBig = ({ tactic }) => {
  const n = String(tactic||"").length;
  return tactic
    ? <p data-tactic-value style={{ margin:0, fontSize:n<=8?32:n<=14?24:20, fontWeight:900, lineHeight:1.15, overflowWrap:"anywhere" }}>{tactic}</p>
    : <p data-tactic-value style={{ margin:0, fontSize:15, color:T.sub, fontWeight:600 }}>Por definir</p>;
};
const TacticLine = ({ t, team }) => {
  const x = tacticOf(t, team);
  return x ? <p data-tactic-line style={{ margin:"1px 0 0", fontSize:13, color:T.sub }}>🎯 Tática: <b style={{ color:T.text, fontWeight:800 }}>{x}</b></p> : null;
};
// Campo da tática nos modais de evento (só admins): "" = usa a da equipa
const EventTactic = ({ team, isAdmin, value, onChange }) => !isAdmin ? null : (
  <TacticField sport={team.sport} value={value} onChange={onChange} color={team.color}
    emptyLabel={`Da equipa (${team.tactic || "por definir"})`} />
);

// ── MODALS ────────────────────────────────────────────────────

// Ícone do tipo de multa: automático pelo nome (aparece ao lado do nome e muda enquanto se escreve). "Mudar ícone" abre uma grelha por categoria;
// um ícone escolhido à mão fica fixo (custom). custom=null → automático.
const FINE_ICON_CATS = [
  ["Multas", ["🟥","🟨","⏰","❌","⚽","🥅","🏆","😞"]],
  ["Equipamento e balneário", ["👕","🧹","📵","🚐"]],
  ["Comportamento", ["🗣️","😴","🎯","✍️","😤","🤦","🚫","🔇","🤡"]],
  ["Dinheiro", ["💶","💸"]],
  ["Comida e festa", ["🎂","🍽️","🍺","🍕","🍾"]],
  ["Outros", ["⚪","🃏","🎪","🎖️","🤕","💪","🚗","💬"]],
];
const resolveTypeIcon = (name, custom) => custom || iconForFine(name, '');
const FineIconField = ({ name, custom, onCustom }) => {
  const [open, setOpen] = useState(false);
  return (
    <div data-fine-icon-field style={{ marginBottom:10 }}>
      <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
        <span data-fine-icon aria-label="Ícone" style={{ fontSize:32, lineHeight:1, minWidth:40, textAlign:"center", display:"inline-flex", alignItems:"center", justifyContent:"center" }}><FineIcon icon={resolveTypeIcon(name, custom)} size={32} /></span>
        <span style={{ fontSize:12, color:"#5F5F66", flex:1, minWidth:90 }}>{custom ? "Ícone escolhido por ti" : "Ícone automático"}</span>
        <button type="button" onClick={()=>setOpen(o=>!o)} style={{ minHeight:44, minWidth:44, padding:"0 14px", borderRadius:12, border:"1.5px solid #1a1a1f", background:"#fff", color:"#1a1a1f", fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Mudar ícone</button>
      </div>
      {open && (
        <div style={{ marginTop:8 }}>
          {custom && <button type="button" onClick={()=>{ onCustom(null); setOpen(false); }} style={{ minHeight:44, padding:"0 14px", marginBottom:8, borderRadius:12, border:"1.5px solid #1a1a1f", background:"#fff", color:"#1a1a1f", fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>↺ Voltar ao automático</button>}
          {FINE_ICON_CATS.map(([cat, list]) => (
            <div key={cat} style={{ marginBottom:6 }}>
              <p style={{ margin:"0 0 4px", fontSize:11, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>{cat}</p>
              <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                {list.map(e => (
                  <button type="button" key={e} aria-label={`Ícone ${e}`} onClick={()=>{ onCustom(e); setOpen(false); }} style={{ fontSize:22, width:44, height:44, padding:0, borderRadius:10, border:`2px solid ${resolveTypeIcon(name, custom)===e?"#1a1a1f":"#D7D7DE"}`, background:"#fff", cursor:"pointer" }}>{e}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const AddFineModal = ({ team, myUserId, token, onAdd, onClose }) => {
  const money = useMoney();
  const [tm, setTm]   = useState([]);
  const [tft, setTft] = useState([]);
  const [mid, setMid] = useState("");
  const [sft, setSft] = useState(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [profWarn, setProfWarn] = useState(false); // nomes/fotos dos membros não carregaram
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState("");
  const [addingType, setAddingType] = useState(false);
  const [newName, setNewName] = useState(""); const [newAmount, setNewAmount] = useState(""); const [newCustom, setNewCustom] = useState(null);
  const [savingType, setSavingType] = useState(false);

  const [editingFt, setEditingFt] = useState(null);
  const [editName, setEditName] = useState(""); const [editAmount, setEditAmount] = useState(""); const [editCustom, setEditCustom] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const startEdit = (ft, e) => { e.stopPropagation(); setEditingFt(ft); setEditName(ft.name); setEditAmount(String(ft.amount)); setEditCustom(ft.emoji === iconForFine(ft.name, '') ? null : ft.emoji); };

  const saveEdit = async () => {
    if (!editName.trim() || !editAmount) return;
    setSavingEdit(true);
    try {
      const em = resolveTypeIcon(editName.trim(), editCustom);
      needRows(await api.patch(`fine_types?id=eq.${editingFt.id}`, { name: editName.trim(), amount: Number(editAmount), emoji: storableIcon(em) }, token));
      setTft(p => p.map(x => x.id===editingFt.id ? {...x, name:editName.trim(), amount:Number(editAmount), emoji:em} : x));
      if (sft?.id===editingFt.id) setSft(f => ({...f, name:editName.trim(), amount:Number(editAmount), emoji:em}));
      setEditingFt(null);
    } catch(e) { setErr(errPt(e)); }
    setSavingEdit(false);
  };

  const deleteFt = async (ft, e) => {
    e.stopPropagation();
    if (!window.confirm(`Apagar "${ft.name}"?`)) return;
    try {
      await api.del(`fine_types?id=eq.${ft.id}`, token);
      const still = await api.get(`fine_types?id=eq.${ft.id}&select=id`, token);
      if (still.length) throw new Error("sem permissão (o registo continua a existir)");
      setTft(p => p.filter(x => x.id !== ft.id));
      if (sft?.id===ft.id) setSft(null);
    } catch(e) { setErr(errPt(e)); }
  };


  useEffect(() => {
    const H = { 'apikey': SB_KEY, 'Authorization': `Bearer ${token}` };
    if (tick > 0) setLoading(true);
    Promise.all([
      fetch(`${SB_URL}/rest/v1/team_members?team_id=eq.${team.id}&select=*`, { headers: H }).then(r => r.json()),
      fetch(`${SB_URL}/rest/v1/fine_types?team_id=eq.${team.id}&order=amount.asc`, { headers: H, cache: 'no-store' }).then(r => r.json()),
    ]).then(async ([mRaw, ftRaw]) => {
      const uids = (Array.isArray(mRaw) ? mRaw : []).map(m => m.user_id).filter(Boolean);
      let profMap = {};
      let profFailed = false; // a rpc falhou (a leitura direta abaixo é só reserva)
      if (uids.length) {
        try {
          const rpcRes = await fetch(`${SB_URL}/rest/v1/rpc/get_team_profiles`, {
            method:'POST', headers:{...H,'Content-Type':'application/json'},
            body: JSON.stringify({ p_team_id: team.id })
          }).then(r=>{ if (!r.ok) { profFailed = true; return []; } return r.json(); }).catch(()=>{ profFailed = true; return []; });
          (Array.isArray(rpcRes)?rpcRes:[]).forEach(p => { profMap[p.id] = p; });
        } catch(e) { profFailed = true; }
        if (profFailed && !Object.keys(profMap).length) {
          const pr = await fetch(`${SB_URL}/rest/v1/profiles?id=in.(${uids.join(',')})`, { headers: H }).then(r => r.json()).catch(() => null);
          (Array.isArray(pr) ? pr : []).forEach(p => { profMap[p.id] = p; });
        }
      }
      setProfWarn(profFailed && uids.length > 0);
      setTm(sortMembers((Array.isArray(mRaw) ? mRaw : []).map(m => ({
        id: String(m.id), teamId: m.team_id, userId: m.user_id, role: m.role,
        name: profMap[m.user_id]?.name || 'Utilizador',
        phone: '', // painel de super admin: nunca telefones nem aniversários (não se guardam)
        birthday: '',
        position: isFreeSport(team.sport) ? (m.position || '') : (m.position || profMap[m.user_id]?.position || 'Jogador'),
        avatarUrl: profMap[m.user_id]?.avatar_url || null,
        initials: (profMap[m.user_id]?.name||'U').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()
      }))));
      setTft((Array.isArray(ftRaw) ? ftRaw : []).map(ft => ({
        id: String(ft.id), name: ft.name, amount: Number(ft.amount), emoji: iconForFine(ft.name, ft.emoji)
      })));
      setLoading(false);
    }).catch(e => { setErr(errPt(e)); setLoading(false); });
  }, [tick]);

  const saveNewType = async () => {
    if (!newName.trim() || !newAmount) return;
    setSavingType(true);
    try {
      const data = needRows(await api.post('fine_types', { team_id: team.id, name: newName.trim(), amount: Number(newAmount), emoji: storableIcon(resolveTypeIcon(newName.trim(), newCustom)) }, token));
      const ft = Array.isArray(data) ? data[0] : data;
      if (ft?.id) {
        const newFt = { id: String(ft.id), name: ft.name, amount: Number(ft.amount), emoji: iconForFine(ft.name, ft.emoji) };
        setTft(p => [...p, newFt]);
        setSft(newFt);
      }
      setAddingType(false); setNewName(""); setNewAmount(""); setNewCustom(null);
    } catch(e) { setErr(errPt(e)); }
    setSavingType(false);
  };

  const canSubmit = mid && sft;

  const submit = async () => {
    if (!canSubmit) return;
    setErr("");
    try {
      await onAdd({ teamId: team.id, memberId: mid, amount: sft.amount, reason: reason || sft.name, emoji: storableIcon(sft.emoji), paid: false });
      onClose();
    } catch(e) { setErr(errPt(e)); }
  };

  return (
    <Sheet title="🟥 Nova multa" onClose={onClose}>
      {loading ? (
        <p style={{ textAlign:"center", color:T.sub, padding:"20px 0" }}>A carregar...</p>
      ) : (<>
        {profWarn && <LoadWarn id="perfis-multa" onRetry={()=>setTick(t=>t+1)}>{PROFILES_WARN}</LoadWarn>}
        {/* Player selector */}
        <FL>{roleWord(team.sport)} ({tm.length})</FL>
        <FSel value={mid} onChange={e => setMid(e.target.value)}>
          <option value="">{`— Selecionar ${roleWord(team.sport, false, true)} —`}</option>
          {tm.map(m => <option key={m.id} value={m.id}>{m.name}{m.role==='admin'?' (Admin)':''}</option>)}
        </FSel>

        {/* Fine type grid */}
        <FL>Tipo de multa</FL>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:12 }}>
          {tft.map(ft => editingFt?.id===ft.id ? (
            <div key={ft.id} style={{ gridColumn:"1 / -1", background:T.inputBg, borderRadius:14, padding:"14px", border:`1.5px solid ${T.brand}` }}>
              <FineIconField name={editName} custom={editCustom} onCustom={setEditCustom} />
              <FI value={editName} onChange={e=>setEditName(e.target.value)} placeholder="Nome" />
              <FI type="number" value={editAmount} onChange={e=>setEditAmount(e.target.value)} placeholder={`Valor ${money.sym}`} />
              <div style={{ display:"flex", gap:8 }}>
                <PrimaryBtn onClick={saveEdit} disabled={!editName.trim()||!editAmount||savingEdit} color={T.brand}>{savingEdit?"A guardar...":"✓ Guardar"}</PrimaryBtn>
                <button onClick={()=>setEditingFt(null)} style={{ flex:1, padding:"13px", borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", cursor:"pointer", fontFamily:"inherit", fontWeight:700 }}>Cancelar</button>
              </div>
            </div>
          ) : (
            <div key={ft.id} role="button" tabIndex={0} aria-pressed={sft?.id===ft.id} onClick={() => setSft(ft)}
              onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setSft(ft); } }} style={{
              padding:"12px 10px", borderRadius:14, textAlign:"left", position:"relative", boxSizing:"border-box",
              border:`2px solid ${sft?.id===ft.id?T.brand:T.border}`,
              background:sft?.id===ft.id?`${T.brand}12`:T.inputBg,
              cursor:"pointer", fontFamily:"inherit",
              boxShadow: sft?.id===ft.id?`0 2px 10px ${T.brand}30`:"none",
            }}>
              <div style={{ fontSize:26, marginBottom:4 }}><FineIcon icon={ft.emoji} size={26} /></div>
              <p style={{ margin:0, fontWeight:700, fontSize:12, color:sft?.id===ft.id?T.brand:T.text, overflowWrap:"anywhere" }}>{ft.name}</p>
              <p style={{ margin:"2px 0 0", fontWeight:900, fontSize:16, color:sft?.id===ft.id?T.brand:T.navy }}>{money(ft.amount)}</p>
              {/* Editar / Apagar: alvos de 44 px, separados para não tocar no apagar sem querer */}
              <div style={{ display:"flex", gap:16, marginTop:8 }}>
                <button aria-label={`Editar ${ft.name}`} onClick={(e)=>startEdit(ft,e)} style={{ background:"rgba(0,0,0,0.08)", border:`1.5px solid ${T.border}`, borderRadius:10, width:44, height:44, padding:0, fontSize:18, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", boxSizing:"border-box" }}>✏️</button>
                <button aria-label={`Apagar ${ft.name}`} onClick={(e)=>deleteFt(ft,e)} style={{ background:"#FDECEC", border:"1.5px solid #B42318", borderRadius:10, width:44, height:44, padding:0, fontSize:18, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", boxSizing:"border-box" }}><span style={{ filter:"grayscale(1) brightness(0.35)" }}>🗑️</span></button>
              </div>
            </div>
          ))}

          {/* Add new type button */}
          <button onClick={() => setAddingType(true)} style={{
            padding:"14px 12px", borderRadius:14, textAlign:"left",
            border:`2px dashed ${T.border}`, background:"transparent",
            cursor:"pointer", fontFamily:"inherit"
          }}>
            <div style={{ fontSize:28, marginBottom:4 }}>➕</div>
            <p style={{ margin:0, fontWeight:700, fontSize:13, color:T.sub }}>Nova</p>
            <p style={{ margin:"2px 0 0", fontWeight:700, fontSize:13, color:T.sub }}>multa</p>
          </button>
        </div>

        {/* Inline new type creator */}
        {addingType && (
          <div style={{ background:T.inputBg, borderRadius:14, padding:"14px", marginBottom:12, border:`1.5px solid ${T.border}` }}>
            <p style={{ margin:"0 0 10px", fontWeight:700, fontSize:13 }}>➕ Novo tipo de multa</p>
            <FineIconField name={newName} custom={newCustom} onCustom={setNewCustom} />
            <FI value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Nome (ex: Cartão azul)" />
            <FI type="number" value={newAmount} onChange={e=>setNewAmount(e.target.value)} placeholder={`Valor em ${money.sym} (ex: 10)`} />
            <div style={{ display:"flex", gap:8 }}>
              <PrimaryBtn onClick={saveNewType} disabled={!newName.trim()||!newAmount||savingType} color={team.color}>
                {savingType ? "A guardar..." : "✓ Criar"}
              </PrimaryBtn>
              <button onClick={()=>setAddingType(false)} style={{ flex:1, padding:"15px", borderRadius:14, border:`1.5px solid ${T.border}`, background:"transparent", cursor:"pointer", fontFamily:"inherit", fontWeight:700, fontSize:14 }}>Cancelar</button>
            </div>
          </div>
        )}

        {/* Selected summary */}
        {sft && (
          <div style={{ background:`${T.brand}10`, border:`1.5px solid ${T.brand}30`, borderRadius:12, padding:"10px 14px", marginBottom:12, display:"flex", alignItems:"center", gap:10 }}>
            <FineIcon icon={sft.emoji} size={24} />
            <div style={{ flex:1 }}>
              <p style={{ margin:0, fontWeight:700, fontSize:14 }}>{sft.name}</p>
              <p style={{ margin:0, fontSize:12, color:T.sub }}>Valor: <strong style={{ color:T.brand }}>{money(sft.amount)}</strong></p>
            </div>
            <button aria-label="Limpar tipo escolhido" onClick={()=>setSft(null)} style={{ minWidth:44, minHeight:44, background:"none", border:"none", fontSize:18, cursor:"pointer", color:T.sub }}>✕</button>
          </div>
        )}

        <FL>Motivo (opcional)</FL>
        <FI type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder={sft ? sft.name : "Descreve o motivo..."} />
        {err && <p style={{ color:"#C00", fontSize:13, margin:"0 0 10px", background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
        <PrimaryBtn onClick={submit} disabled={!canSubmit} color={T.brand}>
          {canSubmit ? `🟥 Atribuir ${money(sft.amount)} a ${tm.find(m=>m.id===mid)?.name||roleWord(team.sport, false, true)}` : (!mid ? `← Seleciona um ${roleWord(team.sport, false, true)}` : "← Seleciona o tipo")}
        </PrimaryBtn>
      </>)}
    </Sheet>
  );
};

const EditFineModal = ({ fine, onSave, onClose }) => {
  const money = useMoney();
  const EMOJIS = ["🟥","🟨","⏰","👕","🏃","🚫","❌","💸","🤦","📵","🤕","😤","🍺","🎂","🍕","🚗","📱","🎯","🔇","💤","🎪","🤡","🍾","🃏","🏆","🎖️"];
  const [emoji, setEmoji] = useState(storableIcon(fine.emoji || "🟥"));
  const [reason, setReason] = useState(fine.reason || "");
  const [amount, setAmount] = useState(String(fine.amount));
  const [saving, setSaving] = useState(false);
  const ok = reason.trim() && amount && Number(amount) > 0;
  const save = async () => {
    if (!ok) return;
    setSaving(true);
    await onSave(fine.id, { emoji, reason: reason.trim(), amount: Number(amount) });
    setSaving(false);
    onClose();
  };
  return (
    <Sheet title="✏️ Editar multa" onClose={onClose}>
      <FL>Emoji</FL>
      <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        {EMOJIS.map(e => (
          <button key={e} onClick={() => setEmoji(e)} style={{ width:40, height:40, borderRadius:10, border:`2px solid ${emoji===e?T.brand:T.border}`, background:emoji===e?`${T.brand}18`:"transparent", fontSize:22, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>{e}</button>
        ))}
      </div>
      <FL>Motivo</FL>
      <FI type="text" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Motivo da multa..." />
      <FL>Valor ({money.sym})</FL>
      <FI type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0" />
      <PrimaryBtn onClick={save} disabled={!ok||saving} color={T.brand}>{saving?"A guardar...":"Guardar alterações"}</PrimaryBtn>
    </Sheet>
  );
};

const LogSessionModal = ({ training, existingDates, onLog, onClose }) => {
  // Calculate last 6 real occurrences based on training days
  const getLastOccurrences = () => {
    const now = new Date();
    const results = [];
    for (let i = 1; i <= 42 && results.length < 6; i++) {
      // dia civil local (ano, mês, dia): converter para ISO/UTC dá a data errada perto da meia-noite
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      if ((training.days||[]).includes(d.getDay())) results.push(localDateStr(d));
    }
    return results;
  };
  const occurrences = getLastOccurrences();
  const fmtOcc = d => {
    const dt = new Date(d+"T00:00:00");
    return dt.toLocaleDateString("pt-PT",{weekday:"short",day:"numeric",month:"short"});
  };
  return (
    <Sheet title="📋 Registar sessão" onClose={onClose}>
      <p style={{ margin:"0 0 14px", fontSize:14, color:T.sub }}>Seleciona a data da sessão a registar:</p>
      {occurrences.length === 0 && <p style={{ color:T.sub, textAlign:"center" }}>Sem sessões anteriores encontradas.</p>}
      {occurrences.map(d => {
        const already = existingDates.includes(d);
        return (
          <button key={d} onClick={() => { if(!already) { onLog(d); onClose(); } }} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", padding:"13px 14px", borderRadius:12, border:`1.5px solid ${already?T.border:T.green}`, background:already?"transparent":`${T.green}10`, marginBottom:8, cursor:already?"default":"pointer", fontFamily:"inherit", opacity:already?0.5:1 }}>
            <span style={{ fontWeight:700, fontSize:15, color:already?T.sub:T.text }}>{fmtOcc(d)}</span>
            {already ? <span style={{ fontSize:12, color:T.sub }}>✓ já registado</span> : <span style={{ fontSize:12, color:T.green, fontWeight:700 }}>Registar →</span>}
          </button>
        );
      })}
    </Sheet>
  );
};

// Nova despesa; com `expense` (e onSave) edita a despesa: só fecha depois de a escrita ser confirmada
const AddExpenseModal = ({ team, onAdd, onClose, expense, onSave }) => {
  const money = useMoney();
  const editing = !!expense;
  const [desc, setDesc] = useState(editing ? expense.description : ""); const [amount, setAmount] = useState(editing ? String(Math.abs(expense.amount)) : "");
  const [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const val = Number(amount);
  const valid = amount !== "" && Number.isFinite(val) && val > 0;
  const ok = desc.trim() !== "" && valid;
  const submit = async () => {
    if (!ok || lock.current) return;
    if (!editing) { onAdd({ teamId:team.id, description:desc.trim(), amount:Math.abs(val), date:todayLocal() }); onClose(); return; }
    lock.current = true; setBusy(true);
    let done = false;
    try { done = await onSave(expense.id, { description:desc.trim(), amount:val }); }
    finally { lock.current = false; setBusy(false); }
    if (done) onClose();
  };
  return (
    <Sheet title={editing ? "✏️ Editar despesa" : "💸 Nova despesa"} onClose={busy ? ()=>{} : onClose}>
      <FL>Descrição</FL><FI type="text" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Ex: Jantar de equipa..." />
      <FL>Valor ({money.sym})</FL><FI type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" />
      {amount !== "" && !valid && <p style={{ color:T.brand, fontSize:13, fontWeight:700, margin:"-6px 0 10px" }}>O valor tem de ser maior que zero.</p>}
      <PrimaryBtn onClick={submit} disabled={!ok || busy} color={T.navy}>{busy ? "A guardar…" : editing ? "Guardar" : "Registar despesa"}</PrimaryBtn>
    </Sheet>
  );
};

// ── TYPE PICKER ───────────────────────────────────────────────
const TrainingTypePicker = ({ team, onSelect, onClose }) => (
  <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", display:"flex", alignItems:"flex-end", zIndex:200 }}
    onClick={e => e.target===e.currentTarget && onClose()}>
    <div style={{ background:T.card, borderRadius:"22px 22px 0 0", padding:"0 20px 36px", width:"100%", boxSizing:"border-box", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      <div style={{ width:36, height:4, borderRadius:2, background:T.border, margin:"12px auto 20px" }} />
      <p style={{ margin:"0 0 16px", fontWeight:800, fontSize:18 }}>Que tipo de evento?</p>
      {[
        { type:"recorrente", icon:"🔄", label:"Treino recorrente", sub:"Repete-se todas as semanas" },
        { type:"treino",     icon:"📅", label:"Treino único",      sub:"Sessão numa data específica" },
        { type:"jogo",       icon:"⚽", label:"Criar jogo",        sub:"Partida com convocatória" },
      ].map(item => (
        <button key={item.type} onClick={() => { onClose(); onSelect(item.type); }} style={{
          display:"flex", alignItems:"center", gap:14, width:"100%", padding:"16px 14px",
          borderRadius:14, border:`1.5px solid ${T.border}`, background:T.inputBg,
          cursor:"pointer", marginBottom:10, textAlign:"left", fontFamily:"inherit",
        }}>
          <div style={{ width:48, height:48, borderRadius:12, background:`${team.color}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24, flexShrink:0 }}>{item.icon}</div>
          <div>
            <p style={{ margin:0, fontWeight:800, fontSize:16 }}>{item.label}</p>
            <p style={{ margin:0, fontSize:13, color:T.sub }}>{item.sub}</p>
          </div>
          <span style={{ marginLeft:"auto", color:T.sub, fontSize:18 }}>›</span>
        </button>
      ))}
    </div>
  </div>
);

// ── TREINO ÚNICO ──────────────────────────────────────────────
const AddSingleTrainingModal = ({ isAdmin, team, onAdd, onClose }) => {
  const [date, setDate] = useState(""); const [time, setTime] = useState("19:30"); const [loc, setLoc] = useState(""); const [notes, setNotes] = useState(""); const [tactic, setTactic] = useState(""); const [err, setErr] = useState("");
  const ok = date && time && normPlace(loc);
  return (
    <Sheet title="📅 Treino único" onClose={onClose}>
      <FL>Data</FL><FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Principal, Selzach" />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Objetivos do treino..." />
      {err && <p style={{ color:"#C00", fontSize:13, margin:"0 0 10px", background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); try { await onAdd({ teamId:team.id, type:"treino", recurring:false, date, time, location:normPlace(loc), notes, ...(isAdmin && normTactic(tactic) ? { tactic:normTactic(tactic) } : {}) }); onClose(); } catch(e){ setErr(errPt(e)); } }} disabled={!ok} color={team.color}>Agendar treino</PrimaryBtn>
    </Sheet>
  );
};

// ── TREINO RECORRENTE ─────────────────────────────────────────
const AddRecurringModal = ({ isAdmin, team, onAdd, onClose }) => {
  const [days, setDays] = useState([]); const [time, setTime] = useState("19:30"); const [loc, setLoc] = useState(""); const [notes, setNotes] = useState(""); const [tactic, setTactic] = useState(""); const [err, setErr] = useState("");
  const ok = days.length > 0 && time && normPlace(loc);
  const toggleDay = d => setDays(p => p.includes(d) ? p.filter(x=>x!==d) : [...p,d]);
  return (
    <Sheet title="🔄 Treino recorrente" onClose={onClose}>
      <FL>Dias da semana</FL>
      <div style={{ display:"flex", gap:6, marginBottom:14, flexWrap:"wrap" }}>
        {DAYS_PT.map((d,i) => (
          <button key={i} onClick={() => toggleDay(i)} style={{
            width:44, height:44, borderRadius:22, border:`2px solid ${days.includes(i)?team.color:T.border}`,
            background:days.includes(i)?`${team.color}18`:T.inputBg,
            cursor:"pointer", fontWeight:700, fontSize:13, fontFamily:"inherit",
            color:days.includes(i)?team.color:T.sub,
          }}>{d}</button>
        ))}
      </div>
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Principal, Selzach" />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      {isAdmin && <p data-tactic-recur style={{ margin:"-8px 0 14px", fontSize:12, color:T.sub }}>Vale para todas as semanas. Para variar, cria um treino único.</p>}
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Objetivos do treino..." />
      <div style={{ background:`${team.color}12`, borderRadius:12, padding:"10px 14px", marginBottom:14 }}>
        <p style={{ margin:0, fontSize:13, color:team.color, fontWeight:600 }}>
          🔄 {days.length>0 ? `Repete às ${days.sort().map(d=>DAYS_PT[d]).join(", ")}` : "Seleciona os dias"} · {time}
        </p>
      </div>
      {err && <p style={{ color:"#C00", fontSize:13, margin:"0 0 10px", background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); try { await onAdd({ teamId:team.id, type:"recorrente", recurring:true, days:days.sort(), time, location:normPlace(loc), notes, ...(isAdmin && normTactic(tactic) ? { tactic:normTactic(tactic) } : {}) }); onClose(); } catch(e){ setErr(errPt(e)); } }} disabled={!ok} color={team.color}>
        Criar treino recorrente
      </PrimaryBtn>
    </Sheet>
  );
};

// Duas caixas de golos (nossos / do adversário), na ordem casa–fora. Vazias = sem resultado.
const GolosCampos = ({ team, opponent, homeAway, gf, ga, setGf, setGa }) => {
  const nos = (team && team.name) || "A nossa equipa", eles = opponent || "Adversário";
  const campo = (rotulo, v, set, id) => (
    <div style={{ flex:1, minWidth:0 }}>
      <p style={{ margin:"0 0 4px", fontSize:12, color:T.sub, fontWeight:700, overflowWrap:"anywhere" }}>{rotulo}</p>
      <FI type="number" inputMode="numeric" min={0} max={99} step={1} data-golos={id} aria-label={`Golos: ${rotulo}`} value={v} onChange={e=>set(e.target.value)} placeholder="–" />
    </div>
  );
  const c1 = homeAway === "fora" ? [eles, ga, setGa, "adv"] : [nos, gf, setGf, "nos"], c2 = homeAway === "fora" ? [nos, gf, setGf, "nos"] : [eles, ga, setGa, "adv"];
  return (
    <>
      <FL>Resultado (opcional)</FL>
      <div style={{ display:"flex", gap:10, alignItems:"flex-start" }}>{campo(c1[0], c1[1], c1[2], c1[3])}{campo(c2[0], c2[1], c2[2], c2[3])}</div>
    </>
  );
};

// ── CRIAR JOGO ────────────────────────────────────────────────
// Chip da convocatória (criar e editar jogo): "Nome · SIGLA" (só "Nome" quando a posição não tem sigla), padding 10 e espaço 6 entre chips.
const ConvocadoChip = ({ m, on, team, onToggle }) => {
  const sigla = positionAbbr(m.position);
  return (
    <button type="button" data-convocado={m.id} data-selecionado={on ? "1" : "0"} aria-pressed={on} onClick={onToggle} style={{
      display:"flex", alignItems:"center", gap:8, padding:10, borderRadius:10, boxSizing:"border-box", maxWidth:"100%", minHeight:44, textAlign:"left",
      border:`2px solid ${on?team.color:T.border}`, background:on?`${team.color}15`:T.inputBg, cursor:"pointer", fontFamily:"inherit", opacity:m.unavailable?0.55:1,
    }}>
      <div style={{ width:28, height:28, borderRadius:14, flexShrink:0, background:on?team.color:T.border, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:11, fontWeight:800 }}>{m.initials}</div>
      <span style={{ minWidth:0, overflowWrap:"anywhere", fontSize:13, fontWeight:600 }}>{m.name.split(" ")[0]}{sigla && ` · ${sigla}`}{m.unavailable && ` ${m.unavailableEmoji||"🤕"}`}</span>
    </button>
  );
};
// Convocatória: a partir de 8 jogadores há pesquisa por nome (os chips mantêm-se todos acessíveis; nada fica escondido)
const ConvocadoLista = ({ tm, squad, team, onToggle }) => {
  const [q, setQ] = React.useState("");
  const nq = minNorm(q);
  const lista = nq ? tm.filter(m => minNorm(m.name).includes(nq)) : tm;
  return (
    <>
      {tm.length >= 8 && (
        <input data-convocatoria-q type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Pesquisar jogador…" aria-label="Pesquisar jogador"
          style={{ width:"100%", boxSizing:"border-box", minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, fontSize:15, fontFamily:"inherit", outline:"none", marginBottom:8 }} />
      )}
      <div data-convocatoria style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:16 }}>
        {lista.map(m => <ConvocadoChip key={m.id} m={m} on={squad.includes(m.id)} team={team} onToggle={() => onToggle(m.id)} />)}
        {nq && lista.length === 0 && <p data-minlist-vazio style={{ margin:"4px 0", fontSize:14, color:T.sub }}>Sem resultados</p>}
      </div>
    </>
  );
};

const AddMatchModal = ({ isAdmin, team, members, onAdd, onClose }) => {
  const tm = sortMembers(members.filter(m=>m.teamId===team.id), true);
  const [opponent, setOpponent] = useState(""); const [date, setDate] = useState(""); const [time, setTime] = useState("15:00");
  const [loc, setLoc] = useState(""); const [homeAway, setHomeAway] = useState("casa"); const [notes, setNotes] = useState("");
  const [squad, setSquad] = useState(tm.filter(m=>!m.unavailable).map(m=>m.id)); // todos selecionados por omissão, menos os indisponíveis (podem ser escolhidos à mão)
  const [tactic, setTactic] = useState(""); const [err, setErr] = useState("");
  const [gf, setGf] = useState(""); const [ga, setGa] = useState("");
  const ok = opponent && date && time;
  const toggleSquad = id => setSquad(p => p.includes(id) ? p.filter(x=>x!==id) : [...p,id]);
  return (
    <Sheet title="⚽ Criar jogo" onClose={onClose}>
      <FL>Adversário</FL><FI value={opponent} onChange={e=>setOpponent(e.target.value)} placeholder="Ex: FC Grenchen" />
      <FL>Casa ou fora?</FL>
      <div style={{ display:"flex", gap:8, marginBottom:14 }}>
        {[["casa","🏠 Casa"],["fora","✈️ Fora"]].map(([v,l]) => (
          <button key={v} onClick={()=>setHomeAway(v)} style={{ flex:1, padding:"12px", borderRadius:12, border:`2px solid ${homeAway===v?team.color:T.border}`, background:homeAway===v?`${team.color}15`:T.inputBg, cursor:"pointer", fontWeight:700, fontSize:15, fontFamily:"inherit" }}>{l}</button>
        ))}
      </div>
      <FL>Data</FL><FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Municipal, Grenchen" />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Ex: Campeonato cantonal..." />
      <GolosCampos team={team} opponent={opponent} homeAway={homeAway} gf={gf} ga={ga} setGf={setGf} setGa={setGa} />
      <FL>Convocatória ({squad.length}/{tm.length})</FL>
      <ConvocadoLista tm={tm} squad={squad} team={team} onToggle={toggleSquad} />
      {err && <p style={{ color:"#c0392b", fontSize:13, marginBottom:10 }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); const g = parseGolos(gf, ga); if (!g.ok) { setErr(GOLOS_ERRO); return; } try { await onAdd({ teamId:team.id, type:"jogo", recurring:false, date, time, location:normPlace(loc)||"A definir", notes, opponent, homeAway, squad, ...(g.vazio ? {} : { goalsFor:g.f, goalsAgainst:g.a }), ...(isAdmin && normTactic(tactic) ? { tactic:normTactic(tactic) } : {}) }); } catch(e){ setErr(errPt(e)); } }} disabled={!ok} color={T.brand}>
        ⚽ Criar jogo vs {opponent||"..."}
      </PrimaryBtn>
    </Sheet>
  );
};

// ── EDITAR TREINO ÚNICO ────────────────────────────────────────
const EditSingleTrainingModal = ({ isAdmin, team, training, onEdit, onClose }) => {
  const [date, setDate] = useState(training.date);
  const [time, setTime] = useState(training.time||"19:00");
  const [loc, setLoc] = useState(training.location);
  const [notes, setNotes] = useState(training.notes);
  const [tactic, setTactic] = useState(training.tactic||""); const [err, setErr] = useState("");
  const ok = date && time;
  return (
    <Sheet title="✏️ Editar treino" onClose={onClose}>
      <FL>Data</FL><FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Municipal..." />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Objetivos..." />
      {err && <p style={{ color:"#c0392b", fontSize:13, marginBottom:10, background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); try { await onEdit(training.id, { date, time, location:placeToSave(loc, training.location), notes, ...(isAdmin && normTactic(tactic) !== (training.tactic||"") ? { tactic:normTactic(tactic) || null } : {}) }); onClose(); } catch(e){ setErr(errPt(e)); }}} disabled={!ok} color={team.color}>
        💾 Guardar alterações
      </PrimaryBtn>
    </Sheet>
  );
};

// ── EDITAR JOGO ────────────────────────────────────────────────
const EditMatchModal = ({ isAdmin, team, members, training, onEdit, onClose }) => {
  const tm = sortMembers(members.filter(m=>m.teamId===team.id), true);
  const [opponent, setOpponent] = useState(training.opponent||"");
  const [date, setDate] = useState(training.date);
  const [time, setTime] = useState(training.time||"15:00");
  const [loc, setLoc] = useState(training.location);
  const [homeAway, setHomeAway] = useState(training.homeAway||"casa");
  const [notes, setNotes] = useState(training.notes);
  const [squad, setSquad] = useState(training.squad||tm.filter(m=>!m.unavailable).map(m=>m.id));
  const [tactic, setTactic] = useState(training.tactic||""); const [err, setErr] = useState("");
  const [gf, setGf] = useState(training.goalsFor == null ? "" : String(training.goalsFor)); const [ga, setGa] = useState(training.goalsAgainst == null ? "" : String(training.goalsAgainst));
  const ok = opponent && date && time;
  const toggleSquad = id => setSquad(p => p.includes(id) ? p.filter(x=>x!==id) : [...p,id]);
  return (
    <Sheet title="✏️ Editar jogo" onClose={onClose}>
      <FL>Adversário</FL><FI value={opponent} onChange={e=>setOpponent(e.target.value)} placeholder="Ex: FC Grenchen" />
      <FL>Casa ou fora?</FL>
      <div style={{ display:"flex", gap:8, marginBottom:14 }}>
        {[["casa","🏠 Casa"],["fora","✈️ Fora"]].map(([v,l]) => (
          <button key={v} onClick={()=>setHomeAway(v)} style={{ flex:1, padding:"12px", borderRadius:12, border:`2px solid ${homeAway===v?team.color:T.border}`, background:homeAway===v?`${team.color}15`:T.inputBg, cursor:"pointer", fontWeight:700, fontSize:15, fontFamily:"inherit" }}>{l}</button>
        ))}
      </div>
      <FL>Data</FL><FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Municipal..." />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Ex: Campeonato cantonal..." />
      <GolosCampos team={team} opponent={opponent} homeAway={homeAway} gf={gf} ga={ga} setGf={setGf} setGa={setGa} />
      <FL>Convocatória ({squad.length}/{tm.length})</FL>
      <ConvocadoLista tm={tm} squad={squad} team={team} onToggle={toggleSquad} />
      {err && <p style={{ color:"#c0392b", fontSize:13, marginBottom:10, background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); const g = parseGolos(gf, ga); if (!g.ok) { setErr(GOLOS_ERRO); return; } const ea = g.vazio ? "" : atribuicaoErro(g.f, g.a, training.scorers, training.keepers); if (ea) { setErr(`O resultado ficaria abaixo do que já atribuíste. ${ea}`); return; } const mudouGolos = g.f !== training.goalsFor || g.a !== training.goalsAgainst; try { await onEdit(training.id, { date, time, location:placeToSave(loc, training.location)||"A definir", notes, opponent, homeAway, squad, ...(mudouGolos ? { goalsFor:g.f, goalsAgainst:g.a } : {}), ...(g.vazio ? limpaAtribuicao(training) : {}), ...(isAdmin && normTactic(tactic) !== (training.tactic||"") ? { tactic:normTactic(tactic) || null } : {}) }); onClose(); } catch(e){ setErr(errPt(e)); }}} disabled={!ok} color={T.brand}>
        💾 Guardar alterações
      </PrimaryBtn>
    </Sheet>
  );
};

// ── EDITAR RECORRENTE ─────────────────────────────────────────
const EditRecurringModal = ({ isAdmin, team, training, onEdit, onClose }) => {
  const [days, setDays] = useState(training.days||[]);
  const [time, setTime] = useState(training.time||"19:30");
  const [loc, setLoc] = useState(training.location);
  const [notes, setNotes] = useState(training.notes);
  const [tactic, setTactic] = useState(training.tactic||""); const [err, setErr] = useState("");
  const ok = days.length > 0 && time;
  const toggleDay = d => setDays(p => p.includes(d) ? p.filter(x=>x!==d) : [...p,d]);
  return (
    <Sheet title="✏️ Editar recorrente" onClose={onClose}>
      <FL>Dias da semana</FL>
      <div style={{ display:"flex", gap:6, marginBottom:14, flexWrap:"wrap" }}>
        {DAYS_PT.map((d,i) => (
          <button key={i} onClick={()=>toggleDay(i)} style={{ width:44, height:44, borderRadius:22, border:`2px solid ${days.includes(i)?team.color:T.border}`, background:days.includes(i)?`${team.color}18`:T.inputBg, cursor:"pointer", fontWeight:700, fontSize:13, fontFamily:"inherit", color:days.includes(i)?team.color:T.sub }}>{d}</button>
        ))}
      </div>
      <FL>Hora</FL><FI type="time" value={time} onChange={e=>setTime(e.target.value)} />
      <FL>Local</FL><FI type="text" value={loc} onChange={e=>setLoc(e.target.value)} placeholder="Ex: Campo Principal..." />
      <EventTactic team={team} isAdmin={isAdmin} value={tactic} onChange={setTactic} />
      {isAdmin && <p data-tactic-recur style={{ margin:"-8px 0 14px", fontSize:12, color:T.sub }}>Vale para todas as semanas. Para variar, cria um treino único.</p>}
      <FL>Notas (opcional)</FL><FI type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Objetivos..." />
      <div style={{ background:`${team.color}12`, borderRadius:12, padding:"10px 14px", marginBottom:14 }}>
        <p style={{ margin:0, fontSize:13, color:team.color, fontWeight:600 }}>
          🔄 {days.length>0 ? `Repete às ${days.sort().map(d=>DAYS_PT[d]).join(", ")}` : "Seleciona os dias"} · {time}
        </p>
      </div>
      {err && <p style={{ color:"#c0392b", fontSize:13, marginBottom:10, background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={async () => { if(!ok) return; setErr(""); try { await onEdit(training.id, { recurring:true, days:days.sort(), time, location:placeToSave(loc, training.location), notes, ...(isAdmin && normTactic(tactic) !== (training.tactic||"") ? { tactic:normTactic(tactic) || null } : {}) }); onClose(); } catch(e){ setErr(errPt(e)); }}} disabled={!ok} color={team.color}>
        💾 Guardar alterações
      </PrimaryBtn>
    </Sheet>
  );
};

const POSITIONS = ["Guarda-redes","Defesa Central","Lateral Direito","Lateral Esquerdo","Defesa Líbero","Médio Defensivo","Médio Centro","Médio Box-to-Box","Médio Ofensivo","Meia Atacante","Extremo Direito","Extremo Esquerdo","Segundo Avançado","Ponta de Lança","Avançado Centro","Fixo","Ala","Pivot","Universal","Treinador","Treinador Desportivo","Treinador Adjunto","Treinador de Guarda-redes","Preparador Físico","Diretor Desportivo","Presidente","Massagista / Fisioterapeuta","Delegado","Team Manager","Médico","Outro"];

const POSITIONS_GROUPED = {
  "🥅 Guarda-redes":       ["Guarda-redes"],
  "🛡 Defesa":              ["Defesa Central","Lateral Direito","Lateral Esquerdo","Defesa Líbero"],
  "⚙️ Médio":               ["Médio Defensivo","Médio Centro","Médio Box-to-Box","Médio Ofensivo","Meia Atacante"],
  "⚡ Atacante":            ["Extremo Direito","Extremo Esquerdo","Segundo Avançado","Ponta de Lança","Avançado Centro"],
  "🏟 Futsal / Praia":      ["Fixo","Ala","Pivot","Universal"],
  "🎽 Equipa Técnica":      ["Treinador","Treinador Desportivo","Treinador Adjunto","Treinador de Guarda-redes","Preparador Físico","Massagista / Fisioterapeuta","Médico"],
  "🏛 Direção / Gestão":    ["Diretor Desportivo","Presidente","Delegado","Team Manager"],
  "· Outro":                ["Outro"],
};

// Ordem dos membros: equipa técnica (ordem do select) e depois posições de campo; posição vazia, "Jogador", "Outro" ou desconhecida no fim.
// Construída a partir de POSITIONS_GROUPED (sem repetir listas); só apresentação.
const normTxt = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
// Siglas das posições (só apresentação; nada é gravado): aparecem na convocatória como "Nome · SIGLA". "Outro" não tem sigla (texto vazio de propósito),
// e uma posição desconhecida (texto livre dos desportos livres, vazio, "Jogador") também não: o chip mostra só o nome.
const POSITION_ABBR = { "Guarda-redes":"GR", "Defesa Central":"DC", "Lateral Direito":"LD", "Lateral Esquerdo":"LE", "Defesa Líbero":"LIB", "Médio Defensivo":"MD", "Médio Centro":"MC", "Médio Box-to-Box":"B2B", "Médio Ofensivo":"MO", "Meia Atacante":"MA",
  "Extremo Direito":"ED", "Extremo Esquerdo":"EE", "Segundo Avançado":"SA", "Ponta de Lança":"PL", "Avançado Centro":"AC", "Fixo":"FIX", "Ala":"ALA", "Pivot":"PIV", "Universal":"UNI",
  "Treinador":"TR", "Treinador Desportivo":"TD", "Treinador Adjunto":"TA", "Treinador de Guarda-redes":"TGR", "Preparador Físico":"PF", "Diretor Desportivo":"DD", "Presidente":"PRES", "Massagista / Fisioterapeuta":"FIS", "Delegado":"DEL", "Team Manager":"TM", "Médico":"MED", "Outro":"" };
const POSITION_ABBR_NORM = new Map(Object.entries(POSITION_ABBR).map(([k, v]) => [normTxt(k), v]));
const positionAbbr = pos => POSITION_ABBR_NORM.get(normTxt(pos)) || "";
const STAFF_POSITIONS = [...POSITIONS_GROUPED["🎽 Equipa Técnica"], ...POSITIONS_GROUPED["🏛 Direção / Gestão"]];
const DEFENSE_FIRST = ["Lateral Direito", "Defesa Central", "Lateral Esquerdo"];
const FIELD_POSITIONS = [...POSITIONS_GROUPED["🥅 Guarda-redes"], ...DEFENSE_FIRST, ...POSITIONS_GROUPED["🛡 Defesa"].filter(p => !DEFENSE_FIRST.includes(p)),
  ...POSITIONS_GROUPED["⚙️ Médio"], ...POSITIONS_GROUPED["⚡ Atacante"], ...POSITIONS_GROUPED["🏟 Futsal / Praia"]];
const POSITION_ORDER = new Map([...STAFF_POSITIONS, ...FIELD_POSITIONS].map((p, i) => [normTxt(p), i]));
const isStaffPosition = pos => { const i = POSITION_ORDER.get(normTxt(pos)); return i !== undefined && i < STAFF_POSITIONS.length; };
const positionRank = pos => { const i = POSITION_ORDER.get(normTxt(pos)); return i === undefined ? POSITION_ORDER.size : i; };
// por posição e, dentro da mesma, por nome (sem distinguir maiúsculas nem acentos); estável em nomes iguais
// staffLast: a equipa técnica fica depois dos jogadores (convocatória e presenças)
const sortMembers = (list, staffLast = false) => list.map((m, i) => ({ m, i, r: positionRank(m.position) + (staffLast && isStaffPosition(m.position) ? 1000 : 0) }))
  .sort((a, b) => a.r - b.r || normTxt(a.m.name).localeCompare(normTxt(b.m.name), "pt") || a.i - b.i)
  .map(x => x.m);

// placeholder: opção inicial vazia e desativada ("Escolhe a posição…"); um valor antigo fora da lista continua a aparecer
const PositionSelect = ({ value, onChange, placeholder }) => {
  const known = Object.values(POSITIONS_GROUPED).some(opts => opts.includes(value));
  return (
    <FSel value={value} onChange={onChange}>
      {placeholder && <option value="" disabled>{placeholder}</option>}
      {value && !known && <option value={value}>{value}</option>}
      {Object.entries(POSITIONS_GROUPED).map(([group, opts]) => (
        <optgroup key={group} label={group}>
          {opts.map(p => <option key={p} value={p}>{p}</option>)}
        </optgroup>
      ))}
    </FSel>
  );
};

// Posição: lista nos desportos da lista; texto livre (opcional) em "Outro". O rótulo vem incluído.
const PositionField = ({ sport, value, onChange, placeholder }) => {
  if (!isFreeSport(sport)) return <><FL>Posição</FL><PositionSelect value={value} onChange={onChange} placeholder={placeholder} /></>;
  const issue = positionIssue(value);
  return <>
    <FL>Posição (opcional)</FL>
    <FI value={value} onChange={onChange} placeholder="Ex: Pivot, Base, Libero" data-position-free aria-label="Posição (opcional)" />
    {issue && <p role="alert" data-position-error style={{ margin:"-6px 0 12px", fontSize:13, fontWeight:700, color:"#B42318" }}>{issue}</p>}
  </>;
};

const AddMemberModal = ({ team, onAdd, onClose }) => {
  const [name, setName] = useState(""); const [pos, setPos] = useState(""); const [phone, setPhone] = useState(""); const [bday, setBday] = useState(""); const [role, setRole] = useState("player");
  const [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const free = isFreeSport(team.sport);
  const ok = name.trim().length > 1 && (free ? !positionIssue(pos) : !!pos); // a posição tem de ser escolhida (quem não tem posição escolhe "Outro"); em desporto livre é opcional
  const initials = name.trim().split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase();
  return (
    <Sheet title="➕ Adicionar membro" onClose={onClose}>
      <FL>Nome</FL><FI value={name} onChange={e=>setName(e.target.value)} placeholder="Nome completo" />
      <PositionField sport={team.sport} value={pos} onChange={e=>setPos(e.target.value)} placeholder="Escolhe a posição…" />
      <FL>Telefone</FL><FI type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+351 / +41..." />
      <FL>Aniversário</FL><FI type="date" value={bday} onChange={e=>setBday(e.target.value)} />
      <FL>Função na equipa</FL>
      <div style={{ display:"flex", gap:8, marginBottom:16 }}>
        {[["player",`👤 ${roleWord(team.sport)}`],["admin","👑 Administrador"]].map(([v,l]) => (
          <button key={v} onClick={() => setRole(v)} style={{ flex:1, padding:"12px", borderRadius:12, border:`2px solid ${role===v?(v==="admin"?T.yellow:team.color):T.border}`, background:role===v?(v==="admin"?`${T.yellow}18`:`${team.color}15`):T.inputBg, cursor:"pointer", fontWeight:700, fontSize:14, fontFamily:"inherit" }}>{l}</button>
        ))}
      </div>
      <PrimaryBtn onClick={async () => {
        if (!ok || lock.current) return;
        lock.current = true; setBusy(true);
        let done = false;
        try { done = await onAdd({ teamId:team.id, userId:Date.now(), name:name.trim(), initials:initials||name[0].toUpperCase(), position:free ? normSport(pos) : pos, phone, birthday:bday, role }); }
        finally { lock.current = false; setBusy(false); }
        if (done) onClose(); // só fecha com a escrita confirmada; se falhar, fica aberto com o que escreveste
      }} disabled={!ok || busy} color={team.color}>
        {busy ? "A adicionar…" : `Adicionar ${role==="admin"?"administrador":roleWord(team.sport, false, true)}`}
      </PrimaryBtn>
    </Sheet>
  );
};

const EMOJIS = ["⚽","🏀","🏈","⚾","🎾","🏐","🥅","🏸","🏓","🏒","🥊","🏊","🚴","🏋️","🏖️","🎯","🏆","🤺","🥋","🏃","🤸","🧘","🧗","⛳","🤾","🏹","🚣"]; // os 9 últimos acrescentados no fim (karaté e outros desportos)
const COLORS = ["#1D3557","#2A7D4F","#C77B2A","#7B2D8B","#1565C0","#C62828","#00695C","#E65100","#37474F","#558B2F"];
const COUNTRIES = ["Portugal","Suíça","Espanha","França","Alemanha","Itália","Brasil","Angola","Moçambique","Cabo Verde","Reino Unido","Holanda","Bélgica","Outro"];
const SPORTS = ["Futebol 11","Futebol 7","Futebol 5 / Futsal","Futebol de Praia","Futebol Feminino","Futebol Júnior","Outro"];
const CURRENCIES = ["EUR (€)","CHF (Fr.)","GBP (£)","BRL (R$)","USD ($)","AOA (Kz)","MZN (MT)","CVE (Esc.)"]; // os 3 últimos acrescentados no fim
const COUNTRY_CUR = { "Portugal":"EUR (€)", "Suíça":"CHF (Fr.)", "Espanha":"EUR (€)", "França":"EUR (€)", "Alemanha":"EUR (€)", "Itália":"EUR (€)", "Brasil":"BRL (R$)", "Angola":"AOA (Kz)", "Moçambique":"MZN (MT)", "Cabo Verde":"CVE (Esc.)", "Reino Unido":"GBP (£)", "Holanda":"EUR (€)", "Bélgica":"EUR (€)" }; // "Outro" não tem moeda sugerida

const CreateTeamModal = ({ onAdd, onClose }) => {
  const [name, setName]       = useState("");
  const [emoji, setEmoji]     = useState("⚽");
  const [color, setColor]     = useState("#1D3557");
  const [season, setSeason]   = useState("2025/26");
  const [country, setCountry] = useState("Portugal");
  const [sport, setSport]     = useState("Futebol 11");
  const [currency, setCurrency] = useState("EUR (€)");
  const [curTouched, setCurTouched] = useState(false); // a moeda escolhida à mão não é mais mudada pelo país
  const [city, setCity]       = useState("");
  const [postal, setPostal]   = useState("");
  const [sportOther, setSportOther] = useState("");
  const [tactic, setTactic]   = useState("");
  const [busy, setBusy]       = useState(false);
  const [err, setErr]         = useState("");
  const issue = name.trim() ? teamNameIssue(name) : "";
  const sportIssue = sport === SPORT_OTHER ? sportOtherIssue(sportOther, false) : "";
  const ok = !teamNameIssue(name) && !sportIssue;
  const submit = async () => { // só fecha quando a criação der certo; o erro fica dentro do modal
    if (!ok || busy) return;
    setBusy(true); setErr("");
    try { await onAdd({ name:normTeamName(name), emoji, color, season, country, sport:sportJoin(sport, sportOther), currency, city:normPlace(city), postal:normPlace(postal), ...(normTactic(tactic) ? { tactic:normTactic(tactic) } : {}) }); onClose(); }
    catch(e) { setErr((e && e.message) || ERR_GENERIC); setBusy(false); }
  };

  return (
    <Sheet title="🏆 Criar equipa" onClose={onClose}>
      <FL>Nome da equipa</FL>
      <FI value={name} onChange={e=>{ setName(e.target.value); setErr(""); }} placeholder="Ex: FC Selzach" />
      {(issue || err) && <p role="alert" data-team-name-error style={{ margin:"-6px 0 12px", fontSize:13, fontWeight:700, color:"#B42318" }}>{err || issue}</p>}

      <FL>País</FL>
      <FSel value={country} onChange={e=>{ const v = e.target.value; setCountry(v); if (!curTouched && COUNTRY_CUR[v]) setCurrency(COUNTRY_CUR[v]); }}>
        {COUNTRIES.map(c=><option key={c} value={c}>{c}</option>)}
      </FSel>

      <FL>Desporto</FL>
      <FSel value={sport} onChange={e=>setSport(e.target.value)}>
        {SPORTS.map(s=><option key={s} value={s}>{s}</option>)}
      </FSel>
      {sport === SPORT_OTHER && <>
        <FL>Qual o desporto?</FL>
        <FI value={sportOther} onChange={e=>setSportOther(e.target.value)} placeholder="Ex: Andebol" data-sport-other />
        {sportIssue && <p role="alert" data-sport-error style={{ margin:"-6px 0 12px", fontSize:13, fontWeight:700, color:"#B42318" }}>{sportIssue}</p>}
      </>}

      <TacticField key={sport} sport={sportJoin(sport, sportOther)} value={tactic} onChange={setTactic} emptyLabel="Por definir" color={color} />

      <FL>Moeda</FL>
      <FSel value={currency} onChange={e=>{ setCurrency(e.target.value); setCurTouched(true); }}>
        {CURRENCIES.map(c=><option key={c} value={c}>{c}</option>)}
      </FSel>

      <div style={{ display:"flex", gap:10 }}>
        <div style={{ flex:2 }}>
          <FL>Cidade</FL>
          <FI value={city} onChange={e=>setCity(e.target.value)} placeholder="Ex: Selzach" />
        </div>
        <div style={{ flex:1 }}>
          <FL>Cód. Postal</FL>
          <FI value={postal} onChange={e=>setPostal(e.target.value)} placeholder="2545" />
        </div>
      </div>

      <FL>Temporada</FL>
      <FI value={season} onChange={e=>setSeason(e.target.value)} placeholder="Ex: 2025/26" />

      <FL>Ícone</FL>
      <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        {EMOJIS.map(e => <button key={e} onClick={() => setEmoji(e)} style={{ width:42, height:42, borderRadius:10, border:`2px solid ${emoji===e?T.brand:T.border}`, background:emoji===e?`${T.brand}15`:T.inputBg, cursor:"pointer", fontSize:22 }}>{e}</button>)}
      </div>

      <FL>Cor</FL>
      <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:16 }}>
        {COLORS.map(c => <button key={c} onClick={() => setColor(c)} style={{ width:36, height:36, borderRadius:18, background:c, border:`3px solid ${color===c?"#000":"transparent"}`, cursor:"pointer" }} />)}
      </div>

      <PrimaryBtn onClick={submit} disabled={!ok || busy} color={color}>
        {busy ? "A criar..." : <>Criar equipa "{name||"..."}"</>}
      </PrimaryBtn>
    </Sheet>
  );
};

const EditProfileModal = ({ user, team, onSave, onClose }) => {
  const free = !!team && isFreeSport(team.sport); // equipa com desporto livre: texto livre, só na equipa
  const [name, setName] = useState(user.name); const [pos, setPos] = useState(user.position); const [phone, setPhone] = useState(user.phone); const [bday, setBday] = useState(user.birthday);
  const [photo, setPhoto] = useState(user.avatarUrl||null);
  const fileRef = React.useRef();
  const handlePhoto = e => {
    const file = e.target.files?.[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 200; canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        const s = Math.min(img.width, img.height);
        const ox = (img.width-s)/2, oy = (img.height-s)/2;
        ctx.drawImage(img, ox, oy, s, s, 0, 0, size, size);
        setPhoto(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };
  return (
    <Sheet title="✏️ Editar perfil" onClose={onClose}>
      <div style={{ display:"flex", flexDirection:"column", alignItems:"center", marginBottom:16 }}>
        <div onClick={() => fileRef.current?.click()} style={{ cursor:"pointer", position:"relative" }}>
          {photo
            ? <img src={photo} style={{ width:80, height:80, borderRadius:40, objectFit:"cover", border:`3px solid ${T.navy}` }} />
            : <div style={{ width:80, height:80, borderRadius:40, background:T.navy, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:28, fontWeight:800 }}>{(name||"?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase()}</div>
          }
          <div style={{ position:"absolute", bottom:0, right:0, width:26, height:26, borderRadius:13, background:T.brand, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>📷</div>
        </div>
        <p style={{ margin:"8px 0 0", fontSize:12, color:T.sub }}>Toca para alterar foto</p>
        <input ref={fileRef} type="file" accept="image/*" style={{ display:"none" }} onChange={handlePhoto} />
        {photo && <button onClick={() => setPhoto(null)} style={{ marginTop:4, fontSize:11, color:T.brand, background:"none", border:"none", cursor:"pointer" }}>Remover foto</button>}
      </div>
      <FL>Nome</FL><FI value={name} onChange={e=>setName(e.target.value)} />
      <PositionField sport={free ? team.sport : ""} value={pos} onChange={e=>setPos(e.target.value)} />
      <FL>Telefone</FL><FI type="tel" value={phone} onChange={e=>setPhone(e.target.value)} />
      <FL>Aniversário</FL><FI type="date" value={bday} onChange={e=>setBday(e.target.value)} />
      <PrimaryBtn onClick={() => { if (free && positionIssue(pos)) return; onSave({ ...user, name, position:free ? normSport(pos) : pos, phone, birthday:bday, avatarUrl:photo }); onClose(); }} color={T.navy} disabled={free && !!positionIssue(pos)}>Guardar perfil</PrimaryBtn>
    </Sheet>
  );
};

// ── MODAL: EDIT MEMBER ───────────────────────────────────────
const EditMemberModal = ({ member, team, onSave, onClose }) => {
  const [name, setName] = useState(member.name);
  const free = isFreeSport(team.sport);
  const [pos, setPos] = useState(free ? realPosition(member.position) : (member.position || "Jogador"));
  const [phone, setPhone] = useState(member.phone || "");
  const [bday, setBday] = useState(member.birthday || "");
  const [photo, setPhoto] = useState(member.avatarUrl || null);
  const fileRef = React.useRef();
  const handlePhoto = e => {
    const file = e.target.files?.[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 200; canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        const s = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width-s)/2, (img.height-s)/2, s, s, 0, 0, size, size);
        setPhoto(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };
  return (
    <Sheet title={`✏️ Editar — ${member.name.split(" ")[0]}`} onClose={onClose}>
      <div style={{ display:"flex", flexDirection:"column", alignItems:"center", marginBottom:16 }}>
        <div onClick={() => fileRef.current?.click()} style={{ cursor:"pointer", position:"relative" }}>
          {photo
            ? <img src={photo} style={{ width:72, height:72, borderRadius:36, objectFit:"cover", border:`3px solid ${team.color}` }} />
            : <div style={{ width:72, height:72, borderRadius:36, background:team.color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:24, fontWeight:800 }}>{(name||"?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase()}</div>
          }
          <div style={{ position:"absolute", bottom:0, right:0, width:24, height:24, borderRadius:12, background:T.brand, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13 }}>📷</div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" style={{ display:"none" }} onChange={handlePhoto} />
        {photo && <button onClick={() => setPhoto(null)} style={{ marginTop:4, fontSize:11, color:T.brand, background:"none", border:"none", cursor:"pointer" }}>Remover foto</button>}
      </div>
      <FL>Nome</FL><FI value={name} onChange={e=>setName(e.target.value)} />
      <PositionField sport={team.sport} value={pos} onChange={e=>setPos(e.target.value)} />
      <FL>Telefone</FL><FI type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+351 / +41..." />
      <FL>Aniversário</FL><FI type="date" value={bday} onChange={e=>setBday(e.target.value)} />
      <PrimaryBtn disabled={free && !!positionIssue(pos)} onClick={() => { if (free && positionIssue(pos)) return; onSave(member.id, { name, position:free ? normSport(pos) : pos, phone, birthday:bday, avatarUrl:photo }); onClose(); }} color={team.color}>
        Guardar alterações
      </PrimaryBtn>
    </Sheet>
  );
};

// ── MODAL: JOIN TEAM ──────────────────────────────────────────
// ── ASSUMIR PERFIL: um jogador pede para ficar ligado a um perfil criado pelo admin (rpc do Supabase; o admin aprova ou rejeita) ──
const CLAIM_STATUS = {
  pendente:  { label:"À espera do admin", color:"#8A5A00" },
  aprovado:  { label:"Aprovado",          color:"#147832" },
  rejeitado: { label:"Rejeitado",         color:"#B42318" },
  cancelado: { label:"Cancelado",         color:"#5F5F66" },
};
const claimStatus = c => CLAIM_STATUS[c && c.status] || { label:String((c && c.status) || ""), color:T.sub };
// Depois de aprovado, o membro passa a ter o nome da conta de quem pediu. Por isso o nome/foto do perfil pedido guardam-se neste dispositivo
// enquanto o pedido está pendente (por id do pedido). Só apresentação: nada é gravado na base.
const CLAIM_NAMES_KEY = "multeam-claim-names";
let claimNamesMem = {};
const claimNamesGet = () => { try { const j = JSON.parse(window.localStorage.getItem(CLAIM_NAMES_KEY) || "{}"); return { ...claimNamesMem, ...(j && typeof j === "object" ? j : {}) }; } catch(e) { return { ...claimNamesMem }; } };
const claimNamesRemember = (list, nameKey, avatarKey) => {
  try {
    const cur = claimNamesGet(); let changed = false;
    (Array.isArray(list) ? list : []).forEach(c => { if (c && c.id && c.status === "pendente" && c[nameKey] && !(cur[c.id] && cur[c.id].name === c[nameKey])) { cur[c.id] = { name:c[nameKey], avatar:c[avatarKey] || null }; changed = true; } });
    if (!changed) return;
    const ids = Object.keys(cur); if (ids.length > 200) ids.slice(0, ids.length - 200).forEach(k => delete cur[k]);
    claimNamesMem = cur;
    try { window.localStorage.setItem(CLAIM_NAMES_KEY, JSON.stringify(cur)); } catch(e) {}
  } catch(e) {}
};
// texto do histórico: "quem pede → perfil" só quando o nome do perfil é fiável
const claimHistoryWho = (c, stored) => {
  const who = c.requester_name || "Sem nome";
  const st = stored && stored.name;
  if (st) return st === who ? `${who} assumiu um perfil` : `${who} → ${st}`;
  if (c.status === "aprovado") return `${who} assumiu um perfil`;
  const mem = c.member_name || "Sem nome";
  return mem === who ? `${who} (perfil com o mesmo nome)` : `${who} → ${mem}`;
};
const claimDay = d => { const x = d ? new Date(d) : null; return x && !isNaN(x) ? x.toLocaleDateString("pt-PT") : ""; };
const CountBadge = ({ n, style }) => (
  <span style={{ position:"absolute", top:-4, right:-9, minWidth:15, height:15, borderRadius:8, background:"#B00020", color:"#fff", fontSize:10, fontWeight:800, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 3px", boxSizing:"border-box", ...style }}>{n}</span>
);
const ClaimWho = ({ name, avatar, size = 40, children }) => (
  <div style={{ display:"flex", alignItems:"center", gap:10, minWidth:0 }}>
    <Avatar initials={mk(name || "")} photo={avatar} name={name} size={size} />
    <div style={{ minWidth:0, flex:1 }}>
      <p style={{ margin:0, fontWeight:800, fontSize:15, color:"#1a1a1f", overflowWrap:"anywhere" }}>{name || "Sem nome"}</p>
      {children}
    </div>
  </div>
);
const claimBtn = (bg, fg, border) => ({ minHeight:44, padding:"0 16px", borderRadius:12, border:`2px solid ${border || bg}`, background:bg, color:fg, fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" });

// O que mostrar dos pedidos de perfil da própria pessoa (só apresentação: nada é gravado nem apagado na base; o admin vê tudo noutro ecrã).
// Pendente: sempre. Aprovado: só nos 3 dias a seguir à decisão (data de decisão; sem ela, a data do pedido). Cancelado/rejeitado: só se a pessoa
// ainda não tem perfil ligado nessa equipa e a decisão tem menos de 14 dias. No máximo um cartão por equipa (o do estado mais recente).
const CLAIM_APPROVED_DAYS = 3, CLAIM_DECIDED_DAYS = 14;
const claimMoment = c => { const t = new Date((c && (c.decided_at || c.created_at)) || ""); return isNaN(t) ? 0 : t.getTime(); };
const visibleClaims = (claims, members, myUserId, now = Date.now()) => {
  const all = Array.isArray(claims) ? claims.filter(Boolean) : [];
  const byTeam = new Map();
  all.forEach(c => { const k = String(c.team_id == null ? "" : c.team_id); if (!byTeam.has(k)) byTeam.set(k, []); byTeam.get(k).push(c); });
  const keep = new Set();
  byTeam.forEach((cs, teamId) => {
    const pend = cs.filter(c => c.status === "pendente");
    if (pend.length) { pend.forEach(c => keep.add(c)); return; }
    const last = cs.slice().sort((a, b) => claimMoment(b) - claimMoment(a))[0];
    const age = now - claimMoment(last);
    if (last.status === "aprovado") { if (age < CLAIM_APPROVED_DAYS * 86400000) keep.add(last); return; }
    const linked = !!myUserId && Array.isArray(members) && members.some(m => String(m.teamId) === teamId && m.userId === myUserId);
    if (!linked && last.decided_at && age < CLAIM_DECIDED_DAYS * 86400000) keep.add(last);
  });
  return all.filter(c => keep.has(c)).slice(0, 3);
};

// jogador: "O meu pedido" (estado, editar a mensagem, cancelar)
const MyClaimsCard = ({ claims, members, myUserId, onEditNote, onCancel, onAnswer }) => {
  const [editing, setEditing] = useState(null); const [note, setNote] = useState("");
  const [ans, setAns] = useState({}); const [ansEditing, setAnsEditing] = useState(null);
  const [busy, setBusy] = useState(null); const [err, setErr] = useState("");
  const flight = React.useRef(false); // duplo toque: um só pedido de cada vez
  const list = visibleClaims(claims, members, myUserId);
  useEffect(() => { claimNamesRemember(claims, "member_name", "avatar_url"); }, [claims]);
  if (!list.length) return null;
  const run = async (id, fn) => { if (flight.current) return; flight.current = true; setBusy(id); setErr(""); try { await fn(); setEditing(null); } catch(e) { setErr(errPt(e)); } setBusy(null); flight.current = false; };
  return (
    <div data-claims="mine" style={{ marginBottom:14 }}>
      <Sec label="O meu pedido" />
      {list.map(c => { const st = claimStatus(c); return (
        <div key={c.id} data-claim={c.status} style={{ background:T.card, border:`2px solid ${st.color}`, borderRadius:14, padding:"12px 14px", marginBottom:8 }}>
          <p style={{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"#5F5F66" }}>{c.team_name}</p>
          {c.status !== "aprovado" && (
            <ClaimWho name={c.member_name} avatar={c.avatar_url}>
              <p style={{ margin:"2px 0 0", fontSize:12, color:"#5F5F66" }}>Perfil pedido · {claimDay(c.created_at)}</p>
            </ClaimWho>
          )}
          <p style={{ margin:c.status === "aprovado" ? "0" : "10px 0 0", fontSize:15, fontWeight:900, color:st.color }}>{c.status === "rejeitado" && c.decision_note ? `Rejeitado: ${c.decision_note}` : (c.status === "aprovado" ? "Aprovado. Já és este perfil na equipa" : st.label)}</p>
          {c.note && <p style={{ margin:"6px 0 0", fontSize:13, color:"#1a1a1f", overflowWrap:"anywhere" }}>A tua mensagem: {c.note}</p>}
          {c.status === "pendente" && c.question && onAnswer && (
            <div data-claim-question style={{ marginTop:10, padding:"10px 12px", borderRadius:12, background:"#FFF8E1", border:"2px solid #8A5A00" }}>
              <p style={{ margin:0, fontSize:12, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>O admin pergunta:</p>
              <p style={{ margin:"2px 0 8px", fontSize:15, fontWeight:800, color:"#1a1a1f", overflowWrap:"anywhere" }}>{c.question}</p>
              {(!c.answer || ansEditing === c.id) ? (<>
                <textarea aria-label="A tua resposta" value={ans[c.id] ?? (ansEditing === c.id ? (c.answer || "") : "")} maxLength={200} onChange={e=>setAns(a0 => ({ ...a0, [c.id]:e.target.value }))} rows={2} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
                <p style={{ margin:"2px 0 8px", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{(ans[c.id] ?? (ansEditing === c.id ? (c.answer || "") : "")).length}/200</p>
                <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                  <button disabled={busy===c.id || !String(ans[c.id] ?? (ansEditing === c.id ? (c.answer || "") : "")).trim()} onClick={()=>run(c.id, async ()=>{ await onAnswer(c.id, String(ans[c.id] ?? (c.answer || "")).trim()); setAns(a0 => { const n0 = { ...a0 }; delete n0[c.id]; return n0; }); setAnsEditing(null); })} style={claimBtn("#1a1a1f","#fff")}>{busy===c.id ? "A enviar..." : (c.answer ? "Guardar resposta" : "Enviar resposta")}</button>
                  {c.answer && <button onClick={()=>{ setAnsEditing(null); setAns(a0 => { const n0 = { ...a0 }; delete n0[c.id]; return n0; }); }} style={claimBtn("#fff","#1a1a1f","#1a1a1f")}>Voltar</button>}
                </div>
              </>) : (<>
                <p style={{ margin:0, fontSize:12, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>A tua resposta</p>
                <p data-claim-answer style={{ margin:"2px 0 8px", fontSize:15, fontWeight:700, color:"#1a1a1f", overflowWrap:"anywhere" }}>{c.answer}</p>
                <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                  <button onClick={()=>{ setAnsEditing(c.id); setAns(a0 => ({ ...a0, [c.id]:c.answer || "" })); setErr(""); }} style={claimBtn("#fff","#1a1a1f","#1a1a1f")}>Editar resposta</button>
                  <button disabled={busy===c.id} onClick={()=>{ if (window.confirm("Apagar a tua resposta?")) run(c.id, ()=>onAnswer(c.id, "")); }} style={claimBtn("#fff","#B42318","#B42318")}>Apagar resposta</button>
                </div>
              </>)}
            </div>
          )}
          {c.status === "pendente" && (
            editing === c.id ? (
              <div style={{ marginTop:10 }}>
                <textarea aria-label="Mensagem ao admin" value={note} maxLength={200} onChange={e=>setNote(e.target.value)} rows={3} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
                <p style={{ margin:"2px 0 8px", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{note.length}/200</p>
                <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                  <button disabled={busy===c.id} onClick={()=>run(c.id, ()=>onEditNote(c.id, note.trim()))} style={claimBtn("#1a1a1f","#fff")}>{busy===c.id ? "A guardar..." : "Guardar mensagem"}</button>
                  <button onClick={()=>setEditing(null)} style={claimBtn("#fff","#1a1a1f","#1a1a1f")}>Voltar</button>
                </div>
              </div>
            ) : (
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:10 }}>
                <button onClick={()=>{ setEditing(c.id); setNote(c.note || ""); setErr(""); }} style={claimBtn("#fff","#1a1a1f","#1a1a1f")}>Editar mensagem</button>
                <button disabled={busy===c.id} onClick={()=>{ if (window.confirm("Cancelar o pedido?")) run(c.id, ()=>onCancel(c.id)); }} style={claimBtn("#fff","#B42318","#B42318")}>Cancelar pedido</button>
              </div>
            )
          )}
        </div>
      ); })}
      {err && <p role="alert" style={{ margin:"4px 0 0", fontSize:13, fontWeight:700, color:"#B42318" }}>{err}</p>}
    </div>
  );
};

// ── Novos membros: aviso ao admin quando alguém entra na equipa pela função join_team_with_code (entra logo, sem aprovação) ──
// Dados: rpc list_member_join_notices, lida por GET (é uma função só de leitura; só os admins da equipa a podem usar: a base de dados recusa os outros). Se a função ainda não existir ou falhar, não se mostra
// nada e nada rebenta (sem erros no ecrã nem na consola). O aviso fica até o admin o marcar como visto (um ou todos) e pode ser apagado (um ou todos os vistos).
const parseJoinNotices = raw => {
  const vistos = new Set(), out = [];
  (Array.isArray(raw) ? raw : []).forEach(r => {
    if (!r || typeof r !== "object" || r.id == null) return;
    const id = String(r.id); if (vistos.has(id)) return; vistos.add(id); // o mesmo aviso nunca aparece duas vezes
    out.push({ id, userId: r.user_id == null ? "" : String(r.user_id), name: String(r.name == null ? "" : r.name).trim() || "Utilizador", joinedAt: r.joined_at || "", seenAt: r.seen_at || null });
  });
  return out;
};
const joinNoticesUnseen = list => (Array.isArray(list) ? list : []).filter(n => !n.seenAt).length;
// data e hora da entrada em hora da Suíça (Europe/Zurich), qualquer que seja o fuso do aparelho: DD/MM/AAAA HH:MM
const fmtEntradaZurich = iso => {
  const d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return "";
  const z = zurichParts(d); if (!z) return "";
  const p2 = n => String(n).padStart(2, "0");
  return `${p2(z.d)}/${p2(z.m)}/${z.y} ${p2(z.h)}:${p2(z.mi)}`;
};
// leitura dos avisos de uma equipa por GET (a função é só de leitura): lança erro se a função não existir ou se não fores admin
const lerAvisosEntrada = async (teamId, token) => parseJoinNotices(await api.get(`rpc/list_member_join_notices?p_team_id=${encodeURIComponent(teamId)}`, token));
// A lista vem da App (já pedida ao abrir a app e ao voltar a ela): esta secção não faz pedidos sozinha; as ações escrevem e pedem à App que atualize.
const NewMembersSection = ({ team, list, token, onChanged }) => {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const flight = React.useRef(false);
  const act = async (fn, body, confirmMsg) => {
    if (flight.current) return; // duplo toque: um só pedido de cada vez
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    flight.current = true; setBusy(true); setErr("");
    try { await rpcCall(fn, body, token); if (onChanged) await onChanged(); }
    catch(e) { setErr(errPt(e)); }
    setBusy(false); flight.current = false;
  };
  if (!Array.isArray(list) || !list.length) return null;
  const unseen = joinNoticesUnseen(list), seen = list.length - unseen;
  return (
    <div data-novos-membros style={{ marginBottom:16 }}>
      <Sec label={`Novos membros (${unseen})`} />
      {list.map(n => (
        <div key={n.id} data-novo-membro={n.id} data-novo-membro-estado={n.seenAt ? "visto" : "novo"} style={{ background:T.card, border:`2px solid ${n.seenAt ? T.border : "#B42318"}`, borderRadius:14, padding:"12px 14px", marginBottom:8 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
            <p style={{ margin:0, fontWeight:800, fontSize:15, overflowWrap:"anywhere", minWidth:0 }}>{n.name}</p>
            {!n.seenAt && <span data-novo-membro-tag style={{ fontSize:11, fontWeight:800, padding:"2px 8px", borderRadius:6, background:"#FFE5E5", color:"#B42318" }}>Novo</span>}
          </div>
          <p style={{ margin:"2px 0 8px", fontSize:12, color:"#5F5F66" }}>{n.joinedAt && fmtEntradaZurich(n.joinedAt) ? `Entrou em ${fmtEntradaZurich(n.joinedAt)} (hora da Suíça)` : "Entrou na equipa"}</p>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            {!n.seenAt
              ? <button data-novo-membro-visto={n.id} disabled={busy} aria-label={`Marcar como visto: ${n.name}`} onClick={() => act("mark_member_join_notice_seen", { p_id:n.id })} style={claimBtn("#1a1a1f", "#fff")}>✓ Marcar como visto</button>
              : <button data-novo-membro-visto-ok disabled aria-label={`Já visto: ${n.name}`} style={{ ...claimBtn("#fff", "#5F5F66", "#D0D0D6"), cursor:"default" }}>✓ Visto</button> /* mantém o lugar do botão: um duplo toque nunca cai em "Apagar" */}
            <button data-novo-membro-apagar={n.id} disabled={busy} aria-label={`Apagar o aviso: ${n.name}`} onClick={() => act("delete_member_join_notice", { p_id:n.id })} style={claimBtn("#fff", "#B42318", "#B42318")}>🗑️ Apagar</button>
          </div>
        </div>
      ))}
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {unseen > 0 && <button data-novos-membros-todos disabled={busy} onClick={() => act("mark_all_member_join_notices_seen", { p_team_id:team.id })} style={claimBtn("#1a1a1f", "#fff")}>✓ Marcar todos como vistos</button>}
        {seen > 0 && <button data-novos-membros-apagar-vistos disabled={busy} onClick={() => act("delete_seen_member_join_notices", { p_team_id:team.id }, "Apagar os avisos já vistos?")} style={claimBtn("#fff", "#B42318", "#B42318")}>🗑️ Apagar os vistos</button>}
      </div>
      {err && <p role="alert" style={{ margin:"6px 0 0", fontSize:13, fontWeight:700, color:"#B42318" }}>{err}</p>}
    </div>
  );
};

// admin: "Pedidos de perfil (N)": aprovar, rejeitar e histórico. readOnly (modo leitura do super admin): só mostra
const ClaimsAdminSection = ({ team, members, token, readOnly, onChanged }) => {
  const [st, setSt] = useState({ status:"loading", list:[], error:"" });
  const [panel, setPanel] = useState(null); // { id, kind:"aprovar"|"rejeitar"|"perguntar" }
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [rowErr, setRowErr] = useState(null); // erro de uma ação fora do painel (ex.: retirar pergunta)
  const loadSeq = React.useRef(0);
  const load = async () => {
    const my = ++loadSeq.current; // trocar de equipa a meio: a resposta antiga é ignorada
    setSt(s0 => ({ ...s0, status:"loading", error:"" }));
    try { const r = await rpcCall("list_team_claims", { p_team_id:team.id }, token); if (my !== loadSeq.current) return; claimNamesRemember(r, "member_name", "member_avatar"); setSt({ status:"ok", list:Array.isArray(r) ? r : [], error:"" }); }
    catch(e) { if (my !== loadSeq.current) return; setSt({ status:"error", list:[], error:errPt(e) }); }
  };
  useEffect(() => { load(); }, [team.id]);
  const roleOf = c => ((members || []).find(m => m.id === c.member_id) || {}).role;
  const flight = React.useRef(false); // duplo toque: um só pedido de cada vez
  const decide = async c => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true); setErr("");
    try {
      if (panel.kind === "aprovar") await rpcCall("approve_claim", { p_claim_id:c.id }, token);
      else if (panel.kind === "perguntar") await rpcCall("ask_claim_question", { p_claim_id:c.id, p_question:note.trim() }, token);
      else await rpcCall("reject_claim", { p_claim_id:c.id, p_note:note.trim() || null }, token);
      setPanel(null); setNote("");
      await load();
      if (onChanged) await onChanged();
    } catch(e) { setErr(errPt(e)); }
    setBusy(false); flight.current = false;
  };
  const withdraw = async c => {
    if (flight.current) return;
    if (!window.confirm("Retirar a pergunta (e a resposta, se houver)?")) return;
    flight.current = true;
    setBusy(true); setRowErr(null);
    try { await rpcCall("withdraw_claim_question", { p_claim_id:c.id }, token); await load(); if (onChanged) await onChanged(); }
    catch(e) { setRowErr({ id:c.id, msg:errPt(e) }); }
    setBusy(false); flight.current = false;
  };
  const pend = st.list.filter(c => c.status === "pendente");
  const done = st.list.filter(c => c.status !== "pendente").slice(0, 5);
  const QUESTION_EXAMPLES = ["Qual é o teu número de camisola?", "Onde jogaste na época passada?"];
  return (
    <div data-claims="admin" style={{ marginBottom:16 }}>
      <Sec label={`Pedidos de perfil (${pend.length})`} />
      {st.status === "loading" && <p role="status" style={{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"#5F5F66" }}>A carregar pedidos...</p>}
      {st.status === "error" && (
        <div role="alert" style={{ background:T.card, border:"2px solid #B42318", borderRadius:14, padding:"12px 14px", marginBottom:8 }}>
          <p style={{ margin:"0 0 8px", fontSize:14, fontWeight:700, color:"#1a1a1f" }}>Não foi possível carregar os pedidos: {st.error}</p>
          {readOnly && <p style={{ margin:"0 0 8px", fontSize:12, color:"#5F5F66" }}>Os pedidos só são visíveis ao admin desta equipa.</p>}
          <button onClick={load} style={claimBtn("#1a1a1f","#fff")}>Tentar novamente</button>
        </div>
      )}
      {st.status === "ok" && pend.length === 0 && <p style={{ margin:"0 0 8px", fontSize:13, color:"#5F5F66" }}>Sem pedidos pendentes.</p>}
      {pend.map(c => { const role = roleOf(c); const isAdm = role === "admin";
        const canAsk = "question" in c; // as rpc novas devolvem a chave (mesmo a null); sem ela, nada muda
        const hasQ = !!c.question, answered = hasQ && !!c.answer, openQ = hasQ && !c.answer;
        const qCount = Number(c.question_count) || 0; return (
        <div key={c.id} data-claim="pendente" style={{ background:T.card, border:`2px solid ${isAdm ? "#B42318" : "#1a1a1f"}`, borderRadius:14, padding:"12px 14px", marginBottom:8 }}>
          <ClaimWho name={c.requester_name} avatar={c.requester_avatar}>
            <p style={{ margin:"2px 0 0", fontSize:12, color:"#5F5F66" }}>pede · {claimDay(c.created_at)}</p>
          </ClaimWho>
          <p style={{ margin:"10px 0 6px", fontSize:12, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>Quer ser este perfil</p>
          <ClaimWho name={c.member_name} avatar={c.member_avatar}>
            <span data-role={isAdm ? "admin" : "player"} style={{ display:"inline-block", marginTop:3, padding:"2px 8px", borderRadius:6, fontSize:12, fontWeight:900, background:isAdm ? "#B42318" : "#E8E8EE", color:isAdm ? "#fff" : "#1a1a1f" }}>{isAdm ? "ADMIN" : "Jogador"}</span>
          </ClaimWho>
          {c.note && <p style={{ margin:"10px 0 0", fontSize:13, color:"#1a1a1f", overflowWrap:"anywhere" }}>Mensagem: {c.note}</p>}
          {canAsk && hasQ && (
            <div data-claim-question style={{ marginTop:10, padding:"10px 12px", borderRadius:12, background:"#FFF8E1", border:"2px solid #8A5A00" }}>
              <p style={{ margin:0, fontSize:12, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>A tua pergunta · {qCount}/3</p>
              <p style={{ margin:"2px 0 0", fontSize:14, fontWeight:700, color:"#1a1a1f", overflowWrap:"anywhere" }}>{c.question}</p>
              {openQ && <p data-claim-waiting style={{ margin:"6px 0 0", fontSize:14, fontWeight:900, color:"#8A5A00" }}>À espera da resposta</p>}
              {answered && (<>
                <p style={{ margin:"8px 0 0", fontSize:12, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>Resposta do jogador</p>
                <p data-claim-answer style={{ margin:"2px 0 0", fontSize:16, fontWeight:900, color:"#1a1a1f", overflowWrap:"anywhere" }}>{c.answer}</p>
                <p data-claim-answer-warning style={{ margin:"6px 0 0", fontSize:13, fontWeight:800, color:"#B42318" }}>A resposta não prova identidade. Confirma também por fora da app.</p>
              </>)}
              {!readOnly && <button disabled={busy} onClick={()=>withdraw(c)} style={{ ...claimBtn("#fff","#B42318","#B42318"), marginTop:8 }}>Retirar pergunta</button>}
            </div>
          )}
          {rowErr && rowErr.id === c.id && <p role="alert" style={{ margin:"8px 0 0", fontSize:13, fontWeight:700, color:"#B42318" }}>{rowErr.msg}</p>}
          {!readOnly && panel?.id !== c.id && (
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:10 }}>
              <button onClick={()=>{ setPanel({ id:c.id, kind:"aprovar" }); setErr(""); }} style={claimBtn("#147832","#fff")}>Aprovar</button>
              <button onClick={()=>{ setPanel({ id:c.id, kind:"rejeitar" }); setNote(""); setErr(""); }} style={claimBtn("#fff","#B42318","#B42318")}>Rejeitar</button>
              {canAsk && !openQ && (
                <button disabled={qCount >= 3} onClick={()=>{ setPanel({ id:c.id, kind:"perguntar" }); setNote(""); setErr(""); }} style={{ ...claimBtn("#fff","#1a1a1f","#1a1a1f"), opacity:qCount >= 3 ? 0.5 : 1 }}>Pedir confirmação</button>
              )}
              {canAsk && !openQ && qCount >= 3 && <p style={{ flexBasis:"100%", margin:0, fontSize:12, color:"#5F5F66" }}>Já fizeste 3 perguntas neste pedido.</p>}
            </div>
          )}
          {!readOnly && panel?.id === c.id && (
            <div data-claim-panel={panel.kind} style={{ marginTop:10, padding:"10px 12px", borderRadius:12, background:"#F4F4F8", border:"1.5px solid #1a1a1f" }}>
              {panel.kind === "aprovar" ? (<>
                <p style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:"#1a1a1f" }}>A conta de {c.requester_name || "esta pessoa"} passa a ser o perfil {c.member_name || "escolhido"}. As multas e presenças mantêm-se.</p>
                <p data-claim-link-warning style={{ margin:"0 0 8px", fontSize:14, fontWeight:900, color:"#B42318" }}>Isto liga a conta ao perfil de forma real. O perfil passa a mostrar o nome e a foto desta conta. Só aprova se tiveres confirmado com a pessoa.</p>
                {isAdm && <p data-claim-warning style={{ margin:"0 0 8px", fontSize:14, fontWeight:900, color:"#B42318" }}>Este perfil é ADMIN. Quem for aprovado fica admin.</p>}
              </>) : panel.kind === "perguntar" ? (<>
                <p style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:"#1a1a1f" }}>Escreve uma pergunta concreta ao jogador:</p>
                <textarea aria-label="Pergunta ao jogador" value={note} maxLength={200} onChange={e=>setNote(e.target.value)} rows={2} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
                <p style={{ margin:"2px 0 8px", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{note.length}/200</p>
                <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
                  {QUESTION_EXAMPLES.map(q => <button key={q} type="button" data-claim-example onClick={()=>setNote(q)} style={{ ...claimBtn("#fff","#1a1a1f","#1a1a1f"), fontSize:13, padding:"0 12px", textAlign:"left" }}>{q}</button>)}
                </div>
                <p style={{ margin:"0 0 8px", fontSize:12, color:"#5F5F66" }}>Pergunta {qCount + 1}/3. A aprovação continua a ser tua: a resposta é só uma ajuda.</p>
              </>) : (<>
                <p style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:"#1a1a1f" }}>Motivo (opcional):</p>
                <textarea aria-label="Motivo da rejeição" value={note} maxLength={200} onChange={e=>setNote(e.target.value)} rows={2} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
                <p style={{ margin:"2px 0 8px", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{note.length}/200</p>
              </>)}
              {err && <p role="alert" style={{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"#B42318" }}>{err}</p>}
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                <button disabled={busy || (panel.kind === "perguntar" && !note.trim())} onClick={()=>decide(c)} style={claimBtn(panel.kind === "aprovar" ? "#147832" : (panel.kind === "perguntar" ? "#1a1a1f" : "#B42318"),"#fff")}>{busy ? "A guardar..." : (panel.kind === "aprovar" ? "Confirmar aprovação" : (panel.kind === "perguntar" ? "Enviar pergunta" : "Confirmar rejeição"))}</button>
                <button disabled={busy} onClick={()=>{ setPanel(null); setErr(""); }} style={claimBtn("#fff","#1a1a1f","#1a1a1f")}>Voltar</button>
              </div>
            </div>
          )}
        </div>
      ); })}
      {done.length > 0 && (
        <div data-claims="history" style={{ marginTop:4 }}>
          <p style={{ margin:"6px 0 4px", fontSize:11, fontWeight:800, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>Últimas decisões</p>
          {done.map(c => { const s2 = claimStatus(c); const stored = claimNamesGet()[c.id]; return (
            <p key={c.id} data-claim={c.status} style={{ margin:"0 0 4px", fontSize:13, color:"#1a1a1f", overflowWrap:"anywhere" }}>
              <strong style={{ color:s2.color }}>{s2.label}</strong> · {claimHistoryWho(c, stored)} · {claimDay(c.decided_at || c.created_at)}{c.decision_note ? ` · ${c.decision_note}` : ""}
            </p>
          ); })}
        </div>
      )}
    </div>
  );
};

const JoinTeamModal = ({ teams, user, onFindByCode, onJoin, onClose, initialCode="", onListClaimable, onRequestClaim }) => {
  const [code, setCode] = useState(initialCode.toUpperCase()); const [found, setFound] = useState(null); const [joined, setJoined] = useState(false); const [searching, setSearching] = useState(false);
  // assumir perfil: perfis sem conta da equipa encontrada (se falhar ou vier vazio, a entrada segue como sempre)
  const [claimable, setClaimable] = useState([]); const [claimNote, setClaimNote] = useState(""); const [claimBusy, setClaimBusy] = useState(null);
  const [claimErr, setClaimErr] = useState(""); const [requested, setRequested] = useState(false); const [searchedCode, setSearchedCode] = useState("");
  const [searchErr, setSearchErr] = useState(""); const [listErr, setListErr] = useState(false); // erro de rede ao procurar / ao listar perfis por assumir

  useEffect(() => {
    if (initialCode) { setTimeout(() => search(initialCode), 500); }
  }, []);
  
  const search = async (c) => {
    const q = (c || code).trim().toUpperCase();
    if (!q) return;
    setSearching(true); setClaimable([]); setClaimErr(""); setSearchedCode(q); setSearchErr(""); setListErr(false);
    let t = null;
    // um erro de rede não é "código não encontrado": mostra o erro e deixa tentar outra vez
    try { t = onFindByCode ? await onFindByCode(q) : teams.find(t => t.inviteCode?.toUpperCase() === q); }
    catch(e) { setFound(null); setSearchErr(errPt(e)); setSearching(false); return; }
    setFound(t || "notfound");
    if (t && onListClaimable && !teams.some(x => x.id === t.id)) {
      try { const l = await onListClaimable(q); setClaimable(Array.isArray(l) ? l : []); } catch(e) { setClaimable([]); setListErr(true); }
    }
    setSearching(false);
  };
  const askClaim = async m => {
    setClaimBusy(m.member_id); setClaimErr("");
    try { await onRequestClaim(searchedCode, m.member_id, claimNote.trim()); setRequested(true); }
    catch(e) { setClaimErr(errPt(e)); }
    setClaimBusy(null);
  };
  const alreadyMember = found && found !== "notfound" && teams.some(t => t.id === found.id);
  const accept = async () => { await onJoin(found, searchedCode); setJoined(true); };
  const offerClaims = claimable.length > 0 && !alreadyMember && !!onRequestClaim;
  return (
    <Sheet title="🔗 Entrar numa equipa" onClose={onClose}>
      {requested ? (
        <div style={{ textAlign:"center", padding:"20px 0 10px" }}>
          <p style={{ fontSize:52 }}>⏳</p>
          <p style={{ fontWeight:800, fontSize:20, margin:"8px 0 6px", color:"#1a1a1f" }}>Pedido enviado. À espera do admin.</p>
          <p style={{ color:"#5F5F66", fontSize:14, margin:"0 0 16px" }}>Vais ver o estado do pedido em Geral. Quando o admin aprovar, a equipa aparece na tua conta.</p>
          <PrimaryBtn onClick={onClose} color={T.navy}>Fechar</PrimaryBtn>
        </div>
      ) : !joined ? (
        <>
          <div style={{ background:`${T.navy}10`, borderRadius:14, padding:"14px 16px", marginBottom:16 }}>
            <p style={{ margin:0, fontSize:13, color:T.navy, fontWeight:600 }}>Pede ao admin da equipa o código de convite e introduz aqui abaixo.</p>
          </div>
          <FL>Código de convite</FL>
          <div style={{ display:"flex", gap:8, marginBottom:16 }}>
            <input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="Ex: FCZ-2025"
              style={{ flex:1, padding:"12px 14px", borderRadius:12, border:`1.5px solid ${T.border}`, fontSize:16, background:T.inputBg, outline:"none", fontFamily:"inherit", fontWeight:700, letterSpacing:1 }} />
            <button onClick={()=>search()} disabled={searching} style={{ padding:"12px 18px", borderRadius:12, background:T.navy, border:"none", color:"#fff", fontWeight:700, cursor:"pointer", fontFamily:"inherit", fontSize:15 }}>{searching?"...":"Buscar"}</button>
          </div>

          {searchErr && <LoadWarn id="codigo" onRetry={()=>search()}>Não foi possível procurar a equipa: {searchErr}</LoadWarn>}
          {listErr && <LoadWarn id="perfis-por-assumir" onRetry={()=>search()}>Não foi possível verificar se já existe um perfil teu nesta equipa. Podes entrar na mesma.</LoadWarn>}
          {found === "notfound" && (
            <div style={{ background:`${T.brand}12`, borderRadius:12, padding:"12px 16px", marginBottom:16 }}>
              <p style={{ margin:0, color:T.brand, fontWeight:600, fontSize:14 }}>❌ Código não encontrado. Confirma com o admin.</p>
            </div>
          )}

          {found && found !== "notfound" && (
            <div style={{ background:T.card, borderRadius:16, border:`2px solid ${found.color}`, overflow:"hidden", marginBottom:20 }}>
              <div style={{ background:`linear-gradient(135deg,${found.color},${found.color}cc)`, padding:"16px 16px 14px", color:"#fff" }}>
                <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                  <div style={{ width:48, height:48, borderRadius:12, background:"rgba(255,255,255,0.2)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:26 }}>{found.emoji}</div>
                  <div>
                    <p style={{ margin:0, fontWeight:800, fontSize:18 }}>{found.name}</p>
                    <p style={{ margin:0, opacity:0.75, fontSize:13 }}>Temporada {found.season}</p>
                  </div>
                </div>
              </div>
              <div style={{ padding:"12px 16px" }}>
                {alreadyMember
                  ? <p style={{ margin:0, fontSize:13, color:T.green, fontWeight:700 }}>✓ Já és membro desta equipa.</p>
                  : <p style={{ margin:0, fontSize:13, color:T.sub }}>Vais entrar como <strong>👤 {roleWord(found.sport)}</strong>. O admin pode depois alterar a tua função.</p>
                }
              </div>
            </div>
          )}

          {offerClaims && (
            <div data-claim-offer style={{ background:T.card, border:"2px solid #1a1a1f", borderRadius:14, padding:"12px 14px", marginBottom:16 }}>
              <p style={{ margin:"0 0 4px", fontWeight:900, fontSize:16, color:"#1a1a1f" }}>Já és um destes jogadores?</p>
              <p style={{ margin:"0 0 10px", fontSize:13, color:"#5F5F66" }}>O admin já criou estes perfis. Escolhe o teu e ele confirma: as tuas multas e presenças mantêm-se.</p>
              {claimable.map(m => (
                <div key={m.member_id} data-claim-profile style={{ display:"flex", alignItems:"center", gap:10, marginBottom:8, flexWrap:"wrap" }}>
                  <div style={{ flex:1, minWidth:150 }}><ClaimWho name={m.name} avatar={m.avatar_url} /></div>
                  {m.requested_by_me
                    ? <span style={{ minHeight:44, display:"inline-flex", alignItems:"center", padding:"0 12px", fontSize:13, fontWeight:800, color:"#8A5A00" }}>Pedido enviado</span>
                    : <button disabled={claimBusy !== null} onClick={()=>askClaim(m)} style={claimBtn("#1a1a1f","#fff")}>{claimBusy===m.member_id ? "A enviar..." : "Este sou eu"}</button>}
                </div>
              ))}
              <FL>Mensagem ao admin (opcional)</FL>
              <textarea aria-label="Mensagem ao admin" value={claimNote} maxLength={200} onChange={e=>setClaimNote(e.target.value)} rows={2} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
              <p style={{ margin:"2px 0 0", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{claimNote.length}/200</p>
              {claimErr && <p role="alert" style={{ margin:"6px 0 0", fontSize:13, fontWeight:700, color:"#B42318" }}>{claimErr}</p>}
            </div>
          )}
          <PrimaryBtn onClick={accept} disabled={!found || found==="notfound"} color={found && found!=="notfound" ? found.color : T.border}>
            {alreadyMember ? `⚡ Ir para ${found?.name}` : (offerClaims ? "Nenhum sou eu, entrar como novo" : "✓ Aceitar convite e entrar")}
          </PrimaryBtn>
        </>
      ) : (
        <div style={{ textAlign:"center", padding:"20px 0 10px" }}>
          <p style={{ fontSize:52 }}>🎉</p>
          <p style={{ fontWeight:800, fontSize:20, margin:"8px 0 6px" }}>Bem-vindo ao {found.name}!</p>
          <p style={{ color:T.sub, fontSize:14, margin:"0 0 16px" }}>Já podes ver os treinos, jogos, multas e eventos da equipa.</p>
          {!window.matchMedia('(display-mode: standalone)').matches && (
            <div style={{ background:`${T.green}12`, borderRadius:12, padding:"12px 14px", marginBottom:16, textAlign:"left" }}>
              <p style={{ margin:0, fontSize:13, color:T.green, fontWeight:700 }}>📲 Instala a app!</p>
              <p style={{ margin:"4px 0 0", fontSize:12, color:T.sub }}>No browser toca em <strong>⋮ Menu → Adicionar ao ecrã inicial</strong> para aceder sem precisar do link.</p>
            </div>
          )}
          <PrimaryBtn onClick={onClose} color={found.color}>Começar</PrimaryBtn>
        </div>
      )}
    </Sheet>
  );
};

// Rótulo da barra de baixo que nunca quebra nem passa do botão: parte de 10 px e encolhe só o necessário (a largura do botão e a fonte do
// aparelho mudam), para não mexer na altura da barra nem nos outros 5 botões. Usado só no botão "Treinos / Jogos".
const NavFitLabel = ({ children, weight, color }) => {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = ref.current, box = el && el.parentElement;
    if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = "10px";
      const need = el.getBoundingClientRect().width, have = box.getBoundingClientRect().width;
      if (have > 0 && need > have) el.style.fontSize = Math.max(6, Math.floor((10 * have / need) * 10) / 10) + "px";
    };
    fit();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(fit); ro.observe(box); } else window.addEventListener("resize", fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit).catch(() => {});
    return () => { if (ro) ro.disconnect(); else window.removeEventListener("resize", fit); };
  }, [children, weight]);
  return <span ref={ref} style={{ fontSize:10, whiteSpace:"nowrap", fontWeight:weight, color }}>{children}</span>;
};

const TeamPickerModal = ({ teams, members, myUserId, currentTeamId, onSelect, onClose, onCreateTeam, readOnly }) => (
  <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", display:"flex", alignItems:"flex-end", zIndex:150 }}
    onClick={e => e.target===e.currentTarget && onClose()}>
    <div style={{ background:T.card, borderRadius:"22px 22px 0 0", padding:"0 16px 36px", width:"100%", boxSizing:"border-box", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      <div style={{ width:36, height:4, borderRadius:2, background:T.border, margin:"12px auto 16px" }} />
      <p style={{ margin:"0 0 14px 4px", fontWeight:800, fontSize:17 }}>{readOnly ? "Todas as equipas (só leitura)" : "As minhas equipas"}</p>
      {teams.map(t => {
        const me = members.find(m => m.teamId===t.id && m.userId===myUserId);
        return (
          <button key={t.id} onClick={() => { onSelect(t.id); onClose(); }} style={{ display:"flex", alignItems:"center", gap:14, width:"100%", padding:"13px 12px", borderRadius:14, border:"none", cursor:"pointer", background:t.id===currentTeamId?`${t.color}15`:"transparent", marginBottom:4, textAlign:"left", fontFamily:"inherit" }}>
            <div style={{ width:42, height:42, borderRadius:12, background:t.color, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22 }}>{t.emoji}</div>
            <div style={{ flex:1 }}>
              <p style={{ margin:0, fontWeight:700, fontSize:16 }}>{t.name}</p>
              <p style={{ margin:0, fontSize:12, color:T.sub }}>{readOnly ? t.season : `${me?.role==="admin"?"🛡 Admin":`· ${roleWord(t.sport)}`} · ${t.season}`}</p>
            </div>
            {t.id===currentTeamId && <span style={{ color:t.color, fontWeight:800, fontSize:18 }}>✓</span>}
          </button>
        );
      })}
      {!readOnly && <button onClick={() => { onClose(); onCreateTeam(); }} style={{ display:"flex", alignItems:"center", gap:14, width:"100%", padding:"13px 12px", borderRadius:14, border:`1.5px dashed ${T.border}`, cursor:"pointer", background:"transparent", marginTop:8, fontFamily:"inherit" }}>
        <div style={{ width:42, height:42, borderRadius:12, background:T.bg, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22 }}>➕</div>
        <p style={{ margin:0, fontWeight:700, fontSize:15, color:T.sub }}>Criar nova equipa</p>
      </button>}
    </div>
  </div>
);

// ── TABS ──────────────────────────────────────────────────────

const FineGroup = ({ group, color }) => {
  const money = useMoney();
  const [open, setOpen] = React.useState(false);
  const mk2 = s => (s||"?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase();
  return (
    <div style={{ background:T.card, borderRadius:12, marginBottom:6, overflow:"hidden", borderLeft:`3px solid ${group.unpaid>0?T.brand:T.green}` }}>
      <div className="mt-hover" onClick={() => setOpen(o=>!o)} style={{ padding:"10px 14px", display:"flex", alignItems:"center", gap:10, cursor:"pointer" }}>
        <div style={{ width:36, height:36, borderRadius:18, background:color||T.brand, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:13, fontWeight:800, flexShrink:0 }}>{mk2(group.name)}</div>
        <div style={{ flex:1, minWidth:0 }}>
          <p style={{ margin:0, fontWeight:700, fontSize:14, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{group.name}</p>
          <p style={{ margin:0, fontSize:12, color:T.sub }}>{group.fines.length} multa{group.fines.length!==1?"s":""} · {group.unpaid>0?<span style={{color:T.brand}}>{money(group.unpaid)} por pagar</span>:<span style={{color:T.green}}>tudo pago ✓</span>}</p>
        </div>
        <span style={{ fontSize:15, color:T.sub, flexShrink:0 }}>{open?"▲":"▼"}</span>
      </div>
      {open && group.fines.map((f,i) => (
        <div key={i} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 14px 8px 60px", borderTop:`1px solid ${T.border}`, background:T.bg }}>
          <FineIcon icon={f.emoji||"🟥"} size={18} style={{ flexShrink:0 }} />
          <div style={{ flex:1, minWidth:0 }}>
            <p style={{ margin:0, fontSize:13, fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.reason||"—"}</p>
            <p style={{ margin:0, fontSize:11, color:T.sub }}>{fmtDay(f.date)}</p>
          </div>
          <span style={{ fontSize:13, fontWeight:800, color:f.paid?T.green:T.brand, flexShrink:0 }}>{money(f.amount)}</span>
        </div>
      ))}
    </div>
  );
};

const DevedorCard = ({ member, isTop, color, onOpen }) => {
  const money = useMoney();
  const [open, setOpen] = React.useState(false);
  return (
    <div className="mt-hover" onClick={()=>setOpen(o=>!o)} style={{ background:isTop?`linear-gradient(135deg,${T.brand},#c0392b)`:T.card, borderRadius:14, marginBottom:8, overflow:"hidden", cursor:"pointer", boxShadow:isTop?`0 6px 20px ${T.brand}55`:"none", border:isTop?"none":`1px solid ${T.border}` }}>
      <div style={{ padding:isTop?"15px 16px":"13px 14px", display:"flex", alignItems:"center", gap:12 }}>
        {member.avatarUrl
          ? <ZoomPhoto src={member.avatarUrl} name={member.name} style={{ width:isTop?50:44, height:isTop?50:44, borderRadius:isTop?25:22, objectFit:"cover", flexShrink:0, border:isTop?"3px solid rgba(255,255,255,0.4)":"none" }} />
          : <div style={{ width:isTop?50:44, height:isTop?50:44, borderRadius:isTop?25:22, background:isTop?"rgba(0,0,0,0.25)":color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:isTop?16:14, fontWeight:800, flexShrink:0 }}>{member.initials}</div>
        }
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:"flex", alignItems:"center", gap:6 }}>
            {isTop && <span style={{ fontSize:14 }}>🔴</span>}
            <p style={{ margin:0, fontWeight:800, fontSize:isTop?17:15, color:isTop?"#fff":T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{member.name}</p>
          </div>
          <p style={{ margin:0, fontSize:12, color:isTop?"rgba(255,255,255,0.75)":T.sub }}>{member.fines.length} multa{member.fines.length!==1?"s":""} por pagar</p>
        </div>
        <div style={{ textAlign:"right", flexShrink:0 }}>
          <p style={{ margin:0, fontWeight:900, fontSize:isTop?24:18, color:isTop?"#fff":T.brand }}>{money(member.unpaid)}</p>
          <span style={{ fontSize:11, color:isTop?"rgba(255,255,255,0.6)":T.sub }}>{open?"▲":"▼ Ver"}</span>
        </div>
      </div>
      {open && (
        <div style={{ borderTop:`1px solid ${isTop?"rgba(255,255,255,0.2)":T.border}`, background:isTop?"rgba(0,0,0,0.15)":T.bg, padding:"8px 10px" }}>
          {member.fines.map((f,i) => (
            <div key={i} style={{ display:"flex", alignItems:"center", gap:10, padding:"7px 4px" }}>
              <FineIcon icon={f.emoji} size={18} />
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontSize:13, fontWeight:600, color:isTop?"rgba(255,255,255,0.9)":T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.reason}</p>
                <p style={{ margin:0, fontSize:11, color:isTop?"rgba(255,255,255,0.55)":T.sub }}>{fmtDay(f.date)}</p>
              </div>
              <span style={{ fontSize:14, fontWeight:800, color:isTop?"#fff":T.brand, flexShrink:0 }}>{money(f.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const FineGroupHome = ({ group, color, renderFine }) => {
  const money = useMoney();
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ background:T.card, borderRadius:14, marginBottom:8, overflow:"hidden", borderLeft:`3px solid ${group.unpaid>0?T.brand:T.green}` }}>
      <div className="mt-hover" onClick={() => setOpen(o=>!o)} style={{ padding:"13px 14px", display:"flex", alignItems:"center", gap:12, cursor:"pointer" }}>
        <Avatar initials={group.initials||"?"} color={color} photo={group.avatarUrl} name={group.name} />
        <div style={{ flex:1, minWidth:0 }}>
          <p style={{ margin:0, fontWeight:700, fontSize:15, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{group.name}</p>
          <p style={{ margin:0, fontSize:13, color:T.sub }}>{group.fines.length} multa{group.fines.length!==1?"s":""} · <span style={{color:group.unpaid>0?T.brand:T.green, fontWeight:700}}>{money(group.total)}{group.unpaid>0?` · ${money(group.unpaid)} por pagar`:""}</span></p>
        </div>
        <span style={{ fontSize:14, color:T.sub, flexShrink:0 }}>{open?"▲":"▼"}</span>
      </div>
      {open && (
        <div style={{ borderTop:`1px solid ${T.border}`, padding:"8px 10px", background:T.bg }}>
          {renderFine
            ? group.fines.map(f => renderFine(f))
            : group.fines.map((f,i) => (
              <div key={i} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 4px" }}>
                <FineIcon icon={f.emoji} size={20} style={{ flexShrink:0 }} />
                <div style={{ flex:1, minWidth:0 }}>
                  <p style={{ margin:0, fontSize:13, fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.reason}</p>
                  <p style={{ margin:0, fontSize:11, color:T.sub }}>{fmtDay(f.date)}</p>
                </div>
                <span style={{ fontSize:14, fontWeight:800, color:f.paid?T.green:T.brand, flexShrink:0 }}>{money(f.amount)}</span>
              </div>
            ))
          }
        </div>
      )}
    </div>
  );
};

const TabelaMultasModal = ({ team, fineTypes, fines, members, onClose }) => {
  const money = useMoney();
  const tf = fineTypes.filter(f => f.teamId === team.id);
  const tm = members.filter(m => m.teamId === team.id);
  const [tab, setTab] = React.useState("tipos");
  const devedores = tm.map(m => ({
    ...m,
    unpaid: fines.filter(f=>f.teamId===team.id&&f.memberId===m.id&&!f.paid).reduce((s,f)=>s+f.amount,0),
    count: fines.filter(f=>f.teamId===team.id&&f.memberId===m.id&&!f.paid).length
  })).filter(m=>m.unpaid>0).sort((a,b)=>b.unpaid-a.unpaid)
    // membros removidos com multas por pagar: no fim, como "Nome (removido)"
    .concat(fineGrupos(fines.filter(f=>f.teamId===team.id&&fineSemMembro(f)&&!f.paid), () => null).filter(g=>g.unpaid>0).sort((a,b)=>b.unpaid-a.unpaid).map(g => ({ id:g.key, name:g.name, initials:g.initials, avatarUrl:null, unpaid:g.unpaid, count:g.fines.length })));
  return (
    <Sheet title={`📋 Tabela de Multas — ${team.name}`} onClose={onClose}>
      <div style={{ display:"flex", gap:8, marginBottom:16 }}>
        <Chip active={tab==="tipos"} color={team.color} onClick={()=>setTab("tipos")}>Tipos</Chip>
        <Chip active={tab==="devedores"} color={T.brand} onClick={()=>setTab("devedores")}>Por pagar ({devedores.length})</Chip>
      </div>
      {tab==="tipos" && (
        <>
          {tf.length===0 && <p style={{ color:T.sub, textAlign:"center", padding:20 }}>Sem tipos de multa definidos</p>}
          {tf.sort((a,b)=>a.amount-b.amount).map(ft => (
            <div key={ft.id} style={{ background:T.card, borderRadius:12, padding:"12px 14px", marginBottom:8, display:"flex", alignItems:"center", gap:12 }}>
              <FineIcon icon={ft.emoji} size={26} style={{ flexShrink:0 }} />
              <p style={{ margin:0, fontWeight:700, fontSize:15, flex:1 }}>{ft.name}</p>
              <p style={{ margin:0, fontWeight:900, fontSize:18, color:T.brand }}>{money(ft.amount)}</p>
            </div>
          ))}
        </>
      )}
      {tab==="devedores" && (
        <>
          {devedores.length===0 && <p style={{ color:T.green, textAlign:"center", padding:20, fontWeight:700 }}>✓ Toda a equipa está em dia!</p>}
          {devedores.map((m,i) => (
            <div key={m.id} style={{ background:i===0?`linear-gradient(135deg,${T.brand},#c0392b)`:T.card, borderRadius:12, padding:"12px 14px", marginBottom:8, display:"flex", alignItems:"center", gap:12, border:i===0?"none":`1px solid ${T.border}` }}>
              {m.avatarUrl
                ? <ZoomPhoto src={m.avatarUrl} name={m.name} style={{ width:40, height:40, borderRadius:20, objectFit:"cover" }} />
                : <div style={{ width:40, height:40, borderRadius:20, background:i===0?"rgba(0,0,0,0.25)":team.color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:14 }}>{m.initials}</div>
              }
              <div style={{ flex:1 }}>
                <p style={{ margin:0, fontWeight:700, fontSize:14, color:i===0?"#fff":T.text }}>{m.name}</p>
                <p style={{ margin:0, fontSize:12, color:i===0?"rgba(255,255,255,0.7)":T.sub }}>{m.count} multa{m.count!==1?"s":""} por pagar</p>
              </div>
              <p style={{ margin:0, fontWeight:900, fontSize:20, color:i===0?"#fff":T.brand }}>{money(m.unpaid)}</p>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
};

// Ecrã inteiro "Vais ao treino?" (só com a opção da equipa ligada). Não bloqueia: "Ainda não sei" fecha sempre e uma falha mostra o erro.
const RsvpGate = ({ ev, team, onAnswer, onLater }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const answer = async status => {
    if (busy) return;
    setBusy(true); setErr("");
    let ok = false;
    try { ok = await onAnswer(ev.t.id, status); } catch(e) { ok = false; }
    if (ok === false) setErr("Não foi possível guardar a resposta. Tenta outra vez ou carrega em «Ainda não sei».");
    setBusy(false);
  };
  const btn = (label, color, bg, onClick, data) => (
    <button data-rsvp={data} disabled={busy} onClick={onClick} style={{ width:"100%", minHeight:56, padding:"14px", borderRadius:16, border:`2px solid ${color}`, background:bg, color:bg==="transparent"?color:"#fff", fontSize:17, fontWeight:800, cursor:busy?"default":"pointer", fontFamily:"inherit", marginTop:12 }}>{label}</button>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label={`Vais ao ${ev.t.type === "jogo" ? "jogo" : "treino"}?`} data-rsvp-gate style={{ position:"fixed", inset:0, zIndex:3000, background:T.bg, overflowY:"auto", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"24px 20px", boxSizing:"border-box", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <div style={{ width:"100%", maxWidth:420 }}>
        <p style={{ margin:"0 0 4px", fontSize:12, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>{team.name}</p>
        <h1 style={{ margin:"0 0 14px", fontSize:28, fontWeight:900, lineHeight:1.15 }}>Vais ao {ev.t.type === "jogo" ? "jogo" : "treino"}?</h1>
        <div style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:14, padding:"13px 14px" }}>
          <p style={{ margin:0, fontWeight:700, fontSize:16, overflowWrap:"anywhere" }}>{presenceTitle(ev)}{ev.t.type === "jogo" && ev.t.opponent ? ` · vs ${ev.t.opponent}` : ""}</p>
          <p data-event-date style={{ margin:"2px 0 0", fontSize:14, fontWeight:600, color:T.sub }}>📅 {eventDateShort(ev.day)}</p>
          {ev.t.location && <p style={{ margin:"2px 0 0", fontSize:14, color:T.sub, overflowWrap:"anywhere" }}>📍 {ev.t.location}</p>}
          <TacticLine t={ev.t} team={team} />
        </div>
        {err && <p role="alert" data-rsvp-erro style={{ margin:"12px 0 0", fontSize:14, fontWeight:700, color:"#B42318", background:"#FFE5E5", borderRadius:10, padding:"10px 12px" }}>{err}</p>}
        {btn("✓ Presente", T.green, T.green, () => answer("present"), "present")}
        {btn("✗ Ausente", "#C94F00", "#C94F00", () => answer("absent"), "absent")}
        {btn("Ainda não sei", T.sub, "transparent", onLater, "later")}
      </div>
    </div>
  );
};
// Aviso único, só para admins: novidade da Tática. "Já visto" por utilizador em localStorage (chave própria; o "Terminar sessão" só apaga a sessão).
const TACTIC_NOTICE_KEY = "multeam.novidade.tatica.";
const TacticNotice = ({ userId }) => {
  const key = TACTIC_NOTICE_KEY + userId;
  const [hidden, setHidden] = useState(() => { try { return window.localStorage.getItem(key) === "1"; } catch(e) { return false; } });
  const close = () => { try { window.localStorage.setItem(key, "1"); } catch(e) { /* sem armazenamento: só esconde nesta sessão */ } setHidden(true); };
  if (!userId || hidden) return null;
  return (
    <div role="note" aria-label="Novidade: Tática" data-novidade-tatica style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:14, padding:"13px 14px", marginBottom:14 }}>
      <p style={{ margin:0, fontSize:14, lineHeight:1.4 }}><b>Novidade: Tática.</b> Em Gerir &gt; Dados da equipa podes definir a tática da equipa e, ao marcar um treino ou jogo, escolher outra para esse dia.</p>
      <button onClick={close} style={{ minHeight:44, marginTop:8, padding:"8px 18px", borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", fontSize:14, fontWeight:700, cursor:"pointer", color:T.text, fontFamily:"inherit" }}>Fechar</button>
    </div>
  );
};

// ── MOTIVAR EQUIPAS (ranking semanal de utilização; rpc motivar_resumo / motivar_definir_nome) ──
// Falha segura: sem o SQL, sem rede, sem sessão ou resposta com outro formato = não aparece nada e nada bloqueia.
// A app só recebe: vencedor(es) da última semana (nome ou "Equipa anónima"), a posição da própria equipa e o seu histórico. Nunca o total de equipas.
const motivarMedal = n => n === 1 ? "🥇" : n === 2 ? "🥈" : n === 3 ? "🥉" : `${n}.º`;
const MOTIVAR_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
// "2026-11-01" -> "Novembro" (lido do texto, sem fusos: o servidor já devolveu o mês em Europe/Zurich)
const motivarMesNome = d => { const m = /^(\d{4})-(\d{2})-\d{2}/.exec(String(d || "")); const i = m ? Number(m[2]) - 1 : -1; return i >= 0 && i < 12 ? MOTIVAR_MESES[i] : ""; };
const motivarVenc = a => (Array.isArray(a) ? a : []).filter(v => v && typeof v === "object").map(v => ({ nome: typeof v.nome === "string" ? v.nome.slice(0, 80) : "", anonimo: v.anonimo === true || typeof v.nome !== "string" }));
const motivarClean = j => {
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const iso = Number(j.iso);
  const venc = motivarVenc(j.vencedores);
  const pos = x => (x && Number.isInteger(Number(x.posicao)) && Number(x.posicao) >= 1) ? { posicao: Number(x.posicao), empate: x.empate === true, iso: Number.isInteger(Number(x.iso)) ? Number(x.iso) : null, semana: typeof x.semana === "string" ? x.semana : "" } : null;
  const posM = x => (x && Number.isInteger(Number(x.posicao)) && Number(x.posicao) >= 1 && motivarMesNome(x.mes)) ? { posicao: Number(x.posicao), empate: x.empate === true, mes: x.mes } : null;
  const minha = pos(j.minha);
  const hist = (Array.isArray(j.historico) ? j.historico : []).map(pos).filter(Boolean).slice(0, 26);
  const mes = motivarMesNome(j.mes) ? j.mes : "";
  const mesVenc = mes ? motivarVenc(j.mes_vencedores) : [];
  const minhaMes = posM(j.minha_mes);
  const histMes = (Array.isArray(j.historico_meses) ? j.historico_meses : []).map(posM).filter(Boolean).slice(0, 24);
  if (!venc.length && !minha && !hist.length && !mesVenc.length && !minhaMes && !histMes.length) return null;
  return { iso: Number.isInteger(iso) ? iso : null, vencedores: venc, minha, historico: hist, mes, mesVencedores: mesVenc, minhaMes, historicoMeses: histMes, mostrarNome: typeof j.mostrar_nome === "boolean" ? j.mostrar_nome : null };
};
// Arquivo: só vencedores (nunca a classificação completa). Super admin: pode ocultar/repor entradas (rpc motivar_arquivo_ocultar / motivar_arquivo_repor).
const motivarArqClean = j => {
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const sem = (Array.isArray(j.semanas) ? j.semanas : []).filter(x => x && typeof x.semana === "string").map(x => ({ tipo: "semana", periodo: x.semana, iso: Number.isInteger(Number(x.iso)) ? Number(x.iso) : null, vencedores: motivarVenc(x.vencedores) }));
  const mes = (Array.isArray(j.meses) ? j.meses : []).filter(x => x && motivarMesNome(x.mes)).map(x => ({ tipo: "mes", periodo: x.mes, iso: null, vencedores: motivarVenc(x.vencedores) }));
  const sa = j.super_admin === true;
  const ocultos = sa ? (Array.isArray(j.ocultos) ? j.ocultos : []).filter(x => x && (x.tipo === "semana" || x.tipo === "mes") && typeof x.periodo === "string").map(x => ({ tipo: x.tipo, periodo: x.periodo, iso: null, vencedores: motivarVenc(x.vencedores) })) : [];
  return { semanas: sem, meses: mes, superAdmin: sa, ocultos };
};
const motivarNomes = v => v.length ? v.map(x => x.anonimo || !x.nome ? "Equipa anónima" : x.nome).join(" · ") : "—";
const motivarRotulo = e => e.tipo === "mes" ? `Mês de ${motivarMesNome(e.periodo)}` : `Semana ${e.iso || e.periodo}`;
const MotivarArquivo = ({ token, onChanged }) => {
  const [a, setA] = React.useState(undefined); // undefined = a carregar; null = falhou
  const [pedir, setPedir] = React.useState(null); // entrada à espera de confirmação
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState("");
  const carregar = React.useCallback(() => rpcCall("motivar_arquivo", {}, token).then(j => setA(motivarArqClean(j))).catch(() => setA(null)), [token]);
  React.useEffect(() => { let vivo = true; rpcCall("motivar_arquivo", {}, token).then(j => { if (vivo) setA(motivarArqClean(j)); }).catch(() => { if (vivo) setA(null); }); return () => { vivo = false; }; }, [token]);
  const agir = async (fn, e) => {
    if (busy) return;
    setBusy(true); setErro("");
    try { await rpcCall(fn, { p_tipo: e.tipo, p_periodo: e.periodo }, token); setPedir(null); await carregar(); if (onChanged) onChanged(); }
    catch (x) { setPedir(null); setErro("Não foi possível guardar. Tenta outra vez."); }
    setBusy(false);
  };
  if (a === undefined) return <p data-motivar-arq-carregar style={{ margin:"6px 0", fontSize:13, color:T.sub }}>A carregar…</p>;
  if (a === null) return <p data-motivar-arq-erro style={{ margin:"6px 0", fontSize:13, color:T.sub }}>Não foi possível carregar o arquivo.</p>;
  const btn = { minHeight:44, minWidth:44, padding:"0 12px", borderRadius:10, border:`1.5px solid ${T.border}`, background:T.card, color:T.text, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" };
  const linha = (e, repor) => {
    const chave = `${e.tipo}:${e.periodo}`;
    return (
      <div key={chave} data-motivar-arq-linha={chave} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", margin:"2px 0" }}>
        <span style={{ fontSize:13, color:T.text, overflowWrap:"anywhere", flex:"1 1 160px" }}>🏆 {motivarRotulo(e)}: {motivarNomes(e.vencedores)}</span>
        {a.superAdmin && (pedir === chave
          ? <span style={{ display:"flex", gap:6 }}>
              <button type="button" data-motivar-confirmar disabled={busy} onClick={() => agir(repor ? "motivar_arquivo_repor" : "motivar_arquivo_ocultar", e)} style={{ ...btn, background:T.brand, color:"#fff", borderColor:T.brand }}>{repor ? "Confirmar repor" : "Confirmar ocultar"}</button>
              <button type="button" data-motivar-cancelar disabled={busy} onClick={() => setPedir(null)} style={btn}>Cancelar</button>
            </span>
          : <button type="button" data-motivar-acao={repor ? "repor" : "ocultar"} onClick={() => { setPedir(chave); setErro(""); }} style={btn}>{repor ? "Repor" : "Ocultar"}</button>)}
      </div>
    );
  };
  return (
    <div data-motivar-arq style={{ marginTop:4 }}>
      {a.meses.length > 0 && <p style={{ margin:"6px 0 2px", fontSize:12, fontWeight:800, color:T.sub }}>MESES</p>}
      {a.meses.map(e => linha(e, false))}
      {a.semanas.length > 0 && <p style={{ margin:"8px 0 2px", fontSize:12, fontWeight:800, color:T.sub }}>SEMANAS</p>}
      {a.semanas.map(e => linha(e, false))}
      {!a.meses.length && !a.semanas.length && <p style={{ margin:"6px 0", fontSize:13, color:T.sub }}>Ainda não há vencedores no arquivo.</p>}
      {a.superAdmin && a.ocultos.length > 0 && <p style={{ margin:"8px 0 2px", fontSize:12, fontWeight:800, color:T.sub }}>OCULTOS</p>}
      {a.superAdmin && a.ocultos.map(e => linha(e, true))}
      {erro && <p data-motivar-erro style={{ margin:"4px 0 0", fontSize:12, color:T.brand }}>{erro}</p>}
    </div>
  );
};
// ── Partilhar o prémio (sem pedidos de rede: texto, ligações e cartão PNG feito no aparelho) ──
// O nome da equipa só entra se a equipa deixou (mostrar_nome); senão "Uma equipa". Nunca vão dados pessoais.
const motivarTextoPartilha = ({ tipo, nome, proprio }) => {
  const qual = tipo === "mes" ? "do mês" : "da semana";
  if (proprio) return `🏆 Somos a equipa ${qual} no Multeam!${nome ? ` (${nome})` : ""} multeam.ch`;
  return `🏆 ${nome || "Uma equipa"} é a equipa ${qual} no Multeam! multeam.ch`;
};
const motivarLinkWhatsApp = texto => `https://wa.me/?text=${encodeURIComponent(texto)}`;
const motivarLinkFacebook = () => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(APP_URL)}`;
const motivarAbrir = url => { try { window.open(url, "_blank", "noopener,noreferrer"); } catch (e) { /* sem janela: nada a fazer */ } };
// Cartão 1080x1350 desenhado em canvas (sem bibliotecas); devolve um Blob PNG ou null.
const motivarCartaoPng = ({ tipo, periodo, nome }) => new Promise(resolve => {
  try {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
    const g = c.getContext("2d");
    if (!g) { resolve(null); return; }
    const fundo = g.createLinearGradient(0, 0, 0, 1350); fundo.addColorStop(0, T.navy); fundo.addColorStop(1, "#0E1B2E");
    g.fillStyle = fundo; g.fillRect(0, 0, 1080, 1350);
    g.fillStyle = T.yellow; g.fillRect(0, 0, 1080, 18); g.fillRect(0, 1332, 1080, 18);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "340px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif"; g.fillStyle = T.yellow; g.fillText("🏆", 540, 360);
    g.fillStyle = "#FFFFFF"; g.font = "800 76px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
    g.fillText(tipo === "mes" ? "Equipa do mês" : "Equipa da semana", 540, 640);
    g.fillStyle = T.yellow; g.font = "800 104px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
    g.fillText(String(periodo || "").slice(0, 24), 540, 780);
    // nome (ou "Uma equipa"): quebra em linhas e reduz o tamanho se for comprido
    const texto = String(nome || "Uma equipa").slice(0, 80);
    let tam = 84, linhas = [];
    for (; tam >= 44; tam -= 8) {
      g.font = `800 ${tam}px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif`;
      linhas = []; let atual = "";
      texto.split(/\s+/).forEach(w => { const t = atual ? `${atual} ${w}` : w; if (g.measureText(t).width <= 900 || !atual) atual = t; else { linhas.push(atual); atual = w; } });
      if (atual) linhas.push(atual);
      if (linhas.length <= 3 && linhas.every(l => g.measureText(l).width <= 940)) break;
    }
    g.fillStyle = "#FFFFFF";
    linhas.slice(0, 3).forEach((l, i) => g.fillText(l, 540, 930 + i * (tam + 14)));
    g.fillStyle = "rgba(255,255,255,0.85)"; g.font = "700 56px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
    g.fillText("multeam.ch", 540, 1250);
    if (typeof c.toBlob === "function") c.toBlob(b => resolve(b || null), "image/png"); else resolve(null);
  } catch (e) { resolve(null); }
});
const MotivarPartilha = ({ tipo, periodo, nome, proprio, compacto }) => {
  const [msg, setMsg] = React.useState("");
  const texto = motivarTextoPartilha({ tipo, nome, proprio });
  const imagem = async () => {
    setMsg("");
    const blob = await motivarCartaoPng({ tipo, periodo, nome });
    if (!blob) { setMsg("Não foi possível criar a imagem."); return; }
    const ficheiro = (() => { try { return new File([blob], `multeam-equipa-${tipo === "mes" ? "do-mes" : "da-semana"}.png`, { type: "image/png" }); } catch (e) { return null; } })();
    try {
      if (ficheiro && typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [ficheiro] }) && navigator.share) {
        await navigator.share({ files: [ficheiro], text: texto }); return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; /* outro erro: descarrega em vez de partilhar */ }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `multeam-equipa-${tipo === "mes" ? "do-mes" : "da-semana"}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
    } catch (e) { setMsg("Não foi possível guardar a imagem."); }
  };
  const b = { minHeight:44, minWidth:44, padding:"0 12px", borderRadius:22, border:`1.5px solid ${T.border}`, background:T.card, color:T.navy, fontSize:compacto ? 12 : 13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" };
  return (
    <div data-motivar-partilha={`${tipo}${proprio ? "-meu" : ""}`} style={{ display:"flex", flexWrap:"wrap", gap:6, margin:"4px 0 8px" }}>
      <button type="button" data-partilha="whatsapp" onClick={() => motivarAbrir(motivarLinkWhatsApp(texto))} style={b}>WhatsApp</button>
      <button type="button" data-partilha="facebook" onClick={() => motivarAbrir(motivarLinkFacebook())} style={b}>Facebook</button>
      <button type="button" data-partilha="imagem" onClick={imagem} style={b}>Partilhar imagem</button>
      {msg && <span data-partilha-erro style={{ flexBasis:"100%", fontSize:12, color:T.brand }}>{msg}</span>}
    </div>
  );
};
// ── Reconhecimento das equipas vencedoras: selo no Início, certificado partilhável e troféus acumulados ──
// Tudo calculado a partir do que motivar_resumo já devolve (nada para criar/editar/apagar; sem dados = nada aparece).
const MOTIVAR_MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
// "2026-12-07" (segunda) -> "7–13 Dez" (ou "30 Nov–6 Dez"); com ano: "7–13 Dez 2026". Sem fusos (UTC só para somar 6 dias).
const motivarSemanaIntervalo = (inicio, comAno) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(inicio || ""));
  if (!m) return "";
  const a = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (isNaN(a.getTime())) return "";
  const b = new Date(a.getTime() + 6 * 86400000);
  const ma = MOTIVAR_MESES_CURTOS[a.getUTCMonth()], mb = MOTIVAR_MESES_CURTOS[b.getUTCMonth()];
  const ano = comAno ? ` ${b.getUTCFullYear()}` : "";
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${b.getUTCDate()} ${mb}${ano}` : `${a.getUTCDate()} ${ma}–${b.getUTCDate()} ${mb}${ano}`;
};
// "2026-11-01" -> "Novembro 2026"
const motivarMesPeriodo = mes => { const n = motivarMesNome(mes); const m = /^(\d{4})/.exec(String(mes || "")); return n ? (m ? `${n} ${m[1]}` : n) : ""; };
// Selo do Início: o mês fechado mais recente se a equipa o ganhou (empate = todas); senão a semana fechada mais recente. Nada se não ganhou.
const motivarSelo = (d, comAno) => {
  if (!d) return null;
  if (d.minhaMes && d.minhaMes.posicao === 1 && motivarMesNome(d.minhaMes.mes)) return { tipo: "mes", titulo: "Equipa do mês", periodo: motivarMesPeriodo(d.minhaMes.mes) };
  if (d.minha && d.minha.posicao === 1 && d.iso) return { tipo: "semana", titulo: "Equipa da semana", periodo: motivarSemanaIntervalo(d.minha.semana, comAno) || `Semana ${d.iso}` };
  return null;
};
// Troféus: vitórias (posição 1) desta equipa, sem repetir o mesmo período (a semana/o mês atual pode estar também no histórico).
const motivarTrofeus = d => {
  const semanas = [], meses = [], vistoS = new Set(), vistoM = new Set();
  if (!d) return { semanas, meses };
  [d.minha].concat(d.historico || []).forEach(h => { if (h && h.posicao === 1) { const k = h.semana || `iso${h.iso}`; if (!vistoS.has(k)) { vistoS.add(k); semanas.push({ periodo: motivarSemanaIntervalo(h.semana, true) || (h.iso ? `Semana ${h.iso}` : ""), chave: k }); } } });
  [d.minhaMes].concat(d.historicoMeses || []).forEach(h => { if (h && h.posicao === 1 && motivarMesNome(h.mes)) { if (!vistoM.has(h.mes)) { vistoM.add(h.mes); meses.push({ periodo: motivarMesPeriodo(h.mes), chave: h.mes }); } } });
  return { semanas: semanas.filter(x => x.periodo), meses };
};
// Certificado 1754x1240 (A4 horizontal) em canvas: só nome da equipa, título, período e selo multeam.ch (nunca números nem jogadores).
const motivarCertificadoPng = ({ titulo, periodo, nome }) => new Promise(resolve => {
  try {
    const W = 1754, H = 1240;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    if (!g) { resolve(null); return; }
    const fonte = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
    const fundo = g.createLinearGradient(0, 0, 0, H); fundo.addColorStop(0, T.navy); fundo.addColorStop(1, "#0E1B2E");
    g.fillStyle = fundo; g.fillRect(0, 0, W, H);
    g.strokeStyle = T.yellow; g.lineWidth = 10; g.strokeRect(40, 40, W - 80, H - 80);
    g.lineWidth = 3; g.strokeRect(62, 62, W - 124, H - 124);
    g.textAlign = "center"; g.textBaseline = "middle";
    // selo
    g.beginPath(); g.arc(W / 2, 250, 130, 0, Math.PI * 2); g.fillStyle = T.yellow; g.fill();
    g.beginPath(); g.arc(W / 2, 250, 112, 0, Math.PI * 2); g.lineWidth = 4; g.strokeStyle = T.navy; g.stroke();
    g.fillStyle = T.navy; g.font = `800 40px ${fonte}`; g.fillText("multeam.ch", W / 2, 250);
    g.fillStyle = T.yellow; g.font = `700 44px ${fonte}`; g.fillText("CERTIFICADO", W / 2, 440);
    g.fillStyle = "#FFFFFF"; g.font = `800 110px ${fonte}`; g.fillText(String(titulo || "").slice(0, 30), W / 2, 560);
    g.fillStyle = "rgba(255,255,255,0.8)"; g.font = `600 40px ${fonte}`; g.fillText("atribuído a", W / 2, 670);
    const texto = String(nome || "Equipa anónima").slice(0, 80);
    let tam = 110, linhas = [];
    for (; tam >= 48; tam -= 8) {
      g.font = `800 ${tam}px ${fonte}`;
      linhas = []; let atual = "";
      texto.split(/\s+/).forEach(w => { const t = atual ? `${atual} ${w}` : w; if (g.measureText(t).width <= 1400 || !atual) atual = t; else { linhas.push(atual); atual = w; } });
      if (atual) linhas.push(atual);
      if (linhas.length <= 2 && linhas.every(l => g.measureText(l).width <= 1450)) break;
    }
    g.fillStyle = T.yellow;
    linhas.slice(0, 2).forEach((l, i) => g.fillText(l, W / 2, 790 + i * (tam + 12)));
    g.fillStyle = "#FFFFFF"; g.font = `700 64px ${fonte}`; g.fillText(String(periodo || "").slice(0, 30), W / 2, 1010);
    g.fillStyle = "rgba(255,255,255,0.75)"; g.font = `600 36px ${fonte}`; g.fillText("multeam.ch", W / 2, 1120);
    if (typeof c.toBlob === "function") c.toBlob(b => resolve(b || null), "image/png"); else resolve(null);
  } catch (e) { resolve(null); }
});
const motivarNomeCertificado = (d, team) => (d && d.mostrarNome === true && team && team.name) ? String(team.name) : "Equipa anónima";
const MotivarCertificado = ({ selo, nome, onClose }) => {
  const [url, setUrl] = React.useState("");
  const [blob, setBlob] = React.useState(null);
  const [msg, setMsg] = React.useState("");
  React.useEffect(() => {
    let vivo = true, u = "";
    motivarCertificadoPng({ titulo: selo.titulo, periodo: selo.periodo, nome }).then(b => {
      if (!vivo) return;
      if (!b) { setMsg("Não foi possível criar o certificado."); return; }
      try { u = URL.createObjectURL(b); setBlob(b); setUrl(u); } catch (e) { setMsg("Não foi possível criar o certificado."); }
    });
    return () => { vivo = false; if (u) { try { URL.revokeObjectURL(u); } catch (e) {} } };
  }, [selo.titulo, selo.periodo, nome]);
  const ficheiro = `multeam-${selo.tipo === "mes" ? "equipa-do-mes" : "equipa-da-semana"}.png`;
  const texto = `🏆 ${nome === "Equipa anónima" ? "Somos" : `${nome} é`} ${selo.tipo === "mes" ? "a equipa do mês" : "a equipa da semana"} no Multeam (${selo.periodo})! multeam.ch`;
  const descarregar = () => {
    if (!blob) return;
    try {
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = u; a.download = ficheiro;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(u); } catch (e) {} }, 4000);
    } catch (e) { setMsg("Não foi possível guardar a imagem."); }
  };
  const imprimir = () => {
    if (!url) return;
    try {
      const w = window.open("", "_blank");
      if (!w) { setMsg("Não foi possível abrir a impressão."); return; }
      w.document.write(`<!doctype html><title>Certificado multeam.ch</title><style>@page{size:A4 landscape;margin:0}html,body{margin:0}img{width:100%;display:block}</style><img src="${url}" onload="setTimeout(function(){window.print()},200)">`);
      w.document.close();
    } catch (e) { setMsg("Não foi possível abrir a impressão."); }
  };
  const b = { minHeight:44, minWidth:44, padding:"0 12px", borderRadius:22, border:`1.5px solid ${T.border}`, background:T.card, color:T.navy, fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" };
  return (
    <div data-motivar-certificado role="dialog" aria-label="Certificado" style={{ position:"fixed", inset:0, zIndex:700, background:T.bg, overflowY:"auto", padding:"12px 16px 40px" }}>
      <div style={{ maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
        <button type="button" data-certificado-fechar onClick={onClose} style={{ minHeight:44, minWidth:44, padding:"0 14px 0 8px", background:"none", border:"none", color:T.navy, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>← Voltar</button>
        <h2 style={{ margin:"4px 0 12px", fontSize:20, fontWeight:900, color:T.navy }}>🏆 {selo.titulo} · {selo.periodo}</h2>
        {url ? <img data-certificado-img src={url} alt={`Certificado ${selo.titulo} ${selo.periodo}`} style={{ width:"100%", maxWidth:720, height:"auto", display:"block", margin:"0 auto", borderRadius:10, border:`1.5px solid ${T.border}` }} /> : !msg && <p style={{ fontSize:13, color:T.sub }}>A criar o certificado…</p>}
        <div style={{ display:"flex", flexWrap:"wrap", gap:6, margin:"10px 0" }}>
          <button type="button" data-certificado-btn="whatsapp" onClick={() => motivarAbrir(motivarLinkWhatsApp(texto))} style={b}>WhatsApp</button>
          <button type="button" data-certificado-btn="facebook" onClick={() => motivarAbrir(motivarLinkFacebook())} style={b}>Facebook</button>
          <button type="button" data-certificado-btn="png" disabled={!blob} onClick={descarregar} style={b}>Descarregar PNG</button>
          <button type="button" data-certificado-btn="imprimir" disabled={!url} onClick={imprimir} style={b}>Imprimir / PDF</button>
        </div>
        {msg && <p data-certificado-erro style={{ margin:"4px 0 0", fontSize:12, color:T.brand }}>{msg}</p>}
      </div>
    </div>
  );
};
// Estado do cartão Motivar (fica na página inicial para a faixa e o cartão usarem os mesmos dados)
const useMotivarResumo = (team, token) => {
  const [d, setD] = React.useState(null);
  const [rev, setRev] = React.useState(0);
  React.useEffect(() => {
    let vivo = true;
    if (rev === 0) setD(null);
    if (!token || !team || !team.id) return undefined;
    rpcCall("motivar_resumo", { p_team_id: team.id }, token).then(j => { if (vivo) setD(motivarClean(j)); }).catch(() => { if (vivo && rev === 0) setD(null); });
    return () => { vivo = false; };
  }, [team && team.id, token, rev]);
  return [d, setD, React.useCallback(() => setRev(r => r + 1), [])];
};
// Faixa de UMA linha, só para a equipa que ganhou a semana/o mês (empate = as duas), logo por baixo do próximo treino.
// "Partilhar" abre os três botões na própria faixa; nunca há caixas extra.
const MotivarFaixa = ({ d, team }) => {
  const [aberta, setAberta] = React.useState(false);
  const [cert, setCert] = React.useState(false);
  React.useEffect(() => { setAberta(false); setCert(false); }, [team && team.id]);
  const selo = motivarSelo(d, false);
  if (!selo) return null;
  const mes = selo.tipo === "mes";
  const tipo = selo.tipo;
  const nome = (d.mostrarNome === true && team && team.name) ? String(team.name) : null;
  const bt = { minHeight:44, minWidth:44, padding:"0 10px", borderRadius:22, border:`1.5px solid ${T.border}`, background:T.card, color:T.navy, fontSize:12, fontWeight:800, cursor:"pointer", fontFamily:"inherit", flexShrink:0 };
  return (
    <div data-motivar-faixa={tipo} style={{ margin:"0 0 14px", padding:"2px 8px 2px 12px", background:"#FFF8E1", border:"1.5px solid #F2D675", borderRadius:12 }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6, minHeight:44, flexWrap:"wrap" }}>
        <span data-motivar-faixa-txt style={{ fontSize:12, fontWeight:800, color:T.navy, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis", minWidth:0, maxWidth:"100%", flex:"1 1 auto" }}>🏆 {selo.titulo}{selo.periodo ? ` · ${selo.periodo}` : ""} · multeam.ch</span>
        <span style={{ display:"flex", gap:6, flexShrink:0 }}>
          <button type="button" data-motivar-certificado-btn onClick={() => setCert(true)} style={bt}>Ver certificado</button>
          <button type="button" data-motivar-faixa-btn aria-expanded={aberta} onClick={() => setAberta(v => !v)} style={bt}>Partilhar</button>
        </span>
      </div>
      {aberta && <MotivarPartilha tipo={tipo} periodo={mes ? motivarMesNome(d.minhaMes.mes) : `Semana ${d.iso}`} nome={nome} proprio={true} />}
      {cert && <MotivarCertificado selo={motivarSelo(d, true)} nome={motivarNomeCertificado(d, team)} onClose={() => setCert(false)} />}
    </div>
  );
};
// Cartão da página inicial: no máximo 2 linhas (vencedores e a posição da própria equipa) e "Ver mais".
// "Ver mais" abre um ecrã à parte com o histórico, o arquivo, o interruptor do nome e (só super admin) ocultar/repor.
const MotivarCard = ({ d, setD, recarregar, team, token, isAdmin }) => {
  const [verMais, setVerMais] = React.useState(false);
  const [verHist, setVerHist] = React.useState(false);
  const [erro, setErro] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [verArq, setVerArq] = React.useState(false);
  const [verHonra, setVerHonra] = React.useState(false);
  React.useEffect(() => { setVerMais(false); setVerHist(false); setErro(""); setVerArq(false); setVerHonra(false); }, [team && team.id]);
  if (!d) return null;
  const nomes = d.vencedores.map(v => v.anonimo || !v.nome ? "Equipa anónima" : v.nome).join(" · ");
  const linha1 = [d.vencedores.length > 0 ? `${d.iso ? `Semana ${d.iso}: ` : ""}${nomes}` : "", d.mesVencedores.length > 0 ? `Mês de ${motivarMesNome(d.mes)}: ${motivarNomes(d.mesVencedores)}` : ""].filter(Boolean).join(" · ");
  const pos = (x, quando) => x ? `${x.posicao <= 3 ? motivarMedal(x.posicao) + " " : ""}${x.posicao}.º ${quando}${x.empate ? " (empate)" : ""}` : "";
  const linha2 = [pos(d.minha, "na semana"), pos(d.minhaMes, "no mês")].filter(Boolean).join(" · ");
  const mudarNome = async () => {
    if (busy || d.mostrarNome === null) return;
    const novo = !d.mostrarNome;
    setBusy(true); setErro("");
    try { await rpcCall("motivar_definir_nome", { p_team_id: team.id, p_mostrar: novo }, token); setD(x => x ? { ...x, mostrarNome: novo } : x); }
    catch (e) { setErro("Não foi possível guardar. Tenta outra vez."); }
    setBusy(false);
  };
  return (
    <>
      <div data-motivar style={{ marginBottom:12, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:14, padding:"10px 14px 2px" }}>
        {linha1 && <p data-motivar-linha1 style={{ margin:"0 0 4px", fontSize:14, fontWeight:800, color:T.navy, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>🏆 {linha1}</p>}
        {linha2 && <p data-motivar-linha2 style={{ margin:"0 0 2px", fontSize:14, fontWeight:700, color:T.text, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>A tua equipa: {linha2}</p>}
        <button type="button" data-motivar-mais-btn onClick={() => setVerMais(true)} style={{ display:"block", minHeight:44, background:"none", border:"none", padding:"0 2px", color:T.sub, fontSize:13, fontWeight:700, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit" }}>Ver mais</button>
      </div>
      {verMais && (
        <div data-motivar-mais role="dialog" aria-label="Motivar equipas" style={{ position:"fixed", inset:0, zIndex:600, background:T.bg, overflowY:"auto", padding:"12px 16px 40px" }}>
          <div style={{ maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
            <button type="button" data-motivar-voltar onClick={() => setVerMais(false)} style={{ minHeight:44, minWidth:44, padding:"0 14px 0 8px", background:"none", border:"none", color:T.navy, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>← Voltar</button>
            <h2 style={{ margin:"4px 0 12px", fontSize:20, fontWeight:900, color:T.navy }}>🏆 Motivar equipas</h2>
            <div style={{ background:T.card, border:`1.5px solid ${T.border}`, borderRadius:14, padding:"12px 14px" }}>
      {d.minha && d.minha.posicao === 1 && d.iso && (
        <div data-motivar-banner="semana" style={{ margin:"0 0 8px", padding:"8px 10px", background:"#FFF8E1", border:"1.5px solid #F2D675", borderRadius:10 }}>
          <p style={{ margin:"0 0 2px", fontSize:14, fontWeight:800, color:T.navy }}>🏆 Equipa da semana · multeam.ch</p>
          <MotivarPartilha tipo="semana" periodo={`Semana ${d.iso}`} nome={(d.mostrarNome === true && team && team.name) ? String(team.name) : null} proprio={true} />
        </div>
      )}
      {d.minhaMes && d.minhaMes.posicao === 1 && (
        <div data-motivar-banner="mes" style={{ margin:"0 0 8px", padding:"8px 10px", background:"#FFF8E1", border:"1.5px solid #F2D675", borderRadius:10 }}>
          <p style={{ margin:"0 0 2px", fontSize:14, fontWeight:800, color:T.navy }}>🏆 Equipa do mês · multeam.ch</p>
          <MotivarPartilha tipo="mes" periodo={motivarMesNome(d.minhaMes.mes)} nome={(d.mostrarNome === true && team && team.name) ? String(team.name) : null} proprio={true} />
        </div>
      )}
      {d.vencedores.length > 0 && (
        <p data-motivar-vencedor style={{ margin:"0 0 6px", fontSize:14, fontWeight:800, color:T.navy, overflowWrap:"anywhere" }}>🏆 {d.iso ? `Semana ${d.iso}: ` : ""}{nomes}</p>
      )}
      {d.minha && (
        <p data-motivar-minha style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:T.text }}>
          {d.minha.posicao <= 3 && <span style={{ fontSize:20 }}>{motivarMedal(d.minha.posicao)} </span>}
          A tua equipa: {d.minha.posicao}.º lugar{d.minha.empate ? " (empate)" : ""}{d.minha.iso ? ` · Semana ${d.minha.iso}` : ""}
        </p>
      )}
      {d.mesVencedores.length > 0 && (
        <p data-motivar-mes-vencedor style={{ margin:"0 0 6px", fontSize:14, fontWeight:800, color:T.navy, overflowWrap:"anywhere" }}>🏆 Mês de {motivarMesNome(d.mes)}: {motivarNomes(d.mesVencedores)}</p>
      )}
      {d.minhaMes && (
        <p data-motivar-mes-minha style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:T.text }}>
          {d.minhaMes.posicao <= 3 && <span style={{ fontSize:20 }}>{motivarMedal(d.minhaMes.posicao)} </span>}
          A tua equipa no mês: {d.minhaMes.posicao}.º lugar{d.minhaMes.empate ? " (empate)" : ""} · {motivarMesNome(d.minhaMes.mes)}
        </p>
      )}
      {(() => {
        const tr = motivarTrofeus(d);
        if (!tr.semanas.length && !tr.meses.length) return null;
        const nomeHonra = (d.mostrarNome === true && team && team.name) ? String(team.name) : "Equipa anónima";
        const n = (k, um, mais) => `${k} ${k === 1 ? um : mais}`;
        return (
          <div data-motivar-trofeus style={{ margin:"4px 0 8px", padding:"8px 10px", background:"#FFF8E1", border:"1.5px solid #F2D675", borderRadius:10 }}>
            <p data-motivar-trofeus-total style={{ margin:"0 0 4px", fontSize:14, fontWeight:800, color:T.navy }}>🏆 Troféus: {[tr.meses.length ? n(tr.meses.length, "mês", "meses") : "", tr.semanas.length ? n(tr.semanas.length, "semana", "semanas") : ""].filter(Boolean).join(" · ")} em 1.º lugar</p>
            <button type="button" data-motivar-honra-btn aria-expanded={verHonra} onClick={() => setVerHonra(v => !v)} style={{ minHeight:44, background:"none", border:"none", padding:"0 2px", color:T.sub, fontSize:13, fontWeight:700, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit" }}>
              {verHonra ? "Esconder o quadro de honra" : "Ver o quadro de honra"}
            </button>
            {verHonra && (
              <div data-motivar-honra style={{ marginTop:2 }}>
                {tr.meses.map(x => <p key={`m${x.chave}`} data-motivar-honra-linha style={{ margin:"3px 0", fontSize:13, color:T.text, overflowWrap:"anywhere" }}>🏆 Mês · {x.periodo} — {nomeHonra}</p>)}
                {tr.semanas.map(x => <p key={`s${x.chave}`} data-motivar-honra-linha style={{ margin:"3px 0", fontSize:13, color:T.text, overflowWrap:"anywhere" }}>🏆 Semana · {x.periodo} — {nomeHonra}</p>)}
              </div>
            )}
          </div>
        );
      })()}
      {(d.historico.length > 0 || d.historicoMeses.length > 0) && (
        <button type="button" data-motivar-hist onClick={() => setVerHist(v => !v)} style={{ minHeight:44, background:"none", border:"none", padding:"0 2px", color:T.sub, fontSize:13, fontWeight:700, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit" }}>
          {verHist ? "Esconder o meu histórico" : "Ver o meu histórico"}
        </button>
      )}
      {verHist && (
        <div data-motivar-hist-lista style={{ marginTop:2 }}>
          {d.historico.map((h, i) => (
            <p key={i} style={{ margin:"3px 0", fontSize:13, color:T.sub }}>{h.iso ? `Semana ${h.iso}` : h.semana} — {h.posicao <= 3 ? `${motivarMedal(h.posicao)} ${h.posicao}.º` : `${h.posicao}.º`}{h.empate ? " (empate)" : ""}</p>
          ))}
          {d.historicoMeses.map((h, i) => (
            <p key={`m${i}`} style={{ margin:"3px 0", fontSize:13, color:T.sub }}>Mês de {motivarMesNome(h.mes)} — {h.posicao <= 3 ? `${motivarMedal(h.posicao)} ${h.posicao}.º` : `${h.posicao}.º`}{h.empate ? " (empate)" : ""}</p>
          ))}
        </div>
      )}
      <button type="button" data-motivar-arq-btn onClick={() => setVerArq(v => !v)} style={{ display:"block", minHeight:44, background:"none", border:"none", padding:"0 2px", color:T.sub, fontSize:13, fontWeight:700, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit" }}>
        {verArq ? "Esconder o arquivo dos vencedores" : "Ver o arquivo dos vencedores"}
      </button>
      {verArq && <MotivarArquivo token={token} onChanged={() => recarregar()} />}
      {isAdmin && d.mostrarNome !== null && (
        <label data-motivar-nome style={{ display:"flex", alignItems:"center", gap:10, minHeight:44, marginTop:6, fontSize:13, color:T.text, cursor:"pointer" }}>
          <input type="checkbox" checked={d.mostrarNome} disabled={busy} onChange={mudarNome} style={{ width:20, height:20 }} />
          <span>Mostrar o nome da equipa quando ganhar</span>
        </label>
      )}
      {erro && <p data-motivar-erro style={{ margin:"4px 0 0", fontSize:12, color:T.brand }}>{erro}</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
const HomeTab = ({ appStatus, motivarToken, noticeUserId, team, fines, members, expenses, trainings, isAdmin, onAddFine, onSelectMember, fineTypes, presences, myMember, onSetPresence }) => {
  const money = useMoney();
  const tf = fines.filter(f => f.teamId===team.id);
  const [showTabela, setShowTabela] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false); // lista de devedores: estado no topo (um hook dentro de um 'return null' condicional rebentava o ecrã quando surgia a primeira multa por pagar)
  const fc = useForecast(team, trainings.filter(t=>t.teamId===team.id));
  const [motD, setMotD, motRecarregar] = useMotivarResumo(team, motivarToken);
  const [verRanking, setVerRanking] = React.useState(false); // ranking: do 4.º em diante fechado por defeito
  const [verTodasMultas, setVerTodasMultas] = React.useState(false); // multas recentes: só os 3 primeiros grupos
  React.useEffect(() => { setVerRanking(false); setVerTodasMultas(false); }, [team && team.id]);
  const collected = tf.filter(f=>f.paid).reduce((s,f)=>s+f.amount,0);
  const pending = tf.filter(f=>!f.paid).reduce((s,f)=>s+f.amount,0);
  const spent = expenses.filter(e=>e.teamId===team.id).reduce((s,e)=>s+Math.abs(e.amount),0);
  const balance = collected - spent;
  // Sort fines by member rank (most debt first), then by date desc within same member
  const memberRank = members
    .filter(m=>m.teamId===team.id)
    .map(m=>({ id:m.id, unpaid: tf.filter(f=>f.memberId===m.id&&!f.paid).reduce((s,f)=>s+f.amount,0) }))
    .sort((a,b)=>b.unpaid-a.unpaid)
    .reduce((acc,m,i)=>({...acc,[m.id]:i}),{});
  const recent = [...tf].sort((a,b)=>{
    const rankDiff = (memberRank[a.memberId]??99) - (memberRank[b.memberId]??99);
    if (rankDiff !== 0) return rankDiff;
    return byDayDesc(a, b);
  });
  const upcoming = trainings.filter(t=>t.teamId===team.id&&t.type!=="recorrente"&&!isPast(t.date)).sort((a,b)=>new Date(a.date)-new Date(b.date)).slice(0,2);
  const recurring = trainings.filter(t=>t.teamId===team.id&&t.type==="recorrente");
  const gm = id => members.find(m=>m.id===id);
  return (
    <div className="mt-inicio" style={{ padding:"16px 16px 100px" }}>
      <StatusBanner status={appStatus} where="inicio" />
      <div style={{ background:`linear-gradient(135deg, ${team.color}, ${team.color}cc)`, borderRadius:22, padding:"16px 20px 14px", marginBottom:10, color:"#fff", boxShadow:`0 6px 24px ${team.color}44` }}>
        <p style={{ margin:0, fontSize:12, opacity:0.7, fontWeight:600, textTransform:"uppercase" }}>Caixa · {team.season}</p>
        <p style={{ margin:"0 0 10px", fontSize:44, fontWeight:900, letterSpacing:-2, lineHeight:1.1 }}>{money(balance)}</p>
        <div style={{ display:"flex" }}>
          {[["Recebido",(collected>0?`+${money(collected)}`:money(collected)),"#fff"],["Por pagar",money(pending),"#FFF4F4"],["Despesas",(spent>0?`-${money(spent)}`:money(spent)),"rgba(255,255,255,0.65)"]].map(([l,v,c],i,arr)=>(
            <div key={i} style={{ flex:1, borderRight:i<arr.length-1?"1px solid rgba(255,255,255,0.25)":"none", paddingRight:i<arr.length-1?12:0, paddingLeft:i>0?12:0 }}>
              <p style={{ margin:0, fontSize:10, opacity:0.65, textTransform:"uppercase" }}>{l}</p>
              <p style={{ margin:0, fontSize:17, fontWeight:700, color:c }}>{v}</p>
            </div>
          ))}
        </div>
      </div>
      <TacticNotice userId={noticeUserId} />
      {(() => {
        if (!myMember || myMember.unavailable || !onSetPresence) return null;
        const ev = nextPresenceEvent(trainings, team.id);
        if (!ev || (presences && presences[ev.t.id] && presences[ev.t.id][myMember.id])) return null;
        const btn = (label, color, status) => (
          <button onClick={() => onSetPresence(ev.t.id, myMember.id, status)} style={{ padding:"6px 14px", borderRadius:18, border:`1.5px solid ${color}`, background:"transparent", color, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{label}</button>
        );
        return (
          <div style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:14, padding:"10px 14px", marginBottom:10 }}>
            <p style={{ margin:0, fontWeight:700, fontSize:15 }}>{presenceTitle(ev)}</p>
            <p data-event-date style={{ margin:"1px 0 0", fontSize:13, fontWeight:600, color:T.sub }}>📅 {eventDateShort(ev.day)}</p>
            {ev.t.location && <p style={{ margin:"1px 0 0", fontSize:13, color:T.sub }}>📍 {ev.t.location}</p>}
            <TacticLine t={ev.t} team={team} />
            <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:10 }}>
              <span style={{ fontSize:14, fontWeight:600, flex:1 }}>Vais?</span>
              {btn("✓ Sim", T.green, "present")}
              {btn("✗ Não", "#C94F00", "absent")}
            </div>
          </div>
        );
      })()}
      <MotivarFaixa d={motD} team={team} />
      {isAdmin && (
        <button onClick={onAddFine} style={{ width:"100%", background:"#C62828", color:"#fff", border:"none", borderRadius:14, padding:"13px", fontSize:16, fontWeight:800, cursor:"pointer", marginBottom:8, fontFamily:"inherit" }}>🟥 Atribuir multa</button>
      )}
      <button onClick={() => setShowTabela(true)} style={{ width:"100%", minHeight:44, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:14, padding:"10px", fontSize:14, fontWeight:700, cursor:"pointer", marginBottom:12, fontFamily:"inherit", color:T.text, display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
        📋 Tabela de multas & devedores
      </button>
      {showTabela && <TabelaMultasModal team={team} fineTypes={fineTypes||[]} fines={fines} members={members} onClose={()=>setShowTabela(false)} />}

      {/* Devedores */}
      {(() => {
        const tm = members.filter(m=>m.teamId===team.id);
        const devedores = tm.map(m => ({
          ...m,
          unpaid: tf.filter(f=>f.memberId===m.id&&!f.paid).reduce((s,f)=>s+f.amount,0),
          fines: tf.filter(f=>f.memberId===m.id&&!f.paid)
        })).filter(m=>m.unpaid>0).sort((a,b)=>b.unpaid-a.unpaid)
          // membros removidos com multas por pagar: no fim, como "Nome (removido)" (as multas e o dinheiro ficam na equipa)
          .concat(fineGrupos(tf.filter(f=>fineSemMembro(f)&&!f.paid), gm).filter(g=>g.unpaid>0).sort((a,b)=>b.unpaid-a.unpaid).map(g => ({ id:g.key, name:g.name, initials:g.initials, avatarUrl:null, unpaid:g.unpaid, fines:g.fines, removed:true })));
        if (!devedores.length) return null;
        const visible = showAll ? devedores : devedores.slice(0, 3);
        const hidden = devedores.length - 3;
        return (
          <div style={{ marginBottom:12 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:8, marginBottom:8, padding:"8px 14px", background:`${T.brand}10`, borderRadius:12 }}>
              <span style={{ fontSize:18 }}>🚨</span>
              <p style={{ margin:0, fontSize:13, fontWeight:800, color:T.brand, textTransform:"uppercase", letterSpacing:1.5 }}>Devedores</p>
            </div>
            {visible.map((m,i) => (
              <DevedorCard key={m.id} member={m} isTop={i===0} color={team.color} onOpen={()=>!m.removed&&onSelectMember&&onSelectMember(m)} />
            ))}
            {!showAll && hidden > 0 && (
              <button onClick={() => setShowAll(true)} style={{ width:"100%", background:T.card, border:`1px solid ${T.border}`, borderRadius:12, padding:"11px", fontSize:13, fontWeight:700, cursor:"pointer", color:T.sub, fontFamily:"inherit" }}>
                +{hidden} devedor{hidden!==1?"es":""} — ver todos
              </button>
            )}
            {showAll && devedores.length > 3 && (
              <button onClick={() => setShowAll(false)} style={{ width:"100%", background:"transparent", border:"none", padding:"8px", fontSize:12, cursor:"pointer", color:T.sub, fontFamily:"inherit" }}>
                ▲ Mostrar menos
              </button>
            )}
          </div>
        );
      })()}

      <MotivarCard d={motD} setD={setMotD} recarregar={motRecarregar} team={team} token={motivarToken} isAdmin={isAdmin} />

      {/* Aniversariantes do mês */}
      {(() => {
        const now = new Date();
        const currentMonth = now.getMonth() + 1;
        const today = now.getDate();
        const MONTHS_PT = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
        const tm = members.filter(m => m.teamId===team.id && m.birthday);
        const bdays = tm.map(m => {
          const [,mm,dd] = (m.birthday||"").split("-").map(Number);
          return { ...m, bMonth:mm, bDay:dd };
        }).filter(m => m.bMonth === currentMonth).sort((a,b) => a.bDay - b.bDay);
        if (!bdays.length) return null;
        return (
          <div style={{ marginBottom:10, background:"#FFF8E7", borderRadius:10, padding:"6px 12px" }}>
            <div style={{ display:"flex", alignItems:"center", gap:5, marginBottom:6 }}>
              <span style={{ fontSize:12 }}>🎂</span>
              <p style={{ margin:0, fontSize:10, fontWeight:800, color:"#B8860B", textTransform:"uppercase", letterSpacing:0.8 }}>Aniversariantes de {MONTHS_PT[currentMonth-1]}</p>
            </div>
            <div style={{ display:"flex", gap:6, overflowX:"auto", paddingBottom:2 }}>
              {bdays.map(m => {
                const isToday = m.bDay === today;
                return (
                  <div key={m.id} style={{ flexShrink:0, display:"flex", alignItems:"center", gap:5, background:isToday?"linear-gradient(135deg,#FF6B35,#FFB347)":"#fff", borderRadius:16, padding:"4px 8px 4px 4px", border:isToday?"none":"1px solid #FFE0A0" }}>
                    {m.avatarUrl
                      ? <ZoomPhoto src={m.avatarUrl} name={m.name} style={{ width:22, height:22, borderRadius:11, objectFit:"cover" }} />
                      : <div style={{ width:22, height:22, borderRadius:11, background:isToday?"rgba(255,255,255,0.3)":team.color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:8, fontWeight:800 }}>{m.initials}</div>
                    }
                    <span style={{ fontSize:11, fontWeight:700, color:isToday?"#fff":"#8B6914", whiteSpace:"nowrap" }}>{m.name.split(" ")[0]}</span>
                    <span style={{ fontSize:10, fontWeight:800, color:isToday?"rgba(255,255,255,0.9)":"#B8860B", whiteSpace:"nowrap", background:isToday?"rgba(255,255,255,0.2)":"#FFE0A0", borderRadius:6, padding:"1px 5px" }}>{isToday?"🎉":`${m.bDay} ${MONTHS_PT[currentMonth-1]}`}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Full Ranking */}
      {(() => {
        const tm = members.filter(m => m.teamId===team.id);
        const ranked = tm.map(m => ({
          ...m,
          unpaid: fines.filter(f=>f.teamId===team.id&&f.memberId===m.id&&!f.paid).reduce((s,f)=>s+f.amount,0),
          paid: fines.filter(f=>f.teamId===team.id&&f.memberId===m.id&&f.paid).reduce((s,f)=>s+f.amount,0)
        })).sort((a,b)=>b.paid-a.paid||b.unpaid-a.unpaid);

        if (ranked.length < 1) return null;

        // Build podium correctly for 1, 2 or 3+ members
        let podiumItems = [];
        if (ranked.length === 1) {
          podiumItems = [{ m: ranked[0], place: 1, medal: "🥇", h: 108, sz: 56 }];
        } else if (ranked.length === 2) {
          podiumItems = [
            { m: ranked[1], place: 2, medal: "🥈", h: 76, sz: 44 },
            { m: ranked[0], place: 1, medal: "🥇", h: 108, sz: 56 },
          ];
        } else {
          podiumItems = [
            { m: ranked[1], place: 2, medal: "🥈", h: 76, sz: 44 },
            { m: ranked[0], place: 1, medal: "🥇", h: 108, sz: 56 },
            { m: ranked[2], place: 3, medal: "🥉", h: 56, sz: 38 },
          ];
        }
        const rest = ranked.slice(3);
        const PLACE_COLORS = { 1: "#FFD700", 2: "#B8C4D0", 3: "#C8854A" };
        const PLACE_GRAD   = { 1: "linear-gradient(135deg,#FFD700,#FFA500)", 2: "linear-gradient(135deg,#C8D6E0,#8FA3B0)", 3: "linear-gradient(135deg,#CD7F32,#9B5E1F)" };
        const AVATAR_GRAD  = { 1: "linear-gradient(135deg,#FFD700,#FF8C00)", 2: "linear-gradient(135deg,#B0BEC5,#607D8B)", 3: "linear-gradient(135deg,#CD7F32,#795548)" };

        return (
          <div style={{ marginBottom:12 }}>
            <p style={{ margin:"0 0 8px", fontSize:12, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:1 }}>🏆 Ranking de multas pagas</p>
            <div style={{ background:`linear-gradient(160deg,#1a1a2e,#16213e)`, borderRadius:18, padding:"20px 12px 8px" }}>
              <div style={{ display:"flex", alignItems:"flex-end", justifyContent:"center", gap:8 }}>
                {podiumItems.map(({ m, place, medal, h, sz }) => {
                  const isFirst = place === 1;
                  const pc = PLACE_COLORS[place];
                  const ag = AVATAR_GRAD[place];
                  const pg = PLACE_GRAD[place];
                  const paidAmt = m.paid || 0;
                  const unpaidAmt = m.unpaid || 0;
                  return (
                    <div key={m.id} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
                      <span style={{ fontSize:isFirst?36:24 }}>{medal}</span>
                      {m.avatarUrl
                        ? <ZoomPhoto src={m.avatarUrl} name={m.name} style={{ width:sz, height:sz, borderRadius:sz/2, objectFit:"cover", border:`3px solid ${pc}`, boxShadow:`0 4px 20px ${pc}66`, flexShrink:0 }} />
                        : <div style={{ width:sz, height:sz, borderRadius:sz/2, background:ag, border:`3px solid ${pc}`, display:"flex", alignItems:"center", justifyContent:"center", color:place===3?"#fff":"#10151f", textShadow:place===3?"0 1px 2px rgba(0,0,0,0.65)":"none", fontWeight:900, fontSize:sz*0.3, boxShadow:`0 4px 20px ${pc}66` }}>{m.initials}</div>
                      }
                      <p style={{ margin:0, fontWeight:700, fontSize:isFirst?14:12, textAlign:"center", maxWidth:90, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", color:"#fff" }}>{m.name.split(" ")[0]}</p>
                      <div style={{ background: paidAmt>0?`${pc}30`:"rgba(255,255,255,0.08)", border:`1px solid ${paidAmt>0?pc:"rgba(255,255,255,0.1)"}`, borderRadius:10, padding:"5px 12px" }}>
                        <p style={{ margin:0, fontWeight:900, fontSize:isFirst?18:14, color: paidAmt>0?pc:"rgba(255,255,255,0.4)" }}>
                          {paidAmt>0?money(paidAmt):unpaidAmt>0?`${money(unpaidAmt)} deve`:"✓"}
                        </p>
                      </div>
                      <div style={{ width:"100%", height:h, background:pg, borderRadius:"10px 10px 0 0", marginTop:6, display:"flex", alignItems:"center", justifyContent:"center", opacity:0.9 }}>
                        <p style={{ margin:0, fontWeight:900, fontSize:isFirst?32:24, color:"rgba(0,0,0,0.25)" }}>{place}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {rest.length > 0 && (() => {
              // do 4.º em diante: bloco fechado por defeito (nada é removido; fica a um toque). Fechado, mostra a posição de quem está a ver (se for do 4.º em diante).
              const meuIdx = myMember ? ranked.findIndex(x => x.id === myMember.id) : -1;
              const eu = meuIdx >= 3 ? ranked[meuIdx] : null;
              return (
                <div data-ranking-resto>
                  {!verRanking && eu && (
                    <p data-ranking-tu style={{ margin:"8px 2px 0", fontSize:14, fontWeight:700, color:T.text }}>Tu: {meuIdx + 1}.º · {eu.unpaid>0 ? money(eu.unpaid) : "✓"}</p>
                  )}
                  <button type="button" data-ranking-mais aria-expanded={verRanking} onClick={() => setVerRanking(v => !v)} style={{ width:"100%", minHeight:44, marginTop:6, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:12, padding:"0 12px", fontSize:14, fontWeight:700, color:T.navy, cursor:"pointer", fontFamily:"inherit" }}>
                    {verRanking ? "Esconder" : (ranked.length === 4 ? "Ver o 4.º" : `Ver do 4.º ao ${ranked.length}.º`)}
                  </button>
                  {verRanking && rest.map((m, i) => (
                    <div key={m.id} style={{ background:T.card, borderRadius:12, padding:"8px 14px", marginTop:5, display:"flex", alignItems:"center", gap:10 }}>
                      <span style={{ fontSize:15, width:28, textAlign:"center", color:T.sub, fontWeight:700 }}>{i+4}</span>
                      <div style={{ width:30, height:30, borderRadius:15, background:T.bg, border:`2px solid ${T.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, fontSize:11, color:T.sub, flexShrink:0 }}>{m.initials}</div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <p style={{ margin:0, fontWeight:600, fontSize:15, overflowWrap:"anywhere" }}>{m.name}</p>
                        {m.paid>0 && <p data-rank-pago style={{ margin:"1px 0 0", fontSize:12, fontWeight:600, color:T.sub }}>{money(m.paid)}</p>}
                      </div>
                      <p style={{ margin:0, fontWeight:800, fontSize:15, flexShrink:0, whiteSpace:"nowrap", color:m.unpaid>0?T.brand:T.sub }}>{m.unpaid>0?money(m.unpaid):"✓"}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        );
      })()}
      {(upcoming.length > 0 || recurring.length > 0) && (
        <>
          <Sec label="Próximos" />
          {recurring.map(t => (
            <div key={t.id} data-proximo={t.id} data-tipo-evento="recorrente" style={{ background:T.card, borderRadius:14, padding:"9px 12px", marginBottom:6, display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:44, height:44, borderRadius:10, background:`${team.color}18`, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, fontSize:22 }}>🔄</div>
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontWeight:700, fontSize:15 }}>{(t.days||[]).map(d=>DAYS_PT[d]).join(", ")} · {t.time}</p>
                {eventDateShort(parseEventDay(nextOccurrence(t.days, t.time))) && <p data-event-date style={{ margin:0, fontSize:13, fontWeight:600, color:T.sub }}>Próximo: {eventDateShort(parseEventDay(nextOccurrence(t.days, t.time)))}</p>}
                <p style={{ margin:0, fontSize:13, color:T.sub }}>📍 {t.location}{fcText(fc[t.id])}</p>
                <TacticLine t={t} team={team} />
              </div>
              <TipoTag tipo="treino" />
            </div>
          ))}
          {upcoming.map(t => (
            <div key={t.id} data-proximo={t.id} data-tipo-evento={t.type} style={{ background:T.card, borderRadius:14, padding:"9px 12px", marginBottom:6, display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:44, height:44, borderRadius:10, background:`${team.color}18`, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                <p style={{ margin:0, fontSize:18, fontWeight:900, color:team.color, lineHeight:1 }}>{new Date(t.date+"T00:00:00").getDate()}</p>
                <p style={{ margin:0, fontSize:10, color:team.color, fontWeight:700 }}>{new Date(t.date+"T00:00:00").toLocaleDateString("pt-PT",{month:"short"}).toUpperCase()}</p>
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontWeight:700, fontSize:15, overflowWrap:"anywhere" }}>{t.type==="jogo"?`⚽ vs ${t.opponent}`:"🕐"} {t.time}<span data-event-date style={{ fontWeight:600, color:T.sub }}> · {eventDateShort(parseEventDay(t.date))}</span></p>
                <p style={{ margin:0, fontSize:13, color:T.sub }}>📍 {t.location}{fcText(fc[t.id])}</p>
                <TacticLine t={t} team={team} />
              </div>
              <TipoTag tipo={t.type==="jogo"?"jogo":"treino"} />
            </div>
          ))}
        </>
      )}
      <Sec label="Multas recentes" />
      {recent.length === 0 && <p style={{ color:T.sub, textAlign:"center", padding:"16px 0" }}>Sem multas ainda 🎉</p>}
      {(() => {
        const grupos = fineGrupos(recent, gm);
        const vis = verTodasMultas ? grupos : grupos.slice(0, 3);
        return (
          <>
            {vis.map(g => (
              <FineGroupHome key={g.key} group={g} color={team.color} />
            ))}
            {grupos.length > 3 && (
              <button type="button" data-multas-mais aria-expanded={verTodasMultas} onClick={() => setVerTodasMultas(v => !v)} style={{ width:"100%", minHeight:44, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:12, padding:"0 12px", fontSize:14, fontWeight:700, color:T.navy, cursor:"pointer", fontFamily:"inherit" }}>
                {verTodasMultas ? "Mostrar menos" : `Ver todas (${grupos.length})`}
              </button>
            )}
          </>
        );
      })()}
    </div>
  );
};

const FinesTab = ({ team, fines, members, isAdmin, onAddFine, onTogglePaid, onDeleteFine, onEditFine, onSelectMember }) => {
  const money = useMoney();
  const [filter, setFilter] = useState("all");
  const [collapsedMonths, setCollapsedMonths] = useState({});
  const tf = fines.filter(f=>f.teamId===team.id);
  const gm = id => members.find(m=>m.id===id);
  // vista por mês: só o mês corrente (dia local) abre por defeito; a escolha do utilizador fica por mês; ao trocar de equipa volta ao defeito
  const hojeLocal = todayLocal();
  const mesAtualKey = `${MESES_PT[+hojeLocal.slice(5, 7) - 1]} de ${hojeLocal.slice(0, 4)}`;
  const mesFechado = m => (m in collapsedMonths) ? collapsedMonths[m] : m !== mesAtualKey;
  const toggleMonth = m => setCollapsedMonths(p => ({ ...p, [m]: !mesFechado(m) }));
  useEffect(() => { setCollapsedMonths({}); }, [team.id]);

  // Fine card with admin actions
  const FineCard = ({ f }) => {
    const m = gm(f.memberId);
    return (
      <div style={{ background:T.card, borderRadius:12, padding:"8px 12px", marginBottom:5, display:"flex", alignItems:"center", gap:10, borderLeft:`3px solid ${f.paid?T.green:T.brand}` }}>
        <span onClick={() => m && onSelectMember(m)} style={{ fontSize:24, flexShrink:0, cursor:"pointer" }}><FineIcon icon={f.emoji} size={24} /></span>
        <div className="mt-hover" style={{ flex:1, minWidth:0, cursor:"pointer" }} onClick={() => m && onSelectMember(m)}>
          <p style={{ margin:0, fontSize:13, color:T.sub, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.reason}</p>
          <p style={{ margin:0, fontSize:11, color:T.sub }}>{fmtDay(f.date)}</p>
        </div>
        <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", gap:4, flexShrink:0 }}>
          <p style={{ margin:0, fontWeight:900, fontSize:16, color:f.paid?T.green:T.brand }}>{money(f.amount)}</p>
          {isAdmin && <button onClick={() => onTogglePaid(f.id)} style={{ padding:"3px 8px", borderRadius:7, border:`1.5px solid ${f.paid?T.green:T.brand}`, background:"transparent", color:f.paid?T.green:T.brand, fontSize:11, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{f.paid?"✓":"Pagar"}</button>}
          {isAdmin && onEditFine && <button onClick={() => onEditFine(f)} style={{ padding:"2px 6px", borderRadius:7, border:`1.5px solid ${T.sub}`, background:"transparent", color:T.sub, fontSize:10, cursor:"pointer", fontFamily:"inherit" }}>✏️</button>}
          {isAdmin && onDeleteFine && <button onClick={() => { if(window.confirm("Apagar?")) onDeleteFine(f.id); }} style={{ padding:"2px 6px", borderRadius:7, border:"1.5px solid #888", background:"transparent", color:"#888", fontSize:10, cursor:"pointer", fontFamily:"inherit" }}>🗑️</button>}
        </div>
      </div>
    );
  };

  if (filter === "month") {
    // Vista por mês
    const byMonth = {};
    [...tf].sort(byDayDesc).forEach(f => {
      const day = localDay(f.date); // timestamp completo cai no mês do dia local; sem data (ou inválida) fica no fim
      const key = day ? `${MESES_PT[+day.slice(5, 7) - 1]} de ${day.slice(0, 4)}` : "Sem data";
      if (!byMonth[key]) byMonth[key] = [];
      byMonth[key].push(f);
    });
    return (
      <div style={{ padding:"14px 16px 100px" }}>
        <div style={{ display:"flex", gap:8, marginBottom:16, overflowX:"auto", paddingBottom:4 }}>
          <Chip active={false} color={team.color} onClick={() => setFilter("all")}>Todas ({tf.length})</Chip>
          <Chip active={false} color={T.brand}    onClick={() => setFilter("unpaid")}>Por pagar ({tf.filter(f=>!f.paid).length})</Chip>
          <Chip active={false} color={T.green}    onClick={() => setFilter("paid")}>Pagas ({tf.filter(f=>f.paid).length})</Chip>
          <Chip active={true}  color={T.navy}     onClick={() => setFilter("month")}>📅 Por mês</Chip>
        </div>
        {Object.entries(byMonth).map(([month, mfines]) => {
          const isCol = mesFechado(month);
          const total = mfines.reduce((s,f)=>s+f.amount,0);
          const unpaid = mfines.filter(f=>!f.paid).reduce((s,f)=>s+f.amount,0);
          return (
            <div key={month}>
              <button onClick={()=>toggleMonth(month)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, background:"transparent", border:"none", cursor:"pointer", padding:"12px 0 8px", fontFamily:"inherit" }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <span style={{ fontSize:14, fontWeight:900, color:team.color, textTransform:"uppercase", letterSpacing:0.5 }}>{month}</span>
                  <span style={{ fontSize:12, color:T.sub }}>{mfines.length} multa{mfines.length!==1?"s":""}</span>
                  {unpaid>0 ? <span style={{ fontSize:12, color:T.brand, fontWeight:700 }}>· {money(unpaid)} por pagar</span> : <span style={{ fontSize:12, color:T.green, fontWeight:700 }}>· tudo pago ✓</span>}
                </div>
                <span style={{ fontSize:14, color:T.sub }}>{isCol?"▶":"▼"}</span>
              </button>
              {!isCol && (() => {
                // Group by member within month
                return fineGrupos(mfines, gm).map(g => (
                  <FineGroupHome key={g.key} group={g} color={team.color} renderFine={f => <FineCard key={f.id} f={f} />} />
                ));
              })()}
            </div>
          );
        })}
        {isAdmin && <button onClick={onAddFine} style={{ position:"fixed", bottom:76, right:"max(20px, calc((100vw - var(--mt-w, 480px)) / 2 + 20px))", width:56, height:56, borderRadius:28, background:T.brand, border:"none", color:"#fff", fontSize:30, cursor:"pointer", boxShadow:`0 4px 20px ${T.brand}55`, display:"flex", alignItems:"center", justifyContent:"center" }}>+</button>}
      </div>
    );
  }

  // Vista por membro (default)
  const filtered = tf.filter(f=>filter==="all"||(filter==="unpaid"?!f.paid:f.paid)).sort(byDayDesc);
  const grouped = fineGrupos(filtered, gm);

  return (
    <div style={{ padding:"14px 16px 100px" }}>
      <div style={{ display:"flex", gap:8, marginBottom:16, overflowX:"auto", paddingBottom:4 }}>
        <Chip active={filter==="all"}    color={team.color} onClick={() => setFilter("all")}>Todas ({tf.length})</Chip>
        <Chip active={filter==="unpaid"} color={T.brand}    onClick={() => setFilter("unpaid")}>Por pagar ({tf.filter(f=>!f.paid).length})</Chip>
        <Chip active={filter==="paid"}   color={T.green}    onClick={() => setFilter("paid")}>Pagas ({tf.filter(f=>f.paid).length})</Chip>
        <Chip active={filter==="month"}  color={T.navy}     onClick={() => setFilter("month")}>📅 Por mês</Chip>
      </div>
      {filtered.length===0 && <p style={{ textAlign:"center", color:T.sub, padding:40 }}>Sem multas 🙌</p>}
      {grouped.map(g => (
        <FineGroupHome key={g.key} group={g} color={team.color} renderFine={f => <FineCard key={f.id} f={f} />} />
      ))}
      {isAdmin && <button onClick={onAddFine} style={{ position:"fixed", bottom:76, right:"max(20px, calc((100vw - var(--mt-w, 480px)) / 2 + 20px))", width:56, height:56, borderRadius:28, background:T.brand, border:"none", color:"#fff", fontSize:30, cursor:"pointer", boxShadow:`0 4px 20px ${T.brand}55`, display:"flex", alignItems:"center", justifyContent:"center" }}>+</button>}
    </div>
  );
};

// ── TREINOS PAGE (full-screen) ────────────────────────────────
// ── TREINOS COMPONENTS (module-level = no remount on parent render) ──
const PresCounter = ({ count, color }) => (
  <div style={{ width:26, height:26, borderRadius:7, background:color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:13, fontWeight:800 }}>{count}</div>
);

const PresBar = ({ t, presences, myMember, team, members, onSetPresence, isAdmin }) => {
  const [expanded, setExpanded] = React.useState(false);
  const pres = presences[t.id] || {};
  const tm = sortMembers(members.filter(m => m.teamId === team.id), true);
  const ok = Object.values(pres).filter(s=>s==="present").length;
  const no = Object.values(pres).filter(s=>s==="absent").length;
  const unav = tm.filter(m => m.unavailable && !pres[m.id]).length; // indisponíveis sem resposta gravada
  const pend = tm.length - ok - no - unav;
  const me = pres[myMember?.id];
  // só leitura: nomes de quem ainda não respondeu (sem botões, sem notificações). Admin; no modo leitura do super admin (onSetPresence nulo) aparece igual
  const semResposta = (isAdmin || !onSetPresence) ? tm.filter(m => !pres[m.id] && !m.unavailable) : [];
  return (
    <div style={{ paddingTop:10, marginTop:8, borderTop:`1px solid ${T.border}` }}>
      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
        <PresCounter count={ok}   color={T.green} />
        <PresCounter count={no}   color="#C94F00" />
        <PresCounter count={pend} color={T.sub} />
        {unav > 0 && <div title="Indisponíveis" style={{ minWidth:26, height:26, padding:"0 6px", boxSizing:"border-box", borderRadius:7, background:"#7B6CD9", display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:12, fontWeight:800, gap:3 }}>🤕 {unav}</div>}
        <button onClick={() => setExpanded(e=>!e)} style={{ background:"none", border:`1px solid ${T.border}`, borderRadius:8, padding:"3px 8px", fontSize:11, color:T.sub, cursor:"pointer", fontFamily:"inherit", flexShrink:0 }}>{expanded ? "▲" : "▼ Ver"}</button>
        {!isPast(t.date) && myMember && (
          <div style={{ marginLeft:"auto", display:"flex", gap:6 }}>
            <button onClick={() => onSetPresence(t.id, myMember.id, me==="present" ? null : "present")} style={{ padding:"6px 12px", minHeight:44, borderRadius:18, border:`1.5px solid ${T.green}`, background:me==="present"?T.green:"transparent", color:me==="present"?"#fff":T.green, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>✓ Presente</button>
            <button onClick={() => onSetPresence(t.id, myMember.id, me==="absent" ? null : "absent")} style={{ padding:"6px 12px", minHeight:44, borderRadius:18, border:`1.5px solid #C94F00`, background:me==="absent"?"#C94F00":"transparent", color:me==="absent"?"#fff":"#C94F00", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>✗ Ausente</button>
          </div>
        )}
      </div>
      {expanded && (
        <div style={{ marginTop:10, display:"flex", flexDirection:"column", gap:5 }}>
          <MinList dataId="presencas" itens={tm} vis={5} resetKey={team.id} placeholder="Pesquisar jogador…"
            filtrar={(m, q) => minNorm(m.name).includes(q)}
            chips={[{ id:"sim", label:"Presentes", test:m => pres[m.id]==="present" }, { id:"nao", label:"Ausentes", test:m => pres[m.id]==="absent" }, { id:"sem", label:"Sem resposta", test:m => !pres[m.id] && !m.unavailable }, { id:"ind", label:"Indisponíveis", test:m => !!m.unavailable && !pres[m.id] }]}
            renderItem={m => {
            const st = pres[m.id];
            const isUnav = m.unavailable && !st;
            const color = st==="present" ? T.green : st==="absent" ? "#C94F00" : isUnav ? "#7B6CD9" : T.sub;
            const icon = st==="present" ? "✓" : st==="absent" ? "✗" : isUnav ? (m.unavailableEmoji||"🤕") : "?";
            return (
              <div key={m.id} style={{ display:"flex", alignItems:"center", gap:8, marginBottom:5 }}>
                <div style={{ width:22, height:22, borderRadius:7, background:color, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:12, fontWeight:800, flexShrink:0 }}>{icon}</div>
                <span style={{ fontSize:13, color:st ? T.text : T.sub, fontWeight:st ? 600 : 400 }}>{m.name}{isUnav && " · indisponível"}</span>
              </div>
            );
            }} />
          {semResposta.length > 0 && (
            <div data-pres="sem-resposta" style={{ marginTop:6, paddingTop:8, borderTop:`1px dashed ${T.border}` }}>
              <p style={{ margin:"0 0 4px", fontSize:13, fontWeight:800, color:"#C94F00" }}>Sem resposta ({semResposta.length})</p>
              <p style={{ margin:0, fontSize:13, color:T.text, lineHeight:1.5, overflowWrap:"anywhere" }}>{semResposta.map(m => m.name).join(", ")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// Etiqueta do tipo de evento (sempre com texto; cores diferentes): "Jogo" nos jogos, "🔄 Treino" nos treinos recorrentes. O treino único não leva etiqueta (o título já diz "Treino").
const TipoTag = ({ tipo }) => {
  const jogo = tipo === "jogo";
  return <span data-tipo-tag={jogo ? "jogo" : "treino"} style={{ flexShrink:0, display:"inline-block", whiteSpace:"nowrap", padding:"3px 8px", borderRadius:6, fontSize:11, fontWeight:800, lineHeight:"14px",
    background:jogo ? "#FEF3C7" : "#DBEAFE", color:jogo ? "#92400E" : "#1E40AF", border:`1px solid ${jogo ? "#F59E0B66" : "#3B82F666"}` }}>{jogo ? "Jogo" : tipo === "treino" ? "Treino" : "🔄 Treino"}</span>;
};
const RESULTADO_PALAVRA = { V:"Vitória", E:"Empate", D:"Derrota" };
// Resultado no cartão do jogo: placar grande sempre à vista; quem gere regista, edita e apaga aqui mesmo (sem abrir o painel "Jogos").
// Jogador e modo leitura (canEdit falso) só veem o placar. As duas caixas têm de estar preenchidas (0 a 99) ou as duas vazias.
const ResultadoCartao = ({ t, team, canEdit, onSave, members }) => {
  const [editando, setEditando] = useState(false);
  const [gf, setGf] = useState(""); const [ga, setGa] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [okMsg, setOkMsg] = useState(false);
  const alive = React.useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const tem = temResultado(t), eq = jogoEquipas(t, team), fora = t.homeAway === "fora";
  if (!tem && !canEdit) return null;
  const forma = canEdit && (!tem || editando);
  const abrirEdicao = () => { setGf(tem ? String(t.goalsFor) : ""); setGa(tem ? String(t.goalsAgainst) : ""); setErr(""); setEditando(true); };
  const guardar = async () => {
    if (busy) return;
    const g = parseGolos(gf, ga);
    if (!g.ok || g.vazio) { setErr(g.vazio ? "Escreve os golos das duas equipas." : GOLOS_ERRO); return; }
    const ea = atribuicaoErro(g.f, g.a, t.scorers, t.keepers); // o resultado não pode ficar abaixo do que já foi atribuído aos jogadores
    if (ea) { setErr(`O resultado ficaria abaixo do que já atribuíste. ${ea}`); return; }
    setErr(""); setBusy(true);
    try { await onSave(t.id, { goalsFor:g.f, goalsAgainst:g.a }); if (alive.current) { setEditando(false); setOkMsg(true); setTimeout(() => { if (alive.current) setOkMsg(false); }, 2500); } }
    catch (e) { if (alive.current) setErr(errPt(e)); }
    if (alive.current) setBusy(false);
  };
  const apagar = async () => {
    if (busy || !window.confirm("Apagar o resultado deste jogo? O jogo mantém-se.")) return;
    setErr(""); setBusy(true);
    try { await onSave(t.id, { goalsFor:null, goalsAgainst:null, ...limpaAtribuicao(t) }); if (alive.current) { setEditando(false); setGf(""); setGa(""); } } // apagar o resultado limpa os golos atribuídos no mesmo pedido
    catch (e) { if (alive.current) setErr(errPt(e)); }
    if (alive.current) setBusy(false);
  };
  const caixa = { box:{ marginTop:8, padding:"8px 10px", borderRadius:10, background:`${team.color}10`, border:`1px solid ${team.color}33`, boxSizing:"border-box" },
    nome:{ flex:1, minWidth:0, fontSize:13, fontWeight:700, overflowWrap:"anywhere", lineHeight:"16px" },
    btn:{ minWidth:44, minHeight:44, padding:"0 10px", borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.text, fontSize:16, cursor:"pointer", fontFamily:"inherit" } };
  // linhas na ordem casa → fora (as mesmas do painel): nome, caixa/golos e se é a nossa equipa
  const linhas = [{ nome:eq.casa, chave:fora ? "adv" : "nos" }, { nome:eq.fora, chave:fora ? "nos" : "adv" }];
  const placarLinhas = jogoLinhasPlacar(t, team);
  if (forma) {
    const valor = k => k === "nos" ? gf : ga, muda = (k, v) => (k === "nos" ? setGf : setGa)(v);
    return (
      <div data-cartao-resultado="forma" style={caixa.box}>
        <p style={{ margin:"0 0 6px", fontSize:12, fontWeight:800, textTransform:"uppercase", letterSpacing:0.4, color:T.sub }}>{tem ? "Resultado" : "Registar resultado"}</p>
        {linhas.map(l => (
          <div key={l.chave} style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
            <span style={caixa.nome}>{l.nome}</span>
            <input data-cartao-golos={l.chave} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} aria-label={`Golos: ${l.nome}`} placeholder="–" value={valor(l.chave)} disabled={busy}
              onChange={e => muda(l.chave, e.target.value)} onKeyDown={e => { if (e.key === "Enter") guardar(); }}
              style={{ width:64, height:56, flexShrink:0, boxSizing:"border-box", textAlign:"center", fontSize:28, fontWeight:900, borderRadius:10, border:`2px solid ${T.border}`, background:T.inputBg, fontFamily:"inherit", outline:"none", color:T.text }} />
          </div>
        ))}
        {err && <p role="alert" data-cartao-erro style={{ margin:"0 0 6px", color:"#B42318", fontSize:12, fontWeight:700, background:"#FFE5E5", borderRadius:8, padding:"6px 8px" }}>{err}</p>}
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          <button data-cartao-guardar onClick={guardar} disabled={busy} style={{ flex:1, minWidth:96, minHeight:48, borderRadius:12, border:"none", background:busy ? T.border : team.color, color:"#fff", fontSize:15, fontWeight:800, cursor:busy ? "default" : "pointer", fontFamily:"inherit" }}>{busy ? "A guardar…" : "Guardar"}</button>
          {tem && <button data-cartao-cancelar onClick={() => { setEditando(false); setErr(""); }} disabled={busy} style={{ ...caixa.btn, minHeight:48, fontWeight:700, fontSize:14 }}>Cancelar</button>}
        </div>
      </div>
    );
  }
  const letra = jogoLetra(t), cor = letra === "V" ? T.green : letra === "D" ? T.brand : T.sub;
  return (
    <div data-cartao-resultado="placar" aria-label={`${eq.casa} ${jogoPlacar(t).replace("–", " – ")} ${eq.fora}: ${RESULTADO_PALAVRA[letra]}, ${plural(jogoPontos(t), "ponto", "pontos")}`} style={caixa.box}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:4, flexWrap:"wrap" }}>
        <span data-cartao-veredito={letra} style={{ fontSize:12, fontWeight:800, padding:"2px 8px", borderRadius:6, background:`${cor}22`, color:cor }}>{RESULTADO_PALAVRA[letra]} · <span data-cartao-pontos={jogoPontos(t)}>{plural(jogoPontos(t), "ponto", "pontos")}</span></span>
        {okMsg && <span role="status" data-cartao-ok style={{ fontSize:12, fontWeight:700, color:T.green }}>✓ Resultado guardado</span>}
      </div>
      {placarLinhas.map(l => (
        <div key={l.chave} style={{ display:"flex", alignItems:"center", gap:8 }}>
          <span style={caixa.nome}>{l.nome}</span>
          <span data-cartao-golos-valor={l.chave} style={{ fontSize:30, fontWeight:900, lineHeight:"36px", minWidth:36, textAlign:"right", color:T.text }}>{l.golos}</span>
        </div>
      ))}
      {/* ✏️/🗑️ vão para a mesma linha do botão dos golos (GolosJogo); com o editor de golos aberto ficam por baixo dele, como antes */}
      <GolosJogo t={t} team={team} members={members} canEdit={canEdit} onSave={onSave} acoes={canEdit ? (<>
        <button data-cartao-acao="editar" aria-label="Editar resultado" title="Editar resultado" onClick={abrirEdicao} disabled={busy} style={{ ...caixa.btn, flexShrink:0 }}>✏️</button>
        <button data-cartao-acao="apagar" aria-label="Apagar resultado" title="Apagar resultado" onClick={apagar} disabled={busy} style={{ ...caixa.btn, flexShrink:0 }}>🗑️</button>
      </>) : null} />
      {canEdit && err && <p role="alert" data-cartao-erro style={{ margin:"6px 0 0", color:"#B42318", fontSize:12, fontWeight:700 }}>{err}</p>}
    </div>
  );
};

const EventCard = ({ fc, t, team, members, isAdmin, ctxMenu, setCtxMenu, onDelete, setEditTarget, myMember, presences, onSetPresence, onEditResultado }) => {
  const past = isPast(t.date);
  const isJogo = t.type === "jogo";
  const dt = new Date(t.date+"T00:00:00");
  const dayNum = dt.getDate();
  const weekday = dt.toLocaleDateString("pt-PT",{weekday:"long"});
  const squadMembers = isJogo ? sortMembers((t.squad||[]).map(id=>members.find(m=>m.id===id)).filter(Boolean), true) : [];
  return (
    <div data-evento={t.id} data-tipo-evento={t.type} style={{ background:T.card, borderRadius:14, marginBottom:10, overflow:"hidden", borderLeft:`3px solid ${past?T.sub:isJogo?T.brand:team.color}`, opacity:past?0.65:1 }}>
      <div style={{ padding:"14px 14px 0" }}>
        <div style={{ display:"flex", alignItems:"flex-start", gap:12 }}>
          <div style={{ textAlign:"center", width:38, flexShrink:0 }}>
            <p style={{ margin:0, fontSize:26, fontWeight:900, color:past?T.sub:isJogo?T.brand:team.color, lineHeight:1 }}>{dayNum}</p>
            <p style={{ margin:0, fontSize:9, fontWeight:700, color:T.sub, textTransform:"uppercase" }}>{dt.toLocaleDateString("pt-PT",{month:"short"})}</p>
          </div>
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", alignItems:"flex-start", gap:8 }}>
              <div style={{ flex:1, minWidth:0, display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                <p style={{ margin:0, fontWeight:800, fontSize:16 }}>{isJogo ? `vs ${t.opponent}` : "Treino"}</p>
                {isJogo && <Badge label={t.homeAway==="casa"?"🏠 Casa":"✈️ Fora"} color={t.homeAway==="casa"?T.green:T.brand} />}
              </div>
              {isJogo && <TipoTag tipo="jogo" />}
            </div>
            <p style={{ margin:"2px 0 0", fontSize:13, color:T.sub }}>{weekday}, {t.time}<span data-event-date> · {eventDayMonth(dt)}</span></p>
            <p style={{ margin:"1px 0 0", fontSize:13, color:T.sub }}>📍 {t.location}{fcText(fc)}</p>
            <TacticLine t={t} team={team} />
            {t.notes && <p style={{ margin:"4px 0 0", fontSize:13 }}>{t.notes}</p>}
            {isJogo && <ResultadoCartao t={t} team={team} canEdit={!!isAdmin && !!onEditResultado} onSave={onEditResultado} members={members} />}
            {isJogo && squadMembers.length>0 && (
              <div style={{ display:"flex", flexWrap:"wrap", gap:4, marginTop:6 }}>
                {squadMembers.map(m=>(
                  <div key={m.id} style={{ display:"flex", alignItems:"center", gap:4, background:T.bg, borderRadius:6, padding:"3px 7px" }}>
                    <div style={{ width:18, height:18, borderRadius:9, background:team.color, display:"flex", alignItems:"center", justifyContent:"center", fontSize:8, fontWeight:800, color:"#fff" }}>{m.initials}</div>
                    <span style={{ fontSize:11, fontWeight:600 }}>{m.name.split(" ")[0]}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {isAdmin && (
            <button onClick={() => setCtxMenu(ctxMenu===t.id?null:t.id)} style={{ background:"none", border:"none", fontSize:22, cursor:"pointer", color:T.sub, padding:"0 0 0 4px", flexShrink:0, boxSizing:"border-box", width:44, height:44, display:"flex", alignItems:"center", justifyContent:"flex-start", margin:"-9px -14px -9px 0" }}>⋮</button>
          )}
        </div>
        <PresBar t={t} presences={presences} myMember={myMember} team={team} members={members} onSetPresence={onSetPresence} isAdmin={isAdmin} />
      </div>
      {ctxMenu===t.id && (
        <div style={{ background:T.bg, borderTop:`1px solid ${T.border}` }}>
          {[
            ["✏️ Modificar evento", () => { setEditTarget(t); setCtxMenu(null); }],
            ["🗑️ Eliminar evento",  () => { setCtxMenu(null); if (window.confirm(`Eliminar ${t.type==="jogo" ? "este jogo" : "este treino"}? Não tem volta.`)) onDelete(t.id); }],
          ].map(([label,action]) => (
            <button key={label} onClick={action} style={{ display:"block", width:"100%", padding:"13px 16px", background:"transparent", border:"none", textAlign:"left", fontSize:15, cursor:"pointer", fontFamily:"inherit", color:label.includes("Eliminar")?T.brand:T.text, borderBottom:`1px solid ${T.border}` }}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
};

// ── PAINEL "JOGOS": atual e próximo à vista, restantes e arquivo minimizados, classificação da época ─────────────────
const jogoQuando = t => { const d = parseEventDay(t.date); return `${d ? eventDateShort(d) : ""}${t.time ? ` · ${t.time}` : ""}`; };
const JogoLinha = ({ t, team, rotulo, arquivado, foraEpoca, onEditJogo, onDeleteJogo, onResultado, onApagarResultado }) => {
  const eq = jogoEquipas(t, team), res = temResultado(t), btn = { display:"inline-flex", alignItems:"center", gap:4, minHeight:44, padding:"8px 12px", borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", color:T.text, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" };
  return (
    <div data-jogo-linha={t.id} style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginBottom:8, border:`1px solid ${T.border}` }}>
      {rotulo && <p style={{ margin:"0 0 4px", fontSize:11, fontWeight:800, color:team.color, textTransform:"uppercase", letterSpacing:0.5 }}>{rotulo}</p>}
      <p style={{ margin:0, fontWeight:800, fontSize:15, overflowWrap:"anywhere" }}>{eq.casa} <span style={{ color:T.sub, fontWeight:600 }}>×</span> {eq.fora}</p>
      <p data-jogo-quando style={{ margin:"2px 0 0", fontSize:13, color:T.sub }}>{jogoQuando(t)}</p>
      <p style={{ margin:"1px 0 0", fontSize:13, color:T.sub, overflowWrap:"anywhere" }}>📍 {t.location}</p>
      <TacticLine t={t} team={team} />
      <p data-jogo-placar style={{ margin:"6px 0 0", fontSize:res ? 18 : 13, fontWeight:res ? 900 : 700, color:res ? T.text : "#C94F00" }}>
        {res ? `${eq.casa} ${jogoPlacar(t)} ${eq.fora}` : (arquivado ? "Terminado, sem resultado" : "Sem resultado")}
        {res && arquivado && foraEpoca && <span style={{ fontSize:11, color:T.sub, fontWeight:700 }}> · época anterior</span>}
      </p>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginTop:8 }}>
        <button data-jogo-acao="resultado" onClick={() => onResultado(t)} style={btn}>⚽ {res ? "Editar resultado" : "Registar resultado"}</button>
        {res && <button data-jogo-acao="apagar-resultado" onClick={() => onApagarResultado(t)} style={btn}>🗑️ Apagar resultado</button>}
        <button data-jogo-acao="editar" onClick={() => onEditJogo(t)} style={btn}>✏️ Editar jogo</button>
        <button data-jogo-acao="apagar" onClick={() => onDeleteJogo(t)} style={{ ...btn, color:T.brand }}>🗑️ Apagar jogo</button>
      </div>
    </div>
  );
};
const ResultadoModal = ({ team, training, onSave, onClose }) => {
  const [gf, setGf] = useState(training.goalsFor == null ? "" : String(training.goalsFor));
  const [ga, setGa] = useState(training.goalsAgainst == null ? "" : String(training.goalsAgainst));
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const guardar = async () => {
    if (busy) return;
    const g = parseGolos(gf, ga);
    if (!g.ok || g.vazio) { setErr(g.vazio ? "Escreve os golos das duas equipas." : GOLOS_ERRO); return; }
    const ea = atribuicaoErro(g.f, g.a, training.scorers, training.keepers);
    if (ea) { setErr(`O resultado ficaria abaixo do que já atribuíste. ${ea}`); return; }
    setErr(""); setBusy(true);
    try { await onSave(training.id, { goalsFor:g.f, goalsAgainst:g.a }); onClose(); } catch (e) { setErr(errPt(e)); setBusy(false); }
  };
  const eq = jogoEquipas(training, team);
  return (
    <Sheet title="⚽ Resultado" onClose={onClose}>
      <p style={{ margin:"0 0 12px", fontWeight:800, fontSize:15, overflowWrap:"anywhere" }}>{eq.casa} × {eq.fora}</p>
      <GolosCampos team={team} opponent={training.opponent} homeAway={training.homeAway} gf={gf} ga={ga} setGf={setGf} setGa={setGa} />
      {err && <p role="alert" style={{ color:"#c0392b", fontSize:13, margin:"0 0 10px", background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <PrimaryBtn onClick={guardar} disabled={busy} color={T.brand}>💾 Guardar resultado</PrimaryBtn>
    </Sheet>
  );
};
const JogosPanel = ({ team, trainings, onClose, onEditJogo, onDeleteJogo, onResultado, onApagarResultado }) => {
  const [mais, setMais] = useState(false), [arq, setArq] = useState(false);
  const agora = new Date(), plano = jogosPlano(trainings, team.id, agora), cl = classificacao(trainings, team.id, agora);
  const acoes = { onEditJogo, onDeleteJogo, onResultado, onApagarResultado };
  const cab = (aberto, set, txt, id) => (
    <button data-jogos-toggle={id} aria-expanded={aberto} onClick={() => set(!aberto)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, background:"transparent", border:"none", borderTop:`1px solid ${T.border}`, padding:"10px 0", cursor:"pointer", fontFamily:"inherit", fontSize:14, fontWeight:800, color:T.text }}>
      <span>{txt}</span><span aria-hidden style={{ color:T.sub }}>{aberto ? "▼" : "▶"}</span>
    </button>
  );
  const epTxt = cl.ep ? `${cl.ep.ini.slice(8, 10)}/${cl.ep.ini.slice(5, 7)}/${cl.ep.ini.slice(0, 4)} – ${cl.ep.fim.slice(8, 10)}/${cl.ep.fim.slice(5, 7)}/${cl.ep.fim.slice(0, 4)}` : "";
  const celula = (k, v, forte) => <div key={k} style={{ textAlign:"center", minWidth:0 }}><p style={{ margin:0, fontSize:10, fontWeight:700, color:T.sub, textTransform:"uppercase" }}>{k}</p><p style={{ margin:0, fontSize:forte ? 20 : 16, fontWeight:900, color:forte ? team.color : T.text }}>{v}</p></div>;
  return (
    <Sheet title="📋 Jogos" onClose={onClose}>
      <div data-jogos-painel>
        {!plano.atual && <p style={{ margin:"0 0 12px", fontSize:14, color:T.sub }}>Sem jogos por jogar. Toca em 🏆 para criar um.</p>}
        {plano.atual && <JogoLinha t={plano.atual} team={team} rotulo="Atual" {...acoes} />}
        {plano.proximo && <JogoLinha t={plano.proximo} team={team} rotulo="Próximo" {...acoes} />}
        {plano.outros.length > 0 && (<>
          {cab(mais, setMais, `Mais jogos (${plano.outros.length})`, "mais")}
          {mais && <div data-jogos-mais>{plano.outros.map(t => <JogoLinha key={t.id} t={t} team={team} {...acoes} />)}</div>}
        </>)}
        {plano.arquivo.length > 0 && (<>
          {cab(arq, setArq, `Arquivo (${plano.arquivo.length})`, "arquivo")}
          {arq && <div data-jogos-arquivo>{plano.arquivo.map(t => <JogoLinha key={t.id} t={t} team={team} arquivado foraEpoca={!naEpoca(t, cl.ep)} {...acoes} />)}</div>}
        </>)}
        <div data-jogos-classificacao style={{ borderTop:`1px solid ${T.border}`, marginTop:6, paddingTop:12 }}>
          <p style={{ margin:"0 0 2px", fontSize:14, fontWeight:800 }}>Classificação</p>
          <p style={{ margin:"0 0 10px", fontSize:12, color:T.sub }}>Época atual: {epTxt}. Vitória 3 · empate 1 · derrota 0.</p>
          {cl.j === 0
            ? <p data-jogos-sem-resultados style={{ margin:0, fontSize:14, color:T.sub }}>Ainda sem resultados nesta época.</p>
            : <div style={{ display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:"10px 6px" }}>
                {celula("Jogos", cl.j)}{celula("Vitórias", cl.v)}{celula("Empates", cl.e)}{celula("Derrotas", cl.d)}
                {celula("Golos +", cl.gm)}{celula("Golos −", cl.gs)}{celula("Dif.", cl.dg > 0 ? `+${cl.dg}` : String(cl.dg))}{celula("Pontos", cl.pts, true)}
              </div>}
          {cl.semResultado > 0 && <p data-jogos-sem-resultado style={{ margin:"10px 0 0", fontSize:12, color:"#C94F00", fontWeight:700 }}>{plural(cl.semResultado, "jogo terminado sem resultado não conta", "jogos terminados sem resultado não contam")}.</p>}
        </div>
      </div>
    </Sheet>
  );
};

// Classificação da época em UMA linha compacta, à vista no ecrã Treinos / Jogos (J, V, E, D e pontos). Mesma função do painel "Jogos".
const ClassificacaoLinha = ({ trainings, team }) => {
  const cl = classificacao(trainings, team.id, new Date());
  if (!cl.ep || cl.j === 0) return null;
  const celula = (k, v, forte) => <span key={k} data-classif={k} style={{ whiteSpace:"nowrap" }}><span style={{ color:T.sub, fontWeight:700 }}>{k}</span> <b style={{ fontWeight:900, color:forte ? team.color : T.text }}>{v}</b></span>;
  return (
    <div data-classificacao-linha style={{ display:"flex", flexWrap:"wrap", alignItems:"baseline", gap:"2px 12px", padding:"8px 12px", marginBottom:10, borderRadius:12, background:T.card, border:`1px solid ${T.border}`, fontSize:13 }}>
      <span style={{ fontWeight:800 }}>Classificação {cl.ep.ini.slice(0, 4)}/{cl.ep.fim.slice(2, 4)}</span>
      {celula("J", cl.j)}{celula("V", cl.v)}{celula("E", cl.e)}{celula("D", cl.d)}{celula("Pontos", cl.pts, true)}
    </div>
  );
};

// Botão do link da classificação da liga (teams.league_url): mostra só o domínio e abre noutro separador. Sem link: o admin vê "Adicionar link da classificação"; os jogadores não veem nada.
const LinkLiga = ({ team, podeEditar, onAdicionar }) => {
  const base = { display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"11px", minHeight:44, borderRadius:12, boxSizing:"border-box", width:"100%", marginBottom:10, fontWeight:700, fontSize:14, textDecoration:"none", fontFamily:"inherit", textAlign:"center", overflowWrap:"anywhere" };
  const ll = normalizaLinkLiga(team.leagueUrl); // dupla verificação: só se mostra um link https válido
  if (ll.ok && ll.url) {
    return (
      <a data-link-liga href={ll.url} target="_blank" rel="noopener noreferrer" style={{ ...base, flexDirection:"column", gap:2, background:team.color, color:"#fff" }}>
        <span>🔗 Classificação da liga ↗</span>
        <span data-link-liga-host style={{ fontSize:12, fontWeight:600, opacity:0.92 }}>{ll.host}</span>
      </a>
    );
  }
  if (!podeEditar || !onAdicionar) return null;
  return <button data-link-liga-adicionar onClick={onAdicionar} style={{ ...base, background:"transparent", border:`1.5px dashed ${team.color}`, color:team.color, cursor:"pointer" }}>➕ Adicionar link da classificação</button>;
};

const ehGuardaRedes = m => normTxt(m && m.position) === "guarda-redes";
const nomeDoMembro = (members, id) => { const m = (members || []).find(x => idTxt(x.id) === idTxt(id)); return m ? m.name : "ex-membro"; };
// Golos por jogador e guarda-redes no cartão do jogo: todos veem o resumo; o admin atribui, altera e limpa (tudo opcional). Só jogos com resultado.
const GolosJogo = ({ t, team, members, canEdit, onSave, acoes }) => {
  const [aberto, setAberto] = useState(false);
  const [sc, setSc] = useState({}); const [kp, setKp] = useState({});
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [okMsg, setOkMsg] = useState(false);
  const alive = React.useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  // botão "Golos e guarda-redes" na mesma linha que ✏️/🗑️: se o texto completo não couber, mostra só "Golos" (sem cortar nem quebrar)
  const [nivel, setNivel] = useState(0); // 0 = texto completo, 1 = "Golos" com o ícone, 2 = só o ícone (ecrãs muito estreitos; o nome acessível é sempre o completo)
  const btnRef = React.useRef(null), medeRef = React.useRef(null), mede1Ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const b = btnRef.current, m = medeRef.current, m1 = mede1Ref.current;
    if (!b || !m || !m1) return;
    const ajusta = () => { const w = b.getBoundingClientRect().width, n = m.getBoundingClientRect().width + 24 <= w ? 0 : m1.getBoundingClientRect().width + 10 <= w ? 1 : 2; setNivel(c => (c === n ? c : n)); };
    ajusta();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(ajusta); ro.observe(b); } else window.addEventListener("resize", ajusta);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajusta).catch(() => {});
    return () => { if (ro) ro.disconnect(); else window.removeEventListener("resize", ajusta); };
  });
  if (!temResultado(t)) return null;
  const gkOn = !isFreeSport(team.sport); // guarda-redes só nos desportos de futebol/futsal e variantes; em "Outro" só marcadores
  const equipa = (members || []).filter(m => m.teamId === team.id);
  const conv = sortMembers((t.squad || []).length ? (t.squad || []).map(id => equipa.find(m => idTxt(m.id) === idTxt(id))).filter(Boolean) : equipa.filter(m => !isStaffPosition(m.position)), true);
  const grs = conv.filter(ehGuardaRedes);
  const atrib = limpaMarcadores(t.scorers), gk = limpaGuardaRedes(t.keepers);
  const semAutor = Math.max(0, t.goalsFor - somaG(atrib));
  const rotuloGolos = (atrib.length || gk.length) ? "✏️ Golos e guarda-redes" : "⚽ Quem marcou?", rotuloCurto = (atrib.length || gk.length) ? "✏️ Golos" : "⚽ Golos";
  const bruto = k => { const m = equipa.find(x => idTxt(x.id) === k); return m ? m.id : (atrib.concat(gk).find(x => idTxt(x.m) === k) || { m:k }).m; };
  const abrir = () => {
    const a = {}; atrib.forEach(x => { a[idTxt(x.m)] = x.g; });
    const k = {}; if (gk.length) gk.forEach(x => { k[idTxt(x.m)] = x.g; }); else if (gkOn && grs.length === 1) k[idTxt(grs[0].id)] = t.goalsAgainst; // só 1 guarda-redes convocado: pré-preenchido
    setSc(a); setKp(k); setErr(""); setAberto(true);
  };
  const totSc = Object.values(sc).reduce((x, y) => x + y, 0), totKp = Object.values(kp).reduce((x, y) => x + y, 0);
  const linhasSc = [...conv.map(m => idTxt(m.id)), ...Object.keys(sc).filter(k => !conv.some(m => idTxt(m.id) === k))];
  const linhasKp = [...grs.map(m => idTxt(m.id)), ...Object.keys(kp).filter(k => !grs.some(m => idTxt(m.id) === k))];
  const guardar = async () => {
    if (busy) return;
    const scorers = limpaMarcadores(Object.entries(sc).map(([k, g]) => ({ m:bruto(k), g }))), keepers = limpaGuardaRedes(Object.entries(kp).map(([k, g]) => ({ m:bruto(k), g })));
    const e = atribuicaoErro(t.goalsFor, t.goalsAgainst, scorers, keepers); if (e) { setErr(e); return; }
    setErr(""); setBusy(true);
    try { await onSave(t.id, { scorers, keepers }); if (alive.current) { setAberto(false); setOkMsg(true); setTimeout(() => { if (alive.current) setOkMsg(false); }, 2500); } }
    catch (x) { if (alive.current) setErr(errPt(x)); }
    if (alive.current) setBusy(false);
  };
  const passo = { minWidth:44, minHeight:44, borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.text, fontSize:20, fontWeight:800, cursor:"pointer", fontFamily:"inherit", padding:0 };
  const Linha = ({ k, valor, set, max, nome }) => (
    <div data-golos-linha={k} style={{ display:"flex", alignItems:"center", gap:8, marginBottom:4 }}>
      <span style={{ flex:1, minWidth:0, fontSize:13, fontWeight:700, overflowWrap:"anywhere" }}>{nome}</span>
      <button type="button" aria-label={`Menos um: ${nome}`} data-golos-menos={k} disabled={busy || valor <= 0} onClick={() => set(Math.max(0, valor - 1))} style={{ ...passo, opacity:valor <= 0 ? 0.4 : 1 }}>−</button>
      <span data-golos-valor={k} style={{ minWidth:24, textAlign:"center", fontSize:18, fontWeight:900 }}>{valor}</span>
      <button type="button" aria-label={`Mais um: ${nome}`} data-golos-mais={k} disabled={busy || max <= 0} onClick={() => set(valor + 1)} style={{ ...passo, opacity:max <= 0 ? 0.4 : 1 }}>+</button>
    </div>
  );
  return (
    <div data-golos-jogo style={{ marginTop:8, minWidth:0 }}>
      {!aberto && (atrib.length > 0 || gk.length > 0) && (
        <div data-golos-resumo style={{ fontSize:12, lineHeight:"17px", color:T.text }}>
          {atrib.length > 0 && <p data-golos-marcadores style={{ margin:"0 0 2px", overflowWrap:"anywhere" }}>⚽ {atrib.map((x, i) => <React.Fragment key={idTxt(x.m)}>{i > 0 ? " · " : ""}<strong>{`${nomeDoMembro(equipa, x.m)} ${x.g}`}</strong></React.Fragment>)}{semAutor > 0 ? ` · sem autor ${semAutor}` : ""}</p>}
          {gk.length > 0 && <p data-golos-guardaredes style={{ margin:"0 0 2px", overflowWrap:"anywhere" }}>🧤 {gk.map((x, i) => <React.Fragment key={idTxt(x.m)}>{i > 0 ? " · " : ""}<strong>{nomeDoMembro(equipa, x.m)}</strong>{" "}<strong>{x.g}</strong>{` ${x.g === 1 ? "golo sofrido" : "golos sofridos"}`}</React.Fragment>)}</p>}
        </div>
      )}
      {okMsg && <p role="status" data-golos-ok style={{ margin:"2px 0", fontSize:12, fontWeight:700, color:T.green }}>✓ Golos guardados</p>}
      {canEdit && !aberto && (
        <div data-golos-acoes style={{ display:"flex", gap:6, alignItems:"center", marginTop:6, position:"relative", minWidth:0 }}>
          <button ref={btnRef} data-golos-abrir onClick={abrir} aria-label={rotuloGolos} style={{ flex:"1 1 0px", width:0, minWidth:0, minHeight:44, padding:nivel === 0 ? "0 12px" : "0 4px", boxSizing:"border-box", borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.text, fontSize:13, fontWeight:700, whiteSpace:"nowrap", overflow:"hidden", cursor:"pointer", fontFamily:"inherit" }}>{nivel === 0 ? rotuloGolos : nivel === 1 ? rotuloCurto : rotuloCurto.split(" ")[0]}</button>
          <span ref={medeRef} aria-hidden="true" style={{ position:"absolute", visibility:"hidden", pointerEvents:"none", whiteSpace:"nowrap", fontSize:13, fontWeight:700, fontFamily:"inherit", left:0, top:0 }}>{rotuloGolos}</span>
          <span ref={mede1Ref} aria-hidden="true" style={{ position:"absolute", visibility:"hidden", pointerEvents:"none", whiteSpace:"nowrap", fontSize:13, fontWeight:700, fontFamily:"inherit", left:0, top:0 }}>{rotuloCurto}</span>
          {acoes}
        </div>
      )}
      {canEdit && aberto && (
        <div data-golos-editor style={{ marginTop:6, padding:"8px 10px", borderRadius:10, background:T.card, border:`1px solid ${T.border}` }}>
          <p style={{ margin:"0 0 6px", fontSize:12, fontWeight:800, textTransform:"uppercase", letterSpacing:0.4, color:T.sub }}>Quem marcou?</p>
          {linhasSc.map(k => <Linha key={k} k={k} valor={sc[k] || 0} nome={nomeDoMembro(equipa, k)} max={t.goalsFor - totSc} set={v => { setSc(p => ({ ...p, [k]: v })); setErr(""); }} />)}
          <p data-golos-sem-autor style={{ margin:"4px 0 10px", fontSize:13, fontWeight:700, color:T.sub }}>Sem autor: {Math.max(0, t.goalsFor - totSc)} <span style={{ fontWeight:500 }}>(autogolos incluídos)</span></p>
          {gkOn && (<>
            <p style={{ margin:"0 0 6px", fontSize:12, fontWeight:800, textTransform:"uppercase", letterSpacing:0.4, color:T.sub }}>Guarda-redes (golos sofridos)</p>
            {linhasKp.length === 0 && <p data-golos-sem-gr style={{ margin:"0 0 8px", fontSize:12, color:T.sub }}>Não há guarda-redes na convocatória (a posição do membro tem de ser "Guarda-redes").</p>}
            {linhasKp.map(k => {
              const on = Object.prototype.hasOwnProperty.call(kp, k), nome = nomeDoMembro(equipa, k);
              return (
                <div key={k} data-golos-gr={k} style={{ marginBottom:6 }}>
                  <button type="button" data-golos-gr-escolher={k} aria-pressed={on} disabled={busy} onClick={() => { setErr(""); if (on) setKp(p => { const q = { ...p }; delete q[k]; return q; }); else if (Object.keys(kp).length >= 2) setErr("No máximo 2 guarda-redes por jogo."); else setKp(p => ({ ...p, [k]: 0 })); }}
                    style={{ display:"block", width:"100%", minHeight:44, textAlign:"left", padding:"0 10px", borderRadius:10, border:`2px solid ${on ? team.color : T.border}`, background:on ? `${team.color}15` : "transparent", color:T.text, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", overflowWrap:"anywhere" }}>{on ? "✓ " : ""}{nome}</button>
                  {on && <Linha k={"gr-" + k} valor={kp[k] || 0} nome="Golos sofridos" max={t.goalsAgainst - totKp} set={v => { setKp(p => ({ ...p, [k]: v })); setErr(""); }} />}
                </div>
              );
            })}
          </>)}
          {err && <p role="alert" data-golos-erro style={{ margin:"4px 0 8px", color:"#B42318", fontSize:12, fontWeight:700, background:"#FFE5E5", borderRadius:8, padding:"6px 8px" }}>{err}</p>}
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            <button data-golos-guardar onClick={guardar} disabled={busy} style={{ flex:1, minWidth:96, minHeight:48, borderRadius:12, border:"none", background:busy ? T.border : team.color, color:"#fff", fontSize:15, fontWeight:800, cursor:busy ? "default" : "pointer", fontFamily:"inherit" }}>{busy ? "A guardar…" : "Guardar"}</button>
            <button data-golos-limpar onClick={() => { setSc({}); setKp({}); setErr(""); }} disabled={busy} style={{ minHeight:48, padding:"0 12px", borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", color:T.text, fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Limpar</button>
            <button data-golos-cancelar onClick={() => { setAberto(false); setErr(""); }} disabled={busy} style={{ minHeight:48, padding:"0 12px", borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Cancelar</button>
          </div>
        </div>
      )}
      {canEdit && aberto && acoes && <div data-golos-acoes-baixo style={{ display:"flex", gap:8, justifyContent:"flex-end", marginTop:6 }}>{acoes}</div>}
    </div>
  );
};

// Estatísticas da época (a mesma da classificação): melhores marcadores e guarda-redes. Só jogos com resultado; todos veem.
const EstatisticasSecao = ({ trainings, team, members }) => {
  const [todos, setTodos] = useState(false);
  const est = estatisticasEpoca(trainings, team.id, new Date());
  if (!est.ep || est.jogos === 0) return null;
  const equipa = (members || []).filter(m => m.teamId === team.id);
  const gkOn = !isFreeSport(team.sport);
  const lista = todos ? est.marcadores : est.marcadores.slice(0, 5);
  const media = x => x.media.toFixed(1).replace(".", ",");
  const tit = { margin:"0 0 6px", fontSize:11, fontWeight:800, textTransform:"uppercase", letterSpacing:0.5, color:T.sub };
  return (
    <div data-estatisticas style={{ padding:"10px 12px", marginBottom:10, borderRadius:12, background:T.card, border:`1px solid ${T.border}`, fontSize:13 }}>
      <p style={{ margin:"0 0 8px", fontWeight:800 }}>Estatísticas {est.ep.ini.slice(0, 4)}/{est.ep.fim.slice(2, 4)}</p>
      <p style={tit}>Melhores marcadores</p>
      {est.marcadores.length === 0 && <p data-est-sem-marcadores style={{ margin:"0 0 6px", color:T.sub }}>Ainda sem marcadores atribuídos.</p>}
      {lista.map((x, i) => (
        <div key={idTxt(x.m)} data-est-marcador={idTxt(x.m)} style={{ display:"flex", gap:8, alignItems:"baseline", padding:"3px 0" }}>
          <span style={{ width:18, color:T.sub, fontWeight:700 }}>{i + 1}</span>
          <span style={{ flex:1, minWidth:0, fontWeight:700, overflowWrap:"anywhere" }}>{nomeDoMembro(equipa, x.m)}</span>
          <b data-est-golos style={{ fontWeight:900, color:team.color }}>{x.g}</b>
        </div>
      ))}
      {est.marcadores.length > 5 && <button data-est-ver-todos onClick={() => setTodos(!todos)} style={{ display:"block", minHeight:44, background:"transparent", border:"none", color:team.color, fontWeight:800, fontSize:13, cursor:"pointer", fontFamily:"inherit", padding:"0 4px" }}>{todos ? "ver menos" : `ver todos (${est.marcadores.length})`}</button>}
      {est.semAutor > 0 && <p data-est-sem-autor style={{ margin:"4px 0 8px", color:T.sub }}>{plural(est.semAutor, "golo sem autor", "golos sem autor")}</p>}
      {gkOn && est.guardaRedes.length > 0 && (<>
        <p style={{ ...tit, marginTop:8 }}>Guarda-redes</p>
        <div style={{ display:"flex", gap:8, color:T.sub, fontSize:11, fontWeight:700, textTransform:"uppercase" }}><span style={{ flex:1 }}>Nome</span><span style={{ width:44, textAlign:"right" }}>Jogos</span><span style={{ width:56, textAlign:"right" }}>Sofridos</span><span style={{ width:44, textAlign:"right" }}>Média</span></div>
        {est.guardaRedes.map(x => (
          <div key={idTxt(x.m)} data-est-gr={idTxt(x.m)} style={{ display:"flex", gap:8, alignItems:"baseline", padding:"3px 0" }}>
            <span style={{ flex:1, minWidth:0, fontWeight:700, overflowWrap:"anywhere" }}>{nomeDoMembro(equipa, x.m)}</span>
            <span data-est-gr-jogos style={{ width:44, textAlign:"right" }}>{x.jogos}</span>
            <span data-est-gr-sofridos style={{ width:56, textAlign:"right", fontWeight:800 }}>{x.sofridos}</span>
            <span data-est-gr-media style={{ width:44, textAlign:"right" }}>{media(x)}</span>
          </div>
        ))}
      </>)}
    </div>
  );
};

const TreinosPage = ({ tacticAdmin, team, trainings, members, myUserId, isAdmin, presences, onSetPresence, onAddType, onDelete, onEdit, onLogSession, onBack, modal, setModal, teamAdmin, onManageTeam }) => {
  const [showPast, setShowPast] = useState(false);
  const [filterType, setFilterType] = useState(null);
  const [collapsedMonths, setCollapsedMonths] = useState({});
  const [logTarget, setLogTarget] = useState(null);
  const [showFilter, setShowFilter] = useState(false);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [showJogos, setShowJogos] = useState(false);
  const [resultTarget, setResultTarget] = useState(null);

  useEffect(() => { setCollapsedMonths({}); }, [team.id]); // ao trocar de equipa os meses voltam ao defeito
  const myMember = members.find(m => m.teamId === team.id && m.userId === myUserId);
  const tt = trainings.filter(t => t.teamId === team.id);
  const fc = useForecast(team, tt);
  const recurring = tt.filter(t => t.type === "recorrente");
  const dated = tt.filter(t => t.type !== "recorrente").sort((a,b) => new Date(a.date)-new Date(b.date));
  let filtered = showPast ? dated : dated.filter(t => !isPast(t.date));
  if (filterType) filtered = filtered.filter(t => t.type === filterType);
  const byMonth = {};
  filtered.forEach(t => {
    const dt = new Date(t.date+"T00:00:00");
    const key = dt.toLocaleDateString("pt-PT",{month:"long",year:"numeric"}).toUpperCase();
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(t);
  });
  // só os 2 próximos meses (com eventos por vir) abrem por defeito; os restantes ficam fechados, com o contador no cabeçalho; a escolha do utilizador fica por mês
  const mesesAbertos = Object.entries(byMonth).filter(([, evts]) => evts.some(t => !isPast(t.date))).map(([k]) => k).slice(0, 2);
  const mesAberto = k => (k in collapsedMonths) ? !collapsedMonths[k] : mesesAbertos.includes(k);
  const toggleMonth = m => setCollapsedMonths(p => ({ ...p, [m]: mesAberto(m) }));

  return (
    <div style={{ background:T.bg, minHeight:"100vh", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      {/* Header */}
      <div style={{ background:`linear-gradient(135deg, ${team.color}, ${team.color}cc)`, padding:"52px 16px 16px", color:"#fff" }}>
        <button onClick={onBack} style={{ minHeight:44, background:"rgba(255,255,255,0.2)", border:"none", color:"#fff", borderRadius:10, padding:"7px 14px", fontSize:14, cursor:"pointer", fontWeight:600, fontFamily:"inherit", marginBottom:10 }}>← Voltar</button>
        <h1 style={{ margin:0, fontSize:30, fontWeight:900, letterSpacing:-1 }}>Treinos / Jogos</h1>
        <p style={{ margin:"2px 0 0", opacity:0.7, fontSize:14 }}>{team.name} · {team.season}</p>
      </div>

      {/* Barra de botões: padding 10 e espaço 6 (e largura mínima 44) para o "≡ Filtros" caber na mesma linha com o "📋 Jogos" a partir de ~480 px; em ecrãs estreitos quebra como antes */}
      <div style={{ background:T.card, padding:"10px 16px", display:"flex", gap:6, alignItems:"center", flexWrap:"wrap", borderBottom:`1px solid ${T.border}` }}>
        <button onClick={() => setShowPast(!showPast)} style={{ display:"flex", alignItems:"center", gap:5, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:`1px solid ${T.border}`, background:showPast?T.navy:"transparent", color:showPast?"#fff":T.sub, fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0 }}>
          🕐 Passado
        </button>
        {isAdmin && (<>
          <button onClick={() => setModal("treino")} style={{ display:"flex", alignItems:"center", gap:4, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:"none", background:team.color, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0, boxShadow:`0 2px 10px ${team.color}44` }}>
            ⚽ Treino
          </button>
          <button onClick={() => setModal("recorrente")} style={{ display:"flex", alignItems:"center", gap:4, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:`1px solid ${team.color}`, background:"transparent", color:team.color, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0 }}>
            🔄
          </button>
          <button onClick={() => setModal("jogo")} style={{ display:"flex", alignItems:"center", gap:4, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:`1px solid ${team.color}`, background:"transparent", color:team.color, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0 }}>
            🏆
          </button>
          <button data-jogos-btn onClick={() => setShowJogos(true)} style={{ display:"flex", alignItems:"center", gap:4, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:`1px solid ${team.color}`, background:"transparent", color:team.color, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0 }}>
            📋 Jogos
          </button>
        </>)}
        <button onClick={() => setShowFilter(true)} style={{ display:"flex", alignItems:"center", gap:5, padding:"8px 10px", minHeight:44, minWidth:44, borderRadius:20, border:`1px solid ${filterType?team.color:T.border}`, background:filterType?`${team.color}15`:"transparent", color:filterType?team.color:T.sub, fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0, marginLeft:"auto" }}>
          ≡ Filtros{filterType?" •":""}
        </button>
      </div>

      {/* Content */}
      <div style={{ padding:"12px 16px 60px" }}>
        <ClassificacaoLinha trainings={trainings} team={team} />
        <LinkLiga team={team} podeEditar={!!teamAdmin} onAdicionar={onManageTeam ? () => onManageTeam(team.id) : null} />
        <EstatisticasSecao trainings={trainings} team={team} members={members} />
        {/* Recurring */}
        {recurring.length>0 && (
          <>
            <p style={{ margin:"8px 0 8px", fontSize:13, fontWeight:800, color:team.color, textTransform:"uppercase", letterSpacing:0.5 }}>🔄 Recorrentes</p>
            {recurring.map(t => (
              <div key={t.id} data-evento={t.id} data-tipo-evento="recorrente" style={{ background:T.card, borderRadius:14, padding:"9px 12px", marginBottom:6, borderLeft:`3px solid ${team.color}` }}>
                <div style={{ display:"flex", gap:12, alignItems:"center" }}>
                  <div style={{ width:40, height:40, borderRadius:20, background:`${team.color}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20, flexShrink:0 }}>🔄</div>
                  <div style={{ flex:1 }}>
                    <p style={{ margin:0, fontWeight:700, fontSize:15 }}>{(t.days||[]).map(d=>DAYS_PT[d]).join(", ")} · {t.time}</p>
                {eventDateShort(parseEventDay(nextOccurrence(t.days, t.time))) && <p data-event-date style={{ margin:0, fontSize:13, fontWeight:600, color:T.sub }}>Próximo: {eventDateShort(parseEventDay(nextOccurrence(t.days, t.time)))}</p>}
                    <p style={{ margin:0, fontSize:13, color:T.sub }}>📍 {t.location}{fcText(fc[t.id])}</p>
                <TacticLine t={t} team={team} />
                    {t.notes&&<p style={{ margin:0, fontSize:12, color:T.sub }}>{t.notes}</p>}
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", alignSelf:"flex-start", gap:4, flexShrink:0 }}>
                  <TipoTag tipo="recorrente" />
                  {isAdmin&&<div style={{ display:"flex", gap:6, flexShrink:0 }}>
                    <button onClick={()=>setEditTarget(t)} style={{ background:"none",border:"none",fontSize:18,cursor:"pointer",color:T.sub }}>✏️</button>
                    <button onClick={()=>{ if (window.confirm("Eliminar este treino? Não tem volta.")) onDelete(t.id); }} aria-label="Eliminar" style={{ background:"none",border:"none",fontSize:18,cursor:"pointer",color:T.sub }}>🗑️</button>
                  </div>}
                  </div>
                </div>
                {isAdmin && onLogSession && (
                  <button onClick={()=>setLogTarget(t)} style={{ display:"block", width:"100%", marginTop:8, padding:"8px", borderRadius:10, border:`1.5px solid ${team.color}`, background:`${team.color}12`, color:team.color, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", textAlign:"center" }}>📋 Registar sessão</button>
                )}
                <PresBar t={t} presences={presences} myMember={myMember} team={team} members={members} onSetPresence={onSetPresence} isAdmin={isAdmin} />
              </div>
            ))}
          </>
        )}

        {/* Month groups */}
        {Object.entries(byMonth).map(([month, evts]) => {
          const isCollapsed = !mesAberto(month);
          const totalSessions = evts.length;
          const totalPresent = evts.reduce((s, t) => s + Object.values(presences[t.id]||{}).filter(x=>x==="present").length, 0);
          return (
            <div key={month}>
              <button onClick={() => toggleMonth(month)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, background:"transparent", border:"none", cursor:"pointer", padding:"14px 0 8px", fontFamily:"inherit" }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <span style={{ fontSize:15, fontWeight:900, color:team.color, textTransform:"uppercase", letterSpacing:0.8 }}>{month}</span>
                  <span style={{ fontSize:12, color:T.sub, fontWeight:600 }}>{plural(totalSessions, "sessão", "sessões")}</span>
                  {totalPresent>0 && <span style={{ fontSize:12, color:T.green, fontWeight:700 }}>· {totalPresent} ✓</span>}
                </div>
                <span style={{ fontSize:16, color:T.sub }}>{isCollapsed ? "▶" : "▼"}</span>
              </button>
              {!isCollapsed && evts.map(t => <EventCard key={t.id} fc={fc[t.id]} t={t} team={team} members={members} isAdmin={isAdmin} ctxMenu={ctxMenu} setCtxMenu={setCtxMenu} onDelete={onDelete} setEditTarget={setEditTarget} myMember={myMember} presences={presences} onSetPresence={onSetPresence} onEditResultado={onEdit} />)}
            </div>
          );
        })}

        {Object.keys(byMonth).length===0 && recurring.length===0 && (
          <div style={{ textAlign:"center", padding:"52px 0", color:T.sub }}>
            <p style={{ fontSize:44 }}>📋</p>
            <p style={{ fontWeight:700, fontSize:17 }}>Sem eventos{showPast?"":" futuros"}</p>
            {!showPast && <p style={{ fontSize:14 }}>Toca em "Passado" para ver histórico</p>}
            {isAdmin && <p style={{ fontSize:14 }}>Ou "Acrescentar" para criar</p>}
          </div>
        )}
      </div>

      {/* Filter sheet */}
      {showFilter && (
        <Sheet title="Filtros" onClose={()=>setShowFilter(false)}>
          <p style={{ margin:"0 0 8px", fontWeight:700, fontSize:12, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Tipo de evento</p>
          {[[null,"📅 Todos"],["recorrente","🔄 Recorrente"],["treino","📅 Treino único"],["jogo","⚽ Jogo"]].map(([v,l])=>(
            <button key={String(v)} onClick={()=>{setFilterType(v);setShowFilter(false);}} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",width:"100%",padding:"14px 0",background:"transparent",border:"none",borderBottom:`1px solid ${T.border}`,cursor:"pointer",fontFamily:"inherit",fontSize:15 }}>
              <span>{l}</span>
              {filterType===v&&<span style={{color:T.green,fontWeight:700}}>✓</span>}
            </button>
          ))}
          <div style={{height:12}}/>
          <PrimaryBtn onClick={()=>setShowFilter(false)} color={team.color}>Fechar</PrimaryBtn>
        </Sheet>
      )}
      {showJogos && isAdmin && <JogosPanel team={team} trainings={trainings} onClose={()=>setShowJogos(false)}
        onEditJogo={t=>setEditTarget(t)}
        onDeleteJogo={t=>{ if (window.confirm("Eliminar este jogo? Não tem volta.")) onDelete(t.id); }}
        onResultado={t=>setResultTarget(t)}
        onApagarResultado={t=>{ if (window.confirm("Apagar o resultado deste jogo? O jogo mantém-se.")) onEdit(t.id, { goalsFor:null, goalsAgainst:null, ...limpaAtribuicao(t) }).catch(()=>{}); }} />}
      {resultTarget && isAdmin && <ResultadoModal team={team} training={trainings.find(x=>x.id===resultTarget.id)||resultTarget} onSave={onEdit} onClose={()=>setResultTarget(null)} />}
      {modal==="treino"      && <AddSingleTrainingModal isAdmin={tacticAdmin} team={team} onAdd={async t=>{await onAddType(t);setModal(null);}} onClose={()=>setModal(null)} />}
      {modal==="recorrente"  && <AddRecurringModal isAdmin={tacticAdmin} team={team} onAdd={async t=>{await onAddType(t);setModal(null);}} onClose={()=>setModal(null)} />}
      {modal==="jogo"        && <AddMatchModal isAdmin={tacticAdmin} team={team} members={members} onAdd={async t=>{await onAddType(t);setModal(null);}} onClose={()=>setModal(null)} />}
      {editTarget && editTarget.type==="treino"      && <EditSingleTrainingModal isAdmin={tacticAdmin} team={team} training={editTarget} onEdit={onEdit} onClose={()=>setEditTarget(null)} />}
      {editTarget && editTarget.type==="jogo"        && <EditMatchModal isAdmin={tacticAdmin} team={team} members={members} training={editTarget} onEdit={onEdit} onClose={()=>setEditTarget(null)} />}
      {editTarget && editTarget.type==="recorrente"  && <EditRecurringModal isAdmin={tacticAdmin} team={team} training={editTarget} onEdit={onEdit} onClose={()=>setEditTarget(null)} />}
      {logTarget && onLogSession && <LogSessionModal training={logTarget} existingDates={trainings.filter(t=>t.teamId===team.id&&t.type==="treino"&&placeKey(t.location)===placeKey(logTarget.location)&&t.time===logTarget.time).map(t=>t.date)} onLog={d=>onLogSession(logTarget,d,presences[logTarget.id]||{})} onClose={()=>setLogTarget(null)} />}
    </div>
  );
};

// valores em cêntimos inteiros nos totais por mês (sem erros de vírgula flutuante)
const toCents = x => Math.round(Number(x) * 100);

const TreasuryTab = ({ team, fines, members, expenses, isAdmin, onAddExpense, onEditExpense, onDeleteExpense }) => {
  const money = useMoney();
  const sgnC = c => (c === 0 || Object.is(c, -0)) ? money(0) : `${c < 0 ? "-" : "+"}${money(Math.abs(c) / 100)}`; // c em cêntimos
  const tf = fines.filter(f=>f.teamId===team.id&&f.paid);
  const te = expenses.filter(e=>e.teamId===team.id);
  const income = tf.reduce((s,f)=>s+f.amount,0);
  const spent = te.reduce((s,e)=>s+Math.abs(e.amount),0);
  const balance = income - spent;
  const gm = id => members.find(m=>m.id===id);
  // data do movimento: multas pagas pela data do pagamento (paid_at, dia local), com a data da multa como recurso; despesas pelo dia local
  const allTx = [...tf.map(f=>({...f,type:"in",label:`Multa — ${fineSemMembro(f) ? fineNomeRemovido(f) : gm(f.memberId)?.name}`,day:localDay(f.paidAt)||localDay(f.date)})),...te.map(e=>({...e,type:"out",label:e.description,day:localDay(e.date)}))].sort((a,b)=>b.day.localeCompare(a.day));
  // agrupar por mês (AAAA-MM); sem data (ou inválida) fica num grupo à parte, no fim
  const months = [];
  const at = {};
  allTx.forEach(tx => {
    const key = tx.day ? tx.day.slice(0, 7) : "";
    if (!(key in at)) { at[key] = months.length; months.push({ key, txs:[], inC:0, outC:0 }); }
    const g = months[at[key]];
    g.txs.push(tx);
    if (tx.type === "in") g.inC += toCents(tx.amount); else g.outC += toCents(Math.abs(tx.amount));
  });
  // mês atual aberto, os outros (e os futuros) fechados; a escolha do utilizador fica guardada por mês e não muda com os dados
  const currentKey = todayLocal().slice(0, 7);
  const [monthOpen, setMonthOpen] = useState({});
  useEffect(() => { setMonthOpen({}); }, [team.id]); // ao trocar de equipa só o mês corrente fica aberto
  const [editingExp, setEditingExp] = useState(null);
  const canEditExp = isAdmin && !!onEditExpense && !!onDeleteExpense;
  const isOpen = key => (key in monthOpen) ? monthOpen[key] : (key !== "" && key === currentKey);
  const monthTitle = key => key ? `${MESES_PT[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}` : "Sem data";
  return (
    <div style={{ padding:"14px 16px 100px" }}>
      <div style={{ background:T.card, borderRadius:20, padding:"14px 18px 12px", marginBottom:10 }}>
        <p style={{ margin:0, color:T.sub, fontSize:12, fontWeight:600, textTransform:"uppercase" }}>Saldo disponível</p>
        <p style={{ margin:"0 0 10px", fontSize:42, fontWeight:900, color:balance>=0?T.green:T.brand, letterSpacing:-2 }}>{money(balance)}</p>
        <div style={{ display:"flex", background:T.bg, borderRadius:12, overflow:"hidden" }}>
          <div style={{ flex:1, padding:"12px 16px" }}><p style={{ margin:0, fontSize:11, color:T.sub }}>Entradas</p><p style={{ margin:0, fontSize:20, fontWeight:800, color:T.green }}>+{money(income)}</p></div>
          <div style={{ width:1, background:T.border }} />
          <div style={{ flex:1, padding:"12px 16px" }}><p style={{ margin:0, fontSize:11, color:T.sub }}>Saídas</p><p style={{ margin:0, fontSize:20, fontWeight:800, color:T.brand }}>-{money(spent)}</p></div>
        </div>
      </div>
      {isAdmin && (
        <button onClick={onAddExpense} style={{ width:"100%", background:T.navy, color:"#fff", border:"none", borderRadius:14, minHeight:44, padding:"12px", fontSize:15, fontWeight:800, cursor:"pointer", marginBottom:12, fontFamily:"inherit" }}>+ Registar despesa</button>
      )}
      <Sec label={`Movimentos (${allTx.length})`} />
      {months.map(g => {
        const open = isOpen(g.key);
        const net = g.inC - g.outC;
        return (
          <div key={g.key || "none"} data-month={g.key || "none"} style={{ marginBottom:10 }}>
            <button onClick={() => setMonthOpen(p => ({ ...p, [g.key]: !open }))} aria-expanded={open}
              style={{ display:"flex", alignItems:"center", gap:10, width:"100%", minHeight:44, padding:"8px 12px", background:T.card, border:"none", borderRadius:12, cursor:"pointer", fontFamily:"inherit", textAlign:"left", marginBottom:open?7:0 }}>
              <span aria-hidden="true" style={{ fontSize:12, color:T.sub, width:14, flexShrink:0 }}>{open ? "▼" : "▶"}</span>
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontWeight:800, fontSize:15 }}>{monthTitle(g.key)}</p>
                <p style={{ margin:0, fontSize:12, color:T.sub }}>{plural(g.txs.length, "movimento", "movimentos")} · <span style={{ color:T.green }}>{sgnC(g.inC)}</span> · <span style={{ color:T.brand }}>{sgnC(-g.outC)}</span></p>
              </div>
              <span style={{ fontWeight:800, fontSize:15, color:net>=0?T.green:T.brand, flexShrink:0 }}>{sgnC(net)}</span>
            </button>
            {open && <MinList dataId={`caixa-${g.key || "none"}`} itens={g.txs} vis={5} resetKey={team.id} placeholder="Pesquisar movimento…" filtrar={(tx, q) => minNorm(tx.label).includes(q)}
              chips={[{ id:"in", label:"Entradas", test:tx => tx.type === "in" }, { id:"out", label:"Saídas", test:tx => tx.type === "out" }]}
              renderItem={(tx, i) => (
              <div key={`${tx.type}-${tx.id ?? i}`} style={{ background:T.card, borderRadius:12, padding:"9px 12px", marginBottom:6, display:"flex", alignItems:"center", gap:12 }}>
                <div style={{ width:38, height:38, borderRadius:19, background:tx.type==="in"?`${T.green}18`:`${T.brand}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>{tx.type==="in"?"⬆️":"⬇️"}</div>
                <div style={{ flex:1 }}>
                  <p style={{ margin:0, fontWeight:600, fontSize:14 }}>{tx.label}</p>
                  <p style={{ margin:0, fontSize:12, color:T.sub }}>{fmtDay(tx.day)}</p>
                </div>
                <p style={{ margin:0, fontWeight:800, fontSize:17, color:tx.type==="in"?T.green:T.brand }}>{tx.type==="in"?"+":"-"}{money(Math.abs(tx.amount))}</p>
                {canEditExp && tx.type==="out" && (
                  <div style={{ display:"flex", flexShrink:0 }}>
                    <button onClick={() => setEditingExp(tx)} aria-label="Editar despesa" style={{ minWidth:44, minHeight:44, background:"none", border:"none", fontSize:16, cursor:"pointer" }}>✏️</button>
                    <button onClick={() => { if (window.confirm(`Apagar a despesa "${tx.label}" (${money(Math.abs(tx.amount))})? Não tem volta.`)) onDeleteExpense(tx.id); }} aria-label="Apagar despesa" style={{ minWidth:44, minHeight:44, background:"none", border:"none", fontSize:16, cursor:"pointer" }}>🗑️</button>
                  </div>
                )}
              </div>
            )} />}
          </div>
        );
      })}
      {editingExp && canEditExp && <AddExpenseModal team={team} expense={editingExp} onSave={onEditExpense} onClose={()=>setEditingExp(null)} />}
    </div>
  );
};

// ── ABA USERS (painel de super admin): equipas, membros, emails e histórico de multas ──
// Só leitura. Dados: get_app_activity_totals + get_admin_teams_overview (as duas únicas rpc desta aba).
const adminErrPt = e => {
  const m = String(e && e.message ? e.message : "");
  if (/not authorized|permission denied|42501|Sem permissão|403/i.test(m)) return "Sem permissão";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sem ligação à internet";
  if (/JWT|expired/i.test(m)) return "A sessão expirou: volta a entrar";
  if (/resposta inválida/i.test(m)) return "Resposta inválida do servidor";
  return errPt(e, "erro desconhecido");
};
const ROLE_PT = { admin:"admin", player:"jogador", treinador:"treinador", diretor:"diretor" };
const eur = (c, code) => fmtMoney(c / 100, code || ""); // montantes em cêntimos inteiros; sem símbolo quando a base de dados não diz a moeda
const dotsDay = v => { const d = localDay(v); return d ? `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : null; }; // DD.MM.YYYY (dia local, via localDay)
const ADMIN_DAY = 86400000;
const adminAgeMs = iso => { const t = iso ? Date.parse(iso) : NaN; return isNaN(t) ? Infinity : Date.now() - t; };

// valida e normaliza as duas respostas; qualquer forma inesperada lança "resposta inválida" (nunca ecrã vazio nem números inventados)
const parseAdminUsers = (tot, ov) => {
  const bad = () => new Error("resposta inválida");
  const t = Array.isArray(tot) ? tot[0] : tot;
  const num = v => (v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v))) ? Number(v) : null;
  if (!t || typeof t !== "object" || [t.users, t.active_7d, t.active_30d].some(v => num(v) === null)) throw bad();
  const list = ov == null ? [] : ov;
  if (!Array.isArray(list)) throw bad();
  const cents = v => { if (v == null || v === "") return 0; const n = Number(v); if (!Number.isFinite(n)) throw bad(); return Math.round(n * 100); };
  const count = (v, dflt) => { if (v == null || v === "") return dflt; const n = Number(v); if (!Number.isFinite(n)) throw bad(); return n; };
  const teams = list.map(x => {
    if (!x || typeof x !== "object" || x.id == null) throw bad();
    const mem = x.members == null ? [] : x.members;
    if (!Array.isArray(mem)) throw bad();
    const members = mem.map((m, i) => {
      if (!m || typeof m !== "object") throw bad();
      const fl = m.fines == null ? [] : m.fines;
      if (!Array.isArray(fl)) throw bad();
      return {
        key: m.member_id != null ? String(m.member_id) : `${x.id}-${i}`,
        role: m.role || "", name: (m.name || "").trim(), email: (m.email || "").trim(), last: m.last_sign_in_at || null,
        finesCount: count(m.fines_count, fl.length), total: cents(m.fines_total), unpaid: cents(m.unpaid_total),
        fines: fl.map(f => ({ reason: (f && f.reason) || "", amount: cents(f && f.amount), paid: !!(f && f.paid), date: f && f.date || null, paidAt: f && f.paid_at || null })),
      };
    });
    return {
      id: String(x.id), name: x.name || "", emoji: x.emoji || "⚽", season: x.season || "", sport: x.sport || "", currency: curCode(x.currency),
      membersCount: count(x.members_count, members.length), playersCount: count(x.players_count, members.filter(m => m.role === "player").length),
      unpaid: members.reduce((a, m) => a + m.unpaid, 0), members,
    };
  });
  return { totals: { users: num(t.users), a7: num(t.active_7d), a30: num(t.active_30d) }, teams };
};

// ── Atividade por equipa (separador Equipas, só super admin) ──
// Só datas e números por equipa, calculados no ecrã a partir da resposta da rpc get_admin_teams_overview (a mesma da aba Users): nada novo na base de dados.
// "Ação" = multa atribuída (data da multa) ou multa paga (data do pagamento). Última atividade = o mais recente entre uma ação e o último login de um membro.
// Datas futuras ignoram-se. Nunca sai daqui um nome, email ou telefone: só a data da última atividade e as contagens.
const atividadeEquipa = (team, agora) => {
  const now = agora instanceof Date ? agora.getTime() : Number(agora);
  const ts = v => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) && t <= now ? t : null; };
  let ultima = null, a7 = 0, a30 = 0;
  const marca = t => { if (t !== null && (ultima === null || t > ultima)) ultima = t; };
  ((team && Array.isArray(team.members)) ? team.members : []).forEach(m => {
    if (!m) return;
    marca(ts(m.last));
    (Array.isArray(m.fines) ? m.fines : []).forEach(f => {
      [f && f.date, f && f.paidAt].forEach(v => { const t = ts(v); if (t === null) return; marca(t); const d = now - t; if (d <= 7 * ADMIN_DAY) a7++; if (d <= 30 * ADMIN_DAY) a30++; });
    });
  });
  const dias = ultima === null ? null : Math.floor((now - ultima) / ADMIN_DAY);
  return { ultima: ultima === null ? null : new Date(ultima).toISOString(), dias, a7, a30, estado: dias !== null && dias < 7 ? "ativa" : dias !== null && dias < 30 ? "pouca" : "parada" };
};
const ATIV_ROTULO = { ativa:"Ativa", pouca:"Pouco ativa", parada:"Parada" };
const AtividadeEquipa = ({ act, teamId }) => {
  if (act.status !== "ok") return null; // a carregar ou com erro: o aviso aparece uma vez por cima da lista
  const eq = (act.data.teams || []).find(x => String(x.id) === String(teamId));
  if (!eq) return <p data-atividade="sem-dados" style={{ margin:"8px 0 0", fontSize:12, color:T.sub }}>🕒 Sem dados de atividade</p>;
  const a = atividadeEquipa(eq, new Date());
  const cor = a.estado === "ativa" ? T.green : a.estado === "pouca" ? "#B45309" : T.brand;
  return (
    <div data-atividade="equipa" data-atividade-estado={a.estado} style={{ marginTop:8 }}>
      <p style={{ margin:"0 0 6px", fontSize:13, color:"#1a1a1f", display:"flex", flexWrap:"wrap", alignItems:"center", gap:6 }}>
        <span data-atividade-ultima>🕒 {a.ultima ? `Última atividade: ${dotsDay(a.ultima)}` : "Sem atividade registada"}</span>
        <span data-atividade-estado-texto style={{ fontSize:11, fontWeight:800, padding:"2px 8px", borderRadius:6, background:`${cor}22`, color:cor }}>{ATIV_ROTULO[a.estado]}</span>
      </p>
      <div style={{ display:"flex", gap:6 }}>
        {[["7 dias", a.a7, "a7"], ["30 dias", a.a30, "a30"]].map(([rot, n, k]) => (
          <div key={k} data-atividade-acoes={k} style={{ flex:1, background:T.bg, borderRadius:10, padding:"8px 6px", textAlign:"center" }}>
            <p style={{ margin:0, fontWeight:800, fontSize:14 }}>{plural(n, "ação", "ações")}</p>
            <p style={{ margin:0, fontSize:10, color:T.sub }}>nos últimos {rot}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── Jogadores (aba Users): UMA linha por pessoa. Junta pelo email (sem maiúsculas nem espaços a mais); sem email não há como juntar: uma linha por registo. ──
// Só leitura, sobre os dados já carregados (get_admin_teams_overview). Último acesso = o mais recente de todas as equipas; multas somadas por moeda.
const agruparJogadores = teams => {
  const mapa = new Map();
  (Array.isArray(teams) ? teams : []).forEach(tm => (Array.isArray(tm && tm.members) ? tm.members : []).forEach(m => {
    if (!m) return;
    const em = normTxt(m.email);
    const k = em ? "e:" + em : "s:" + tm.id + "/" + m.key;
    let p = mapa.get(k);
    if (!p) { p = { key:k, name:"", email:"", last:null, teams:[], finesCount:0, byCur:[] }; mapa.set(k, p); }
    if (!p.name && m.name) p.name = m.name;
    if (!p.email && m.email) p.email = m.email;
    if (m.last && (!p.last || Date.parse(m.last) > Date.parse(p.last))) p.last = m.last;
    p.teams.push({ id:tm.id, name:tm.name, emoji:tm.emoji, sport:tm.sport, currency:tm.currency, role:m.role, memberKey:m.key, finesCount:m.finesCount, total:m.total, unpaid:m.unpaid, fines:m.fines || [] });
    p.finesCount += m.finesCount;
    let c = p.byCur.find(x => x.currency === tm.currency);
    if (!c) { c = { currency:tm.currency, total:0, unpaid:0 }; p.byCur.push(c); }
    c.total += m.total; c.unpaid += m.unpaid;
  }));
  return [...mapa.values()].sort((a, b) => normTxt(a.name || "~").localeCompare(normTxt(b.name || "~"), "pt") || a.key.localeCompare(b.key));
};
// texto das multas de uma pessoa: "N multas · total X · por pagar Y" (várias moedas: somadas por moeda com " + ")
const multasPessoaTxt = p => `${plural(p.finesCount, "multa", "multas")} · total ${p.byCur.map(c => eur(c.total, c.currency)).join(" + ") || eur(0, "")} · por pagar ${p.byCur.map(c => eur(c.unpaid, c.currency)).join(" + ") || eur(0, "")}`;

// Ordenação da aba Users (só sobre os dados já carregados): chip "🕒 Mais recentes" com 3 estados: ordem normal -> "recentes" (último acesso do mais recente ao mais antigo, ↓) ->
// "antigos" (do mais antigo ao mais recente, ↑) -> ordem normal. Usa o mesmo dia local que se mostra com dotsDay; "Nunca" fica sempre no fim; empate: nome.
// Serve para pessoas (vista Jogadores) e para membros dentro de cada equipa (vista Por equipa). Ordem normal = a de sempre (não se mexe).
const cmpNomeAdmin = (a, b) => normTxt(a.name || "~").localeCompare(normTxt(b.name || "~"), "pt") || String(a.key || "").localeCompare(String(b.key || ""));
const cmpAcessoAdmin = dir => (a, b) => {
  const da = localDay(a.last), db = localDay(b.last);
  if (da !== db) return !da ? 1 : !db ? -1 : (da < db ? 1 : -1) * dir;
  return cmpNomeAdmin(a, b);
};
const ordenarAdmin = (lista, ordem) => ordem === "recentes" ? lista.slice().sort(cmpAcessoAdmin(1)) : ordem === "antigos" ? lista.slice().sort(cmpAcessoAdmin(-1)) : lista;
const ORDEM_ADMIN_SEG = { nome:"recentes", recentes:"antigos", antigos:"nome" };
const AdminUsersSection = ({ act, onRetry, StatCard, onOpenTeam, teamsList }) => {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState({});   // equipas expandidas
  const [openM, setOpenM] = useState({}); // membros expandidos (histórico de multas)
  const [vista, setVista] = useState("jogadores"); // "jogadores" (uma linha por pessoa) ou "equipas" (a vista de sempre, por equipa)
  const [openP, setOpenP] = useState({}); // pessoas expandidas
  const [ordem, setOrdem] = useState("nome"); // "nome" (ordem normal) | "recentes" | "antigos": vale nas duas vistas e mantém-se ao mudar de filtro ou pesquisa
  const num = v => v === null || v === undefined ? "—" : String(v);
  const tt = act.data && act.data.totals;
  const cards = (
    <div style={{ display:"flex", gap:"clamp(4px, 1.5vw, 8px)", marginBottom:12 }}>
      <StatCard cols={3} label="Utilizadores" value={act.status==="loading" ? "…" : num(tt && tt.users)} color="#6c47ff" />
      <StatCard cols={3} label="Ativos 7 dias" value={act.status==="loading" ? "…" : num(tt && tt.a7)} color={T.navy} />
      <StatCard cols={3} label="Ativos 30 dias" value={act.status==="loading" ? "…" : num(tt && tt.a30)} color={T.navy} />
    </div>
  );
  if (act.status === "loading" || act.status === "idle") return <>{cards}<Spinner msg="A carregar utilizadores..." /></>;
  if (act.status === "error") return (
    <>
      {cards}
      <div role="alert" style={{ background:"#FFE5E5", borderRadius:12, padding:"12px 16px", fontSize:14, color:"#8A0000", marginBottom:12 }}>Não foi possível carregar a atividade: {act.error}</div>
      <button onClick={onRetry} style={{ width:"100%", minHeight:48, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Tentar novamente</button>
    </>
  );
  const teams = act.data.teams;
  const nq = normTxt(q);
  const filtering = nq !== "" || filter !== "all";
  const keepText = m => !nq || normTxt(m.name).includes(nq) || normTxt(m.email).includes(nq);
  const keepAge = m => {
    const age = adminAgeMs(m.last);
    if (filter === "a7") return age <= 7 * ADMIN_DAY;
    if (filter === "i30") return !(age <= 30 * ADMIN_DAY);
    return true;
  };
  // pesquisa pelo nome da equipa: mostra a equipa com todos os membros (o filtro de atividade continua a aplicar-se)
  const shown = teams.map(tm => {
    const byTeam = nq !== "" && normTxt(tm.name).includes(nq);
    return { tm, byTeam, ms: ordenarAdmin(tm.members.filter(m => keepAge(m) && (byTeam || keepText(m))), ordem) };
  }).filter(x => !filtering || x.ms.length > 0 || (x.byTeam && filter === "all"));
  const chips = [["all","Todos"],["a7","Ativos 7 dias"],["i30","Inativos 30+ dias"]];
  const isOpen = id => id in open ? open[id] : filtering;
  const vistaBotoes = (
    <div role="group" aria-label="Ver por" data-vista style={{ display:"flex", gap:6, marginBottom:10 }}>
      {[["jogadores", "👤 Jogadores"], ["equipas", "👥 Por equipa"]].map(([id, label]) => (
        <button key={id} aria-pressed={vista === id} onClick={() => { setVista(id); setOpen({}); setOpenP({}); }} style={{ flex:1, minHeight:44, padding:"0 12px", borderRadius:12, border:`1.5px solid ${vista === id ? T.navy : T.border}`, background:vista === id ? T.navy : "transparent", color:vista === id ? "#fff" : T.sub, fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>{label}</button>
      ))}
    </div>
  );
  const ordemChip = (
    <button data-ordenar-chip={ordem} aria-pressed={ordem !== "nome"} onClick={() => setOrdem(ORDEM_ADMIN_SEG[ordem])} style={{ minHeight:44, padding:"0 14px", borderRadius:22, border:`1.5px solid ${ordem !== "nome" ? T.navy : T.border}`, background:ordem !== "nome" ? T.navy : "transparent", color:ordem !== "nome" ? "#fff" : T.text, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{ordem === "recentes" ? "🕒 Mais recentes ↓" : ordem === "antigos" ? "🕒 Mais antigos ↑" : "🕒 Mais recentes"}</button>
  );
  if (vista === "jogadores") {
    const todos = agruparJogadores(teams);
    const pessoas = ordenarAdmin(todos.filter(p => keepAge(p) && (!nq || normTxt(p.name).includes(nq) || normTxt(p.email).includes(nq))), ordem);
    const abre = id => !!openP[id];
    const abrirEquipa = id => (onOpenTeam && Array.isArray(teamsList) && teamsList.some(x => String(x.id) === String(id))) ? () => onOpenTeam(teamsList.find(x => String(x.id) === String(id)).id, teamsList) : null;
    return (
      <>
        {cards}
        {vistaBotoes}
        <FI type="search" placeholder="Pesquisar por nome ou email" aria-label="Pesquisar por nome ou email" value={q} onChange={e=>{ setQ(e.target.value); setOpenP({}); }} style={{ marginBottom:8 }} />
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:10 }}>
          {chips.map(([id,label]) => (
            <button key={id} aria-pressed={filter===id} onClick={()=>{ setFilter(id); setOpenP({}); }} style={{ minHeight:44, padding:"0 14px", borderRadius:22, border:`1.5px solid ${filter===id?T.navy:T.border}`, background:filter===id?T.navy:"transparent", color:filter===id?"#fff":T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{label}</button>
          ))}
          {ordemChip}
        </div>
        <p data-jogadores-total style={{ margin:"0 0 10px", fontSize:12, color:"#5F5F66" }}>{plural(pessoas.length, "jogador", "jogadores")}</p>
        {pessoas.length === 0 && <p style={{ textAlign:"center", color:"#5F5F66", padding:"24px 0", fontSize:14 }}>{filtering ? "Nenhum jogador encontrado" : "Sem jogadores"}</p>}
        <MinList dataId="admin-jogadores" itens={pessoas} vis={5} limiar={9999} forcarTodos={filtering} renderItem={p => {
          const o = abre(p.key), acc = dotsDay(p.last);
          return (
            <div key={p.key} className="mt-hover" data-jogador={p.key} style={{ background:T.card, borderRadius:14, marginBottom:10, overflow:"hidden" }}>
              <button onClick={()=>setOpenP(x=>({ ...x, [p.key]: !o }))} aria-expanded={o} style={{ display:"block", width:"100%", minHeight:56, padding:"12px 16px", background:"none", border:"none", cursor:"pointer", textAlign:"left", fontFamily:"inherit", boxSizing:"border-box" }}>
                <span style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ flex:1, minWidth:0, fontWeight:800, fontSize:15, color:T.text, overflowWrap:"anywhere" }}>{p.name || "Sem nome"}</span>
                  <span aria-hidden="true" style={{ fontSize:12, color:T.sub }}>{o ? "▲" : "▼"}</span>
                </span>
                <span style={{ display:"block", fontSize:12, color: p.email ? T.text : "#5F5F66", marginTop:2, overflowWrap:"anywhere" }}>{p.email || "Sem conta"}</span>
                <span data-jogador-equipas style={{ display:"block", fontSize:12, color:"#5F5F66", marginTop:2, overflowWrap:"anywhere" }}>{p.teams.map(t => `${t.name || "Sem nome"} (${(t.role === "player" ? roleWord(t.sport, false, true) : ROLE_PT[t.role]) || t.role || "membro"})`).join(" · ")}</span>
                <span style={{ display:"block", fontSize:12, color:"#5F5F66", marginTop:2 }}>Último acesso: {acc || "Nunca"}</span>
                <span data-jogador-multas style={{ display:"block", fontSize:12, color:"#5F5F66", marginTop:2 }}>{multasPessoaTxt(p)}</span>
              </button>
              {o && (
                <div style={{ padding:"0 12px 12px" }}>
                  {p.teams.map((t, ti) => {
                    const ab = abrirEquipa(t.id);
                    return (
                      <div key={t.id + "/" + ti} data-jogador-equipa={t.id} style={{ background:T.bg, borderRadius:12, marginTop:8, padding:"10px 12px" }}>
                        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                          <span style={{ flex:1, minWidth:0, fontWeight:800, fontSize:14, overflowWrap:"anywhere" }}>{t.emoji} {t.name || "Sem nome"}</span>
                          <span style={{ fontSize:11, fontWeight:700, color:T.navy, border:`1px solid ${T.border}`, borderRadius:6, padding:"1px 6px", flexShrink:0 }}>{(t.role === "player" ? roleWord(t.sport, false, true) : ROLE_PT[t.role]) || t.role || "membro"}</span>
                          {ab && <button data-abrir-equipa={t.id} onClick={ab} style={{ minHeight:44, padding:"0 14px", borderRadius:12, border:`2px solid ${T.navy}`, background:"#fff", color:T.navy, fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Abrir equipa</button>}
                        </div>
                        <p style={{ margin:"4px 0 0", fontSize:12, color:"#5F5F66" }}>{plural(t.finesCount, "multa", "multas")} · total {eur(t.total, t.currency)} · por pagar {eur(t.unpaid, t.currency)}</p>
                        {t.fines.length === 0 && <p style={{ margin:"4px 0 0", fontSize:12, color:"#5F5F66" }}>Sem multas</p>}
                        {t.fines.map((f, i) => {
                          const d = dotsDay(f.date), pd = dotsDay(f.paidAt);
                          return (
                            <div key={i} data-fine style={{ display:"flex", gap:8, alignItems:"flex-start", padding:"6px 0", borderTop:`1px solid ${T.border}`, marginTop:i === 0 ? 6 : 0 }}>
                              <div style={{ flex:1, minWidth:0 }}>
                                <p style={{ margin:0, fontSize:13, fontWeight:600, overflowWrap:"anywhere" }}>{f.reason || "Sem motivo"}</p>
                                <p style={{ margin:"1px 0 0", fontSize:11, color:"#5F5F66" }}>{d || "Sem data"}{f.paid ? ` · paga em ${pd || "data desconhecida"}` : ""}</p>
                              </div>
                              <div style={{ textAlign:"right", flexShrink:0 }}>
                                <p style={{ margin:0, fontSize:13, fontWeight:800 }}>{eur(f.amount, t.currency)}</p>
                                <p style={{ margin:0, fontSize:11, fontWeight:700, color: f.paid ? T.green : T.brand }}>{f.paid ? "Paga" : "Por pagar"}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }} />
      </>
    );
  }
  return (
    <>
      {cards}
      {vistaBotoes}
      <FI type="search" placeholder="Pesquisar por nome, email ou equipa" aria-label="Pesquisar por nome, email ou equipa" value={q} onChange={e=>{ setQ(e.target.value); setOpen({}); }} style={{ marginBottom:8 }} />
      <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:10 }}>
        {chips.map(([id,label]) => (
          <button key={id} aria-pressed={filter===id} onClick={()=>{ setFilter(id); setOpen({}); }} style={{ minHeight:44, padding:"0 14px", borderRadius:22, border:`1.5px solid ${filter===id?T.navy:T.border}`, background:filter===id?T.navy:"transparent", color:filter===id?"#fff":T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{label}</button>
        ))}
        {ordemChip}
      </div>
      <p style={{ margin:"0 0 10px", fontSize:12, color:"#5F5F66" }}>{plural(shown.length, "equipa", "equipas")}{filtering ? ` com ${plural(shown.reduce((a,x)=>a+x.ms.length,0), "membro", "membros")}` : ""}</p>
      {shown.length === 0 && <p style={{ textAlign:"center", color:"#5F5F66", padding:"24px 0", fontSize:14 }}>{filtering ? "Nenhum membro encontrado" : "Sem equipas"}</p>}
      <MinList dataId="admin-users-equipas" itens={shown} vis={5} limiar={9999} forcarTodos={filtering} renderItem={({ tm, ms }) => {
        const o = isOpen(tm.id);
        return (
          <div key={tm.id} className="mt-hover" data-team={tm.id} style={{ background:T.card, borderRadius:14, marginBottom:10, overflow:"hidden" }}>
            <button onClick={()=>setOpen(p=>({ ...p, [tm.id]: !o }))} aria-expanded={o} style={{ display:"flex", alignItems:"center", gap:12, width:"100%", minHeight:56, padding:"12px 16px", background:"none", border:"none", cursor:"pointer", textAlign:"left", fontFamily:"inherit", boxSizing:"border-box" }}>
              <span style={{ fontSize:26 }}>{tm.emoji}</span>
              <span style={{ flex:1, minWidth:0 }}>
                <span style={{ display:"block", fontWeight:800, fontSize:15, color:T.text, overflowWrap:"anywhere" }}>{tm.name || "Sem nome"}</span>
                <span style={{ display:"block", fontSize:12, color:"#5F5F66" }}>{tm.season ? `${tm.season} · ` : ""}{isFreeSport(tm.sport) ? plural(tm.membersCount, "membro", "membros") : <>{plural(tm.playersCount, "jogador", "jogadores")} · {plural(tm.membersCount, "membro", "membros")}</>}</span>
              </span>
              <span style={{ textAlign:"right", flexShrink:0 }}>
                <span style={{ display:"block", fontWeight:900, fontSize:15, color: tm.unpaid > 0 ? T.brand : T.navy }}>{eur(tm.unpaid, tm.currency)}</span>
                <span style={{ display:"block", fontSize:11, color:"#5F5F66" }}>por pagar</span>
              </span>
              <span aria-hidden="true" style={{ fontSize:12, color:T.sub }}>{o ? "▲" : "▼"}</span>
            </button>
            {o && (
              <div style={{ padding:"0 12px 12px" }}>
                {ms.length === 0 && <p style={{ margin:"4px 4px 0", fontSize:13, color:"#5F5F66" }}>Sem membros</p>}
                {ms.map(m => {
                  const mo = !!openM[tm.id + "/" + m.key];
                  const acc = dotsDay(m.last);
                  return (
                    <div key={m.key} data-member={m.key} style={{ background:T.bg, borderRadius:12, marginTop:8, overflow:"hidden" }}>
                      <button onClick={()=>setOpenM(p=>({ ...p, [tm.id + "/" + m.key]: !mo }))} aria-expanded={mo} style={{ display:"block", width:"100%", padding:"10px 12px", background:"none", border:"none", cursor:"pointer", textAlign:"left", fontFamily:"inherit", boxSizing:"border-box" }}>
                        <span style={{ display:"flex", alignItems:"center", gap:8 }}>
                          <span style={{ flex:1, minWidth:0, fontWeight:800, fontSize:14, color:T.text, overflowWrap:"anywhere" }}>{m.name || "Sem nome"}</span>
                          <span style={{ fontSize:11, fontWeight:700, color:T.navy, border:`1px solid ${T.border}`, borderRadius:6, padding:"1px 6px", flexShrink:0 }}>{(m.role === "player" ? roleWord(tm.sport, false, true) : ROLE_PT[m.role]) || m.role || "membro"}</span>
                          <span aria-hidden="true" style={{ fontSize:11, color:T.sub }}>{mo ? "▲" : "▼"}</span>
                        </span>
                        <span style={{ display:"block", fontSize:12, color: m.email ? T.text : "#5F5F66", marginTop:2, overflowWrap:"anywhere" }}>{m.email || "Sem conta"}</span>
                        <span style={{ display:"block", fontSize:12, color:"#5F5F66", marginTop:2 }}>Último acesso: {acc || "Nunca"}</span>
                        <span style={{ display:"block", fontSize:12, color:"#5F5F66", marginTop:2 }}>{plural(m.finesCount, "multa", "multas")} · total {eur(m.total, tm.currency)} · por pagar {eur(m.unpaid, tm.currency)}</span>
                      </button>
                      {mo && (
                        <div style={{ padding:"0 12px 10px" }}>
                          {m.fines.length === 0 && <p style={{ margin:"0", fontSize:12, color:"#5F5F66" }}>Sem multas</p>}
                          {m.fines.map((f, i) => {
                            const d = dotsDay(f.date), pd = dotsDay(f.paidAt);
                            return (
                              <div key={i} data-fine style={{ display:"flex", gap:8, alignItems:"flex-start", padding:"6px 0", borderTop:`1px solid ${T.border}` }}>
                                <div style={{ flex:1, minWidth:0 }}>
                                  <p style={{ margin:0, fontSize:13, fontWeight:600, overflowWrap:"anywhere" }}>{f.reason || "Sem motivo"}</p>
                                  <p style={{ margin:"1px 0 0", fontSize:11, color:"#5F5F66" }}>{d || "Sem data"}{f.paid ? ` · paga em ${pd || "data desconhecida"}` : ""}</p>
                                </div>
                                <div style={{ textAlign:"right", flexShrink:0 }}>
                                  <p style={{ margin:0, fontSize:13, fontWeight:800 }}>{eur(f.amount, tm.currency)}</p>
                                  <p style={{ margin:0, fontSize:11, fontWeight:700, color: f.paid ? T.green : T.brand }}>{f.paid ? "Paga" : "Por pagar"}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      }} />
    </>
  );
};

// Falhas de envio de push registadas neste dispositivo (contador local); "Repor" apaga só o contador local.
const PushFailsCard = () => {
  const [f, setF] = useState(readPushFails);
  return (
    <div data-push-fails style={{ background:T.card, borderRadius:14, padding:"clamp(10px, 3vw, 14px) clamp(10px, 3vw, 16px)", marginBottom:8 }}>
      <p style={{ margin:"0 0 4px", fontSize:"clamp(10px, 2.9vw, 12px)", fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.4 }}>Falhas de envio de push</p>
      <p style={{ margin:0, fontSize:"clamp(18.7px, 5.8vw, 26px)", lineHeight:1.15, fontWeight:900, color:f.count > 0 ? "#C94F00" : T.navy }}>{f.count}</p>
      <p style={{ margin:"2px 0 0", fontSize:"clamp(11px, 3.2vw, 13px)", color:"#5F5F66", overflowWrap:"anywhere" }}>
        {f.count > 0 ? `Última: ${f.last || "—"}${f.at ? ` · ${new Date(f.at).toLocaleString("pt-PT")}` : ""}` : "Nenhuma neste dispositivo."} (contador local, só deste dispositivo)
      </p>
      {f.count > 0 && <button onClick={()=>{ clearPushFails(); setF(readPushFails()); }} style={{ marginTop:8, minHeight:44, padding:"0 16px", borderRadius:12, border:"2px solid #1a1a1f", background:"transparent", color:"#1a1a1f", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Repor contador</button>}
    </div>
  );
};

// ── ABA STATS: cartões de crescimento (só agregados; rpc get_app_growth_stats) ──
const MESES_CURTOS_PT = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const eurPt = n => fmtMoney(n, ""); // totais de todas as equipas: moedas diferentes, por isso sem símbolo
// valida e normaliza a resposta; forma inesperada lança "resposta inválida" (nunca números inventados)
const parseGrowth = raw => {
  const bad = () => new Error("resposta inválida");
  const g = Array.isArray(raw) ? raw[0] : raw;
  if (!g || typeof g !== "object") throw bad();
  const num = (v, required) => {
    if (v === null || v === undefined || v === "") { if (required) throw bad(); return 0; }
    const n = Number(v); if (!Number.isFinite(n)) throw bad(); return n;
  };
  const bm = g.by_month == null ? [] : g.by_month;
  if (!Array.isArray(bm)) throw bad();
  // últimos 6 meses, o mais recente primeiro
  const months = bm.map(m => {
    if (!m || typeof m.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m.month)) throw bad();
    return { month:m.month, users:num(m.new_users), teams:num(m.new_teams) };
  }).sort((a, b) => a.month < b.month ? 1 : -1).slice(0, 6);
  const finesTotal = num(g.fines_total), finesUnpaid = num(g.fines_unpaid), amountTotal = num(g.amount_total), amountUnpaid = num(g.amount_unpaid);
  const pct = (given, a, b) => (given === null || given === undefined || given === "") ? (b > 0 ? a / b * 100 : 0) : num(given);
  return {
    activeTeams:num(g.active_teams_30d, true), newTeams:num(g.new_teams_30d, true), newUsers:num(g.new_users_30d, true), push:num(g.push_subscriptions, true),
    finesTotal, finesUnpaid, pctCount:Math.round(pct(g.unpaid_pct_count, finesUnpaid, finesTotal)),
    amountTotal, amountUnpaid, pctAmount:Math.round(pct(g.unpaid_pct_amount, amountUnpaid, amountTotal)), months,
  };
};
const GrowthSection = ({ g, onRetry, StatCard }) => {
  const head = <p style={{ margin:"20px 0 8px", fontSize:12, fontWeight:700, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>📈 Crescimento</p>;
  if (g.status === "idle" || g.status === "loading") return <>{head}<p role="status" style={{ margin:"4px 0", fontSize:14, color:"#5F5F66" }}>A carregar crescimento...</p></>;
  if (g.status === "error") return (
    <>
      {head}
      <div role="alert" style={{ background:"#FFE5E5", borderRadius:12, padding:"12px 16px", fontSize:14, color:"#8A0000", marginBottom:10 }}>Não foi possível carregar o crescimento: {g.error}</div>
      <button onClick={onRetry} style={{ width:"100%", minHeight:48, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Tentar novamente</button>
    </>
  );
  const d = g.data;
  const pctCard = (label, pct, text) => (
    <div data-growth="pct" style={{ background:T.card, borderRadius:14, padding:"clamp(10px, 3vw, 14px) clamp(10px, 3vw, 16px)", marginBottom:8 }}>
      <p style={{ margin:"0 0 4px", fontSize:"clamp(10px, 2.9vw, 12px)", fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.4 }}>{label}</p>
      <p style={{ margin:0, fontSize:"clamp(18.7px, 5.8vw, 26px)", lineHeight:1.15, fontWeight:900, color:"#C94F00" }}>{pct}%</p>
      <p style={{ margin:"2px 0 0", fontSize:"clamp(11px, 3.2vw, 13px)", color:"#5F5F66", overflowWrap:"anywhere" }}>{text}</p>
    </div>
  );
  return (
    <>
      {head}
      <div style={{ display:"flex", gap:8, marginBottom:8 }}>
        <StatCard label="Equipas ativas" value={d.activeTeams} color={T.navy} sub="últimos 30 dias" />
        <StatCard label="Novas equipas" value={d.newTeams} color={T.green} sub="últimos 30 dias" />
      </div>
      <div style={{ display:"flex", gap:8, marginBottom:8 }}>
        <StatCard label="Novos utilizadores" value={d.newUsers} color="#6c47ff" sub="últimos 30 dias" />
        <StatCard label="Subscrições push" value={d.push} color={T.navy} />
      </div>
      <PushFailsCard />
      {pctCard("% por pagar · nº de multas", d.pctCount, `${d.finesUnpaid} de ${d.finesTotal} multas por pagar`)}
      {pctCard("% por pagar · valor", d.pctAmount, `${eurPt(d.amountUnpaid)} de ${eurPt(d.amountTotal)}`)}
      <p style={{ margin:"16px 0 8px", fontSize:12, fontWeight:700, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>Últimos 6 meses</p>
      {d.months.length === 0 && <p style={{ margin:"4px 0", fontSize:14, color:"#5F5F66" }}>Sem dados por mês.</p>}
      {d.months.map(m => (
        <div key={m.month} data-growth="month" style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", background:T.card, borderRadius:12, padding:"10px 14px", marginBottom:6 }}>
          <span style={{ fontWeight:800, fontSize:14 }}>{MESES_CURTOS_PT[Number(m.month.slice(5)) - 1]} {m.month.slice(0, 4)}</span>
          <span style={{ fontSize:13, color:"#5F5F66" }}>{plural(m.users, "novo utilizador", "novos utilizadores")} · {plural(m.teams, "nova equipa", "novas equipas")}</span>
        </div>
      ))}
    </>
  );
};

// ── ABA EQUIPAS: localização das equipas (rpc get_admin_teams_locations; só leitura, nada é gravado) ──
const locNorm = v => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
const locKey = v => locNorm(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const locTitle = v => locNorm(v).toLowerCase().split(" ").map((w, i) => (i > 0 && ["de","da","do","das","dos","e"].includes(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
// código postal só se parecer válido: 4 dígitos (sem 0 à frente), ou 4-3 dígitos em Portugal
const locPostal = (postal, country) => {
  const p = locNorm(postal); const c = locKey(country);
  if (/^[1-9]\d{3}$/.test(p)) return p;
  if ((c === "portugal" || c === "pt") && /^[1-9]\d{3}-\d{3}$/.test(p)) return p;
  return "";
};
const parseLocations = raw => {
  if (!Array.isArray(raw)) throw new Error("resposta inválida");
  const map = {};
  raw.forEach(r => {
    if (!r || typeof r !== "object" || !r.id) return;
    map[r.id] = { country:locNorm(r.country), city:locNorm(r.city), postal:locPostal(r.postal, r.country), sport:locNorm(r.sport) };
  });
  return map;
};
const locLine = l => {
  if (!l) return "Sem localização";
  const parts = [l.city, l.country].filter(Boolean).map(locTitle).join(", ");
  return parts ? parts : "Sem localização";
};
// contagem por país / cidade, agrupando sem maiúsculas, acentos nem espaços a mais
const locCount = (list, field) => {
  const g = {};
  list.forEach(l => { const k = locKey(l[field]); if (!k) return; if (!g[k]) g[k] = { label:locTitle(l[field]), n:0 }; g[k].n++; });
  return Object.values(g).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "pt"));
};
const LocationSummary = ({ locs, teams }) => {
  const list = teams.map(t => locs[t.id]).filter(Boolean);
  const row = (label, items, attr) => items.length > 0 && (
    <p data-loc={attr} style={{ margin:"0 0 6px", fontSize:14, fontWeight:700, color:"#1a1a1f", lineHeight:1.5 }}>
      <span style={{ color:"#5F5F66", fontWeight:800 }}>{label}: </span>
      {items.slice(0, 10).map(x => `${x.label} ${x.n}`).join(" · ")}{items.length > 10 ? ` · +${items.length - 10}` : ""}
    </p>
  );
  const countries = locCount(list, "country"), cities = locCount(list, "city");
  if (!countries.length && !cities.length) return null;
  return (
    <div data-loc="summary" style={{ background:"#fff", border:"2px solid #1a1a1f", borderRadius:14, padding:"12px 14px", marginBottom:12 }}>
      {row("Países", countries, "countries")}
      {row("Cidades", cities, "cities")}
    </div>
  );
};

// ── APP ADMIN TAB ─────────────────────────────────────────────
// Faixa laranja (não bloqueia nada). O texto vai como texto (nunca como HTML) e a hora é a do aparelho.
const StatusBanner = ({ status, where }) => {
  if (!status) return null;
  return (
    <div role="status" data-estado-faixa={where} style={{ background:"#B54708", color:"#fff", borderRadius:14, padding:"12px 14px", marginBottom:14, width:"100%", boxSizing:"border-box", textAlign:"left" }}>
      <p style={{ margin:0, fontSize:14, fontWeight:700, lineHeight:1.4, overflowWrap:"anywhere" }}>{status.texto || STATUS_DEFAULT}</p>
      <p data-estado-desde style={{ margin:"4px 0 0", fontSize:13 }}>{statusSince(status.desde)}</p>
    </div>
  );
};
// Separador "Visitas" do painel (só o super admin): visitas e cliques do /sobre/, agregados (rpc get_site_visits; sem nomes, emails nem IPs)
const VISIT_DAYS = [7, 30, 90];
const parseVisits = raw => {
  if (!Array.isArray(raw)) throw new Error("Resposta inesperada do servidor.");
  return raw.map(r => (r && typeof r === "object" && typeof r.event === "string") ? { day:String(r.day || "").slice(0, 10), event:r.event, country:r.country ? String(r.country).toUpperCase().slice(0, 2) : "", origin:String(r.origin || "outro"), device:String(r.device_type || ""), total:Math.max(0, Math.round(Number(r.total) || 0)) } : null).filter(Boolean);
};
const countryName = c => { if (!c) return "Desconhecido"; try { return (new Intl.DisplayNames(["pt"], { type:"region" }).of(c)) || c; } catch(e) { return c; } };
const VISIT_ORIGINS = { whatsapp:"WhatsApp", facebook:"Facebook", instagram:"Instagram", google:"Google", direto:"Link direto", outro:"Outro" };
const VISIT_DEVICES = { telemovel:"Telemóvel", computador:"Computador" };
const AdminVisitsSection = ({ token }) => {
  const [days, setDays] = useState(30);
  const [st, setSt] = useState({ status:"loading", rows:[], error:"" });
  const load = async d => {
    setSt({ status:"loading", rows:[], error:"" });
    try { setSt({ status:"ok", rows:parseVisits(await rpcCall("get_site_visits", { p_days:d }, token)), error:"" }); }
    catch(e) { setSt({ status:"error", rows:[], error:adminErrPt(e) }); }
  };
  useEffect(() => { load(days); }, [days]);
  const sum = (rows, f) => rows.filter(f).reduce((a, r) => a + r.total, 0);
  const group = (rows, ev, key, label) => {
    const m = {}; rows.filter(r => r.event === ev).forEach(r => { const k = r[key] || ""; m[k] = (m[k] || 0) + r.total; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [label(k), v]);
  };
  const Lista = ({ titulo, itens }) => (
    <div style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginBottom:10 }}>
      <p style={{ margin:"0 0 8px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>{titulo}</p>
      {itens.length === 0 ? <p style={{ margin:0, fontSize:13, color:T.sub }}>Sem dados.</p> : itens.map(([k, v]) => (
        <div key={k} data-visitas-linha style={{ display:"flex", justifyContent:"space-between", gap:12, padding:"4px 0", fontSize:14 }}><span style={{ overflowWrap:"anywhere" }}>{k}</span><b>{v}</b></div>
      ))}
    </div>
  );
  return (
    <div data-visitas-painel>
      <div style={{ display:"flex", gap:6, marginBottom:12 }}>
        {VISIT_DAYS.map(d => (
          <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} style={{ flex:1, minHeight:44, borderRadius:10, border:`1.5px solid ${days === d ? T.navy : T.border}`, background:days === d ? T.navy : "transparent", color:days === d ? "#fff" : T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{d} dias</button>
        ))}
      </div>
      {st.status === "loading" && <p style={{ textAlign:"center", color:T.sub, padding:"20px 0" }}>A carregar…</p>}
      {st.status === "error" && <LoadWarn id="visitas" onRetry={() => load(days)}>Não foi possível ler as visitas: {st.error}</LoadWarn>}
      {st.status === "ok" && (() => {
        const rows = st.rows;
        const visitas = sum(rows, r => r.event === "visita"), criar = sum(rows, r => r.event === "criar"), video = sum(rows, r => r.event === "video");
        if (!rows.length) return <p data-visitas-vazio style={{ textAlign:"center", color:T.sub, padding:"20px 0" }}>Sem visitas nos últimos {days} dias.</p>;
        const porDia = {}; rows.forEach(r => { if (!r.day) return; if (!porDia[r.day]) porDia[r.day] = { visita:0, criar:0, video:0 }; if (porDia[r.day][r.event] != null) porDia[r.day][r.event] += r.total; });
        const dias = Object.keys(porDia).sort().reverse();
        return (<>
          <div style={{ display:"flex", gap:8, marginBottom:10 }}>
            {[["Visitas", visitas, "visitas"], ["Criar equipa", criar, "criar"], ["Ver como funciona", video, "video"]].map(([l, v, k]) => (
              <div key={k} style={{ flex:1, minWidth:0, background:T.card, borderRadius:14, padding:"12px 8px", textAlign:"center" }}>
                <p style={{ margin:0, fontSize:11, color:T.sub, fontWeight:700, textTransform:"uppercase", overflowWrap:"anywhere" }}>{l}</p>
                <p data-visitas-total={k} style={{ margin:"2px 0 0", fontSize:24, fontWeight:900 }}>{v}</p>
              </div>
            ))}
          </div>
          <Lista titulo="Por país (visitas)" itens={group(rows, "visita", "country", countryName)} />
          <Lista titulo="Por origem (visitas)" itens={group(rows, "visita", "origin", k => VISIT_ORIGINS[k] || k)} />
          <Lista titulo="Por aparelho (visitas)" itens={group(rows, "visita", "device", k => VISIT_DEVICES[k] || (k || "Desconhecido"))} />
          <div style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginBottom:10 }}>
            <p style={{ margin:"0 0 8px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Por dia</p>
            {dias.map(d => (
              <div key={d} data-visitas-dia style={{ display:"flex", justifyContent:"space-between", gap:8, padding:"4px 0", fontSize:13 }}>
                <span>{d.slice(8, 10)}/{d.slice(5, 7)}</span><span>{porDia[d].visita} visitas · {porDia[d].criar} criar · {porDia[d].video} vídeo</span>
              </div>
            ))}
          </div>
        </>);
      })()}
    </div>
  );
};
// Secção "Últimas visitas" do separador Visitas (só o super admin; rpc get_recent_site_visits, só leitura): as 50 mais recentes, "Ver mais" pede 200.
// Sem IP nem código do aparelho. Hora da Suíça (dd/mm/aaaa HH:MM). Uma falha mostra "Sem dados" e não parte o resto do separador.
const RECENT_VISITS_FIRST = 50, RECENT_VISITS_MORE = 200;
const parseRecentVisits = raw => {
  if (!Array.isArray(raw)) throw new Error("Resposta inesperada do servidor.");
  return raw.map(r => (r && typeof r === "object" && typeof r.event === "string" && r.created_at) ? { at:String(r.created_at), event:r.event, country:r.country ? String(r.country).toUpperCase().slice(0, 2) : "", origin:String(r.origin || "outro"), device:String(r.device_type || "") } : null).filter(Boolean);
};
// "dd/mm/aaaa HH:MM" na hora da Suíça (a meia-noite é 00:00, nunca 24:00)
const swissStamp = iso => {
  const d = new Date(iso); if (isNaN(d)) return "—";
  try {
    const p = {}; new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Zurich", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return `${p.day}/${p.month}/${p.year} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
  } catch(e) { return "—"; }
};
const VISIT_EVENTS = { visita:"Visita", criar:"Criar equipa", video:"Ver como funciona" };
const AdminRecentVisitsSection = ({ token }) => {
  const [limit, setLimit] = useState(RECENT_VISITS_FIRST);
  const [st, setSt] = useState({ status:"loading", rows:[] });
  const load = async n => {
    setSt(s => ({ status:"loading", rows:s.rows }));
    try { setSt({ status:"ok", rows:parseRecentVisits(await rpcCall("get_recent_site_visits", { p_limit:n }, token)) }); }
    catch(e) { setSt({ status:"error", rows:[] }); }
  };
  useEffect(() => { load(limit); }, [limit]);
  return (
    <div data-recentes-painel style={{ marginTop:18 }}>
      <p style={{ margin:"0 0 8px", fontSize:12, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Últimas visitas</p>
      {st.status === "loading" && !st.rows.length && <p style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>A carregar…</p>}
      {st.status === "error" && (
        <div data-recentes-erro style={{ background:T.card, borderRadius:14, padding:"12px 14px", textAlign:"center" }}>
          <p style={{ margin:"0 0 8px", fontSize:14, color:T.sub }}>Sem dados</p>
          <button onClick={() => load(limit)} style={{ minHeight:44, padding:"0 16px", borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontWeight:700, fontFamily:"inherit", cursor:"pointer" }}>Tentar novamente</button>
        </div>
      )}
      {(st.status === "ok" || (st.status === "loading" && st.rows.length > 0)) && (st.rows.length === 0
        ? <p data-recentes-vazio style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>Sem visitas registadas.</p>
        : <div style={{ background:T.card, borderRadius:14, padding:"6px 14px" }}>
            {st.rows.map((r, i) => (
              <div key={i} data-recente style={{ padding:"8px 0", borderTop:i ? `1px solid ${T.border}` : "none" }}>
                <div style={{ display:"flex", justifyContent:"space-between", gap:8, fontSize:14 }}>
                  <span data-recente-quando style={{ fontWeight:700 }}>{swissStamp(r.at)}</span>
                  <span data-recente-evento style={{ fontWeight:800, textAlign:"right" }}>{VISIT_EVENTS[r.event] || r.event}</span>
                </div>
                <div data-recente-detalhe style={{ fontSize:13, color:T.sub, overflowWrap:"anywhere" }}>{countryName(r.country)} · {VISIT_ORIGINS[r.origin] || r.origin} · {VISIT_DEVICES[r.device] || (r.device || "Desconhecido")}</div>
              </div>
            ))}
          </div>)}
      {st.status === "ok" && limit === RECENT_VISITS_FIRST && st.rows.length >= RECENT_VISITS_FIRST && (
        <button data-recentes-mais onClick={() => setLimit(RECENT_VISITS_MORE)} style={{ width:"100%", minHeight:44, marginTop:10, borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontWeight:700, fontFamily:"inherit", cursor:"pointer" }}>Ver mais</button>
      )}
    </div>
  );
};
// Secção "Melhores horas para atualizar" do separador Atividade (só o super admin; rpc get_activity_weekly, só leitura, horas da Suíça).
// Mapa 7 dias × 24 horas que mede REGULARIDADE: em quantas semanas diferentes houve atividade (multas, presenças, despesas, cartões de todas as equipas) nessa hora,
// e não o volume; as combinações em falta contam 0 semanas. (A rpc get_activity_heatmap continua a existir mas já não é usada aqui.)
const HEAT_DAYS = [30, 60, 90];
const HEAT_DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const parseHeat = raw => {
  if (!Array.isArray(raw)) throw new Error("Resposta inesperada do servidor.");
  return raw.map(r => {
    if (!r || typeof r !== "object") return null;
    const dia = Math.round(Number(r.dia)), hora = Math.round(Number(r.hora)), acoes = Math.round(Number(r.acoes));
    if (!(dia >= 1 && dia <= 7) || !(hora >= 0 && hora <= 23) || !(acoes > 0)) return null;
    return { semana:String(r.semana || "").slice(0, 10), pais:locNorm(r.pais), cidade:locNorm(r.cidade), dia, hora, acoes };
  }).filter(Boolean);
};
// opções de filtro: países (por chave sem acentos/maiúsculas) e cidades do país escolhido ("*" = todos)
const heatOpcoes = (rows, pais) => {
  const agrupa = (list, campo) => {
    const g = {}; list.forEach(r => { const k = locKey(r[campo]); if (!g[k]) g[k] = { key:k, label:k ? locTitle(r[campo]) : "Desconhecido", n:0 }; g[k].n += r.acoes; });
    return Object.values(g).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "pt"));
  };
  return { paises:agrupa(rows, "pais"), cidades:agrupa(pais === "*" ? rows : rows.filter(r => locKey(r.pais) === pais), "cidade") };
};
// por dia e hora (com os filtros País/Cidade): { s: nº de semanas DIFERENTES com ações (uma semana conta uma vez, mesmo com várias cidades), a: total de ações }
const heatGrid = (rows, pais, cidade) => {
  const sem = Array.from({ length:7 }, () => Array.from({ length:24 }, () => new Set())), tot = Array.from({ length:7 }, () => Array(24).fill(0));
  rows.forEach(r => { if ((pais === "*" || locKey(r.pais) === pais) && (cidade === "*" || locKey(r.cidade) === cidade)) { sem[r.dia - 1][r.hora].add(r.semana); tot[r.dia - 1][r.hora] += r.acoes; } });
  return sem.map((l, d) => l.map((set, h) => ({ s:set.size, a:tot[d][h] })));
};
// quantas vezes o dia da semana (1=segunda…7=domingo) aparece nos últimos N dias, contando o dia de hoje (hora da Suíça)
// data de hoje na Suíça (ano, mês, dia e dia da semana 1=segunda…7=domingo)
const heatHoje = () => {
  try {
    const p = {}; new Intl.DateTimeFormat("en-US", { timeZone:"Europe/Zurich", year:"numeric", month:"2-digit", day:"2-digit", weekday:"short" }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
    return { y:+p.year, m:+p.month, d:+p.day, iso:({ Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6, Sun:7 })[p.weekday] || 1 };
  } catch(e) { const n = new Date(); return { y:n.getFullYear(), m:n.getMonth() + 1, d:n.getDate(), iso:((n.getDay() + 6) % 7) + 1 }; }
};
const heatHojeIso = () => heatHoje().iso;
// dia (1=segunda…7=domingo) e hora (0–23) de AGORA, SEMPRE na hora da Suíça, qualquer que seja o fuso do aparelho. Se o Intl falhar devolve null (sem destaque, em vez de uma hora errada).
const heatAgora = quando => {
  try {
    const p = {}; new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Zurich", weekday:"short", hour:"2-digit", hourCycle:"h23" }).formatToParts(quando || new Date()).forEach(x => { p[x.type] = x.value; });
    const iso = ({ Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6, Sun:7 })[p.weekday], hora = Number(p.hour) % 24;
    return iso && hora >= 0 && hora <= 23 ? { iso, hora } : null;
  } catch(e) { return null; }
};
// destaque do dia e da hora de agora: azul-escuro, sem mexer na cor de fundo das células
const HEAT_AZUL = "#1e3a5f";
const HEAT_PILULA = { background:"#DCE6F2", color:HEAT_AZUL, fontWeight:900, borderRadius:999, padding:"0 2px", boxSizing:"border-box", textAlign:"center" };
// modo "Por semana": aritmética só em dias (UTC), por isso a semana da mudança de hora tem as datas certas
const HEAT_DIA_MS = 86400000;
const heatSegundaHoje = h => Date.UTC(h.y, h.m - 1, h.d) - (h.iso - 1) * HEAT_DIA_MS;
const heatDM = ms => { const d = new Date(ms); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const heatDataIso = ms => new Date(ms).toISOString().slice(0, 10);
const heatSemanaIso = segundaMs => { const qui = new Date(segundaMs + 3 * HEAT_DIA_MS); return Math.floor((qui.getTime() - Date.UTC(qui.getUTCFullYear(), 0, 1)) / HEAT_DIA_MS / 7) + 1; };
// até quantas semanas para trás se pode ir: a semana que contém o primeiro dia do período (hoje e os N-1 dias anteriores)
const heatMaxRecuo = (h, dias) => { const ini = Date.UTC(h.y, h.m - 1, h.d) - (dias - 1) * HEAT_DIA_MS; const segIni = ini - ((new Date(ini).getUTCDay() + 6) % 7) * HEAT_DIA_MS; return Math.max(0, Math.round((heatSegundaHoje(h) - segIni) / (7 * HEAT_DIA_MS))); };
// cores por ações nessa hora e semana: verde 0, amarelo 1–2, vermelho 3 ou mais
const heatNivelSemana = a => a <= 0 ? "verde" : a <= 2 ? "amarelo" : "vermelho";
const heatGridSemana = (rows, pais, cidade, semanaIso) => {
  const g = Array.from({ length:7 }, () => Array(24).fill(0));
  rows.forEach(r => { if (r.semana === semanaIso && (pais === "*" || locKey(r.pais) === pais) && (cidade === "*" || locKey(r.cidade) === cidade)) g[r.dia - 1][r.hora] += r.acoes; });
  return g;
};
const heatHoraTxtSemana = (nome, dm, h, a) => `${nome} ${dm}, ${h}h aqui (${(h + 23) % 24}h em Portugal${h === 0 ? ", dia anterior" : ""}) · ${a} ${a === 1 ? "ação" : "ações"}`;
const heatOcorrencias = (dia, dias, hoje) => Math.floor(dias / 7) + ((((hoje - dia) % 7 + 7) % 7) < (dias % 7) ? 1 : 0);
// janelas calmas de um dia entre as 7h e as 24h: sequências de horas VERDES (atividade em 1 semana ou nenhuma) com 2 h ou mais;
// ficam as 3 mais longas (empate: a mais cedo), por ordem do dia
const heatLimite = 1;
const calmWindows = (horas, limite) => {
  const out = []; let ini = -1;
  for (let h = 7; h <= 24; h++) {
    const calma = h < 24 && horas[h] <= limite;
    if (calma && ini < 0) ini = h;
    if (!calma && ini >= 0) { if (h - ini >= 2) out.push({ de:ini, ate:h }); ini = -1; }
  }
  return out.sort((a, b) => (b.ate - b.de) - (a.ate - a.de) || a.de - b.de).slice(0, 3).sort((a, b) => a.de - b.de);
};
// Semáforo por regularidade: verde = atividade em 1 semana ou nenhuma; vermelho = em mais de metade das semanas do período; amarelo = o resto
const heatNivel = (sem, oc) => sem <= 1 ? "verde" : sem > oc / 2 ? "vermelho" : "amarelo";
// texto de uma hora: tudo em hora da Suíça; Portugal = menos 1 hora (a 0h daqui são 23h de Portugal do dia anterior)
const heatHoraTxt = (nome, h, sem, oc, a) => `${nome} ${h}h aqui (${(h + 23) % 24}h em Portugal${h === 0 ? ", dia anterior" : ""}) · em ${sem} de ${oc} ${oc === 1 ? "semana" : "semanas"} · ${a} ${a === 1 ? "ação" : "ações"}`;
const HEAT_CORES = {
  verde:    { bg:"#1E8E3E", fg:"#fff",    sim:"✓", frase:"podes atualizar" },
  amarelo:  { bg:"#F5C518", fg:"#1a1a1f", sim:"",  frase:"só se for preciso" },
  vermelho: { bg:"#D32F2F", fg:"#fff",    sim:"✕", frase:"evitar" },
};
const AdminHeatmapSection = ({ token }) => {
  const [days, setDays] = useState(60);
  const [st, setSt] = useState({ status:"loading", rows:[], error:"", days:60 });
  const [pais, setPais] = useState("*");
  const [cidade, setCidade] = useState("*");
  const [sel, setSel] = useState(null);
  const [modo, setModo] = useState("media"); // "media" (o mapa da regularidade) | "semana" (ações de uma semana)
  const [semAtras, setSemAtras] = useState(0); // semanas para trás a partir da semana atual (0 = esta semana)
  const [agora, setAgora] = useState(() => heatAgora()); // dia e hora de agora (Suíça): só muda de valor, e só então re-renderiza, quando o dia ou a hora mudam
  useEffect(() => {
    const atualiza = () => setAgora(prev => { const n = heatAgora(); return (n && prev && n.iso === prev.iso && n.hora === prev.hora) || (!n && !prev) ? prev : n; });
    const t = setInterval(atualiza, 60000);
    const vis = () => { if (document.visibilityState === "visible") atualiza(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, []);
  const load = async d => {
    setSt({ status:"loading", rows:[], error:"", days:d });
    try { setSt({ status:"ok", rows:parseHeat(await rpcCall("get_activity_weekly", { p_days:d }, token)), error:"", days:d }); }
    catch(e) { setSt({ status:"error", rows:[], error:adminErrPt(e), days:d }); }
  };
  useEffect(() => { load(days); }, [days]);
  const rows = st.rows;
  const { paises, cidades } = heatOpcoes(rows, pais);
  // se o país/cidade escolhidos deixarem de existir nos dados, volta a "todos"
  const paisOk = pais === "*" || paises.some(p => p.key === pais) ? pais : "*";
  const cidadeOk = cidade === "*" || cidades.some(c => c.key === cidade) ? cidade : "*";
  const grid = heatGrid(rows, paisOk, cidadeOk);
  const hojeD = heatHoje(), hoje = hojeD.iso, limite = heatLimite;
  const maxRecuo = heatMaxRecuo(hojeD, st.days), atras = Math.min(semAtras, maxRecuo);
  const segMs = heatSegundaHoje(hojeD) - atras * 7 * HEAT_DIA_MS, segIso = heatDataIso(segMs), semana = modo === "semana";
  const gSem = semana ? heatGridSemana(rows, paisOk, cidadeOk, segIso) : null;
  const destaque = !!agora && (!semana || atras === 0); // destacar agora: na Média e, no modo semana, só quando a semana é a atual
  const leituraRef = React.useRef(null);
  const blocoSel = sel ? (sel.h < 12 ? 0 : 1) : 1; // a linha de detalhe fica logo por baixo do bloco tocado (sem seleção, por baixo do último, como a dica)
  const leituraTxt = () => { if (!sel) return "Toca numa hora para ver o número."; if (semana) { const a = gSem[sel.d][sel.h]; return `${heatHoraTxtSemana(HEAT_DIAS[sel.d], heatDM(segMs + sel.d * HEAT_DIA_MS), sel.h, a)} · ${HEAT_CORES[heatNivelSemana(a)].frase}`; } const cel = grid[sel.d][sel.h], oc = heatOcorrencias(sel.d + 1, st.days, hoje); return `${heatHoraTxt(HEAT_DIAS[sel.d], sel.h, cel.s, oc, cel.a)} · ${HEAT_CORES[heatNivel(cel.s, oc)].frase}`; };
  useEffect(() => { // ao tocar, garante que a linha de detalhe está dentro do ecrã (só mexe se estiver fora)
    if (!sel || !leituraRef.current || typeof leituraRef.current.scrollIntoView !== "function") return;
    try { leituraRef.current.scrollIntoView({ block:"nearest" }); } catch(e) { /* sem scroll: a linha continua por baixo do bloco */ }
  }, [sel]);
  const selStyle = { width:"100%", minHeight:44, borderRadius:10, border:`1.5px solid ${T.border}`, background:"#fff", color:"#1a1a1f", fontSize:14, fontFamily:"inherit", padding:"0 8px", boxSizing:"border-box" };
  return (
    <div data-heat-painel>
      <p style={{ margin:"0 0 8px", fontSize:12, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Melhores horas para atualizar</p>
      <div style={{ display:"flex", gap:6, marginBottom:10 }}>
        {HEAT_DAYS.map(d => (
          <button key={d} data-heat-dias={d} onClick={() => setDays(d)} aria-pressed={days === d} style={{ flex:1, minHeight:44, borderRadius:10, border:`1.5px solid ${days === d ? T.navy : T.border}`, background:days === d ? T.navy : "transparent", color:days === d ? "#fff" : T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{d} dias</button>
        ))}
      </div>
      {st.status === "loading" && <p style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>A carregar…</p>}
      {st.status === "error" && (
        <div data-heat-erro style={{ background:T.card, borderRadius:14, padding:"12px 14px", textAlign:"center" }}>
          <p style={{ margin:"0 0 8px", fontSize:14, color:T.sub }}>Sem dados</p>
          <button onClick={() => load(days)} style={{ minHeight:44, padding:"0 16px", borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontWeight:700, fontFamily:"inherit", cursor:"pointer" }}>Tentar novamente</button>
        </div>
      )}
      {st.status === "ok" && !rows.length && <p data-heat-vazio style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>Sem dados</p>}
      {st.status === "ok" && rows.length > 0 && (<>
        <div style={{ display:"flex", gap:8, marginBottom:10 }}>
          <label style={{ flex:1, minWidth:0, fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase" }}>País
            <select data-heat-pais value={paisOk} onChange={e => { setPais(e.target.value); setCidade("*"); setSel(null); }} style={selStyle}>
              <option value="*">Todos</option>
              {paises.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
          <label style={{ flex:1, minWidth:0, fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase" }}>Cidade
            <select data-heat-cidade value={cidadeOk} onChange={e => { setCidade(e.target.value); setSel(null); }} style={selStyle}>
              <option value="*">Todas</option>
              {cidades.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </label>
        </div>
        <div style={{ display:"flex", gap:6, marginBottom:10 }}>
          {[["media", "Média"], ["semana", "Por semana"]].map(([k, l]) => (
            <button key={k} data-heat-modo={k} onClick={() => { setModo(k); setSel(null); }} aria-pressed={modo === k} style={{ flex:1, minHeight:44, borderRadius:10, border:`1.5px solid ${modo === k ? T.navy : T.border}`, background:modo === k ? T.navy : "transparent", color:modo === k ? "#fff" : T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{l}</button>
          ))}
        </div>
        {semana && (
          <div data-heat-semana-nav style={{ display:"flex", alignItems:"center", gap:6, marginBottom:10 }}>
            <button data-heat-sem-ant aria-label="Semana anterior" disabled={atras >= maxRecuo} onClick={() => { setSemAtras(atras + 1); setSel(null); }} style={{ flex:"0 0 44px", minHeight:44, borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontSize:18, fontWeight:800, cursor:"pointer", fontFamily:"inherit", opacity:atras >= maxRecuo ? 0.4 : 1 }}>←</button>
            <p data-heat-sem-titulo style={{ flex:1, minWidth:0, margin:0, textAlign:"center", fontSize:14, fontWeight:800 }}>Semana {heatSemanaIso(segMs)} ({heatDM(segMs)}–{heatDM(segMs + 6 * HEAT_DIA_MS)})</p>
            <button data-heat-sem-seg aria-label="Semana seguinte" disabled={atras <= 0} onClick={() => { setSemAtras(atras - 1); setSel(null); }} style={{ flex:"0 0 44px", minHeight:44, borderRadius:10, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontSize:18, fontWeight:800, cursor:"pointer", fontFamily:"inherit", opacity:atras <= 0 ? 0.4 : 1 }}>→</button>
          </div>
        )}
        <p data-heat-nota style={{ margin:"0 0 6px", fontSize:13, fontWeight:700, color:T.sub }}>Horas da Suíça (Portugal = menos 1 hora)</p>
        {destaque && (() => {
          const di = agora.iso - 1, c0 = semana ? null : grid[di][agora.hora], oc0 = heatOcorrencias(agora.iso, st.days, hoje), a0 = semana ? gSem[di][agora.hora] : c0.a;
          const nv = semana ? heatNivelSemana(a0) : heatNivel(c0.s, oc0), cc = HEAT_CORES[nv];
          const num = semana ? `${a0} ${a0 === 1 ? "ação" : "ações"}` : `em ${c0.s} de ${oc0} ${oc0 === 1 ? "semana" : "semanas"} · ${a0} ${a0 === 1 ? "ação" : "ações"}`;
          return (
            <div data-heat-agora-linha style={{ display:"flex", alignItems:"center", flexWrap:"wrap", gap:8, margin:"0 0 8px", padding:"8px 12px", borderRadius:12, background:"#EEF3F9", border:`2px solid ${HEAT_AZUL}`, color:HEAT_AZUL }}>
              <b data-heat-agora-quando style={{ fontSize:15 }}>Agora: {HEAT_DIAS[di].slice(0, 3)} {String(agora.hora).padStart(2, "0")}h</b>
              <span data-heat-agora-estado={nv} style={{ background:cc.bg, color:cc.fg, borderRadius:999, padding:"2px 10px", fontSize:13, fontWeight:900 }}>{cc.sim ? `${cc.sim} ` : ""}{nv === "verde" ? "calma" : nv === "amarelo" ? "média" : "ocupada"}</span>
              <span data-heat-agora-num style={{ fontSize:13, fontWeight:700 }}>{num}</span>
            </div>
          );
        })()}
        <div data-heat-mapa style={{ background:T.card, borderRadius:14, padding:"10px 8px", maxWidth:620, marginLeft:"auto", marginRight:"auto" }}>
          {[[0, 12], [12, 24]].map(([h0, h1], bi) => (
            <div key={bi} data-heat-bloco={bi + 1} style={{ marginBottom:bi === 0 ? 12 : 0 }}>
              <p data-heat-bloco-titulo style={{ margin:"0 0 4px", fontSize:12, fontWeight:800, color:T.sub }}>{h0}h–{h1}h</p>
              <div style={{ display:"grid", gridTemplateColumns:`${semana ? "clamp(44px, 15vw, 64px)" : "clamp(26px, 8vw, 38px)"} repeat(12, minmax(0, 1fr))`, gap:2, alignItems:"center" }}>
                <span aria-hidden="true" />
                {Array.from({ length:12 }, (_, k) => <span key={k} data-heat-hora {...(destaque && agora.hora === h0 + k ? { "data-heat-hora-agora":true } : {})} style={{ fontSize:"clamp(8px, 2.4vw, 11px)", fontWeight:700, color:T.sub, textAlign:"center", minWidth:0, ...(destaque && agora.hora === h0 + k ? HEAT_PILULA : {}) }}>{h0 + k}</span>)}
                {HEAT_DIAS.map((nome, di) => (
                  <React.Fragment key={nome}>
                    <span data-heat-dia-nome {...(destaque && agora.iso - 1 === di ? { "data-heat-dia-agora":true } : {})} style={{ fontSize:semana ? "clamp(8px, 2.5vw, 11px)" : "clamp(9px, 2.8vw, 12px)", fontWeight:700, color:T.sub, whiteSpace:"nowrap", ...(destaque && agora.iso - 1 === di ? HEAT_PILULA : {}) }}>{semana ? `${nome.slice(0, 3)} ${heatDM(segMs + di * HEAT_DIA_MS)}` : nome.slice(0, 3)}</span>
                    {Array.from({ length:12 }, (_, k) => {
                      const h = h0 + k, cel = grid[di][h], oc = heatOcorrencias(di + 1, st.days, hoje), nv = semana ? heatNivelSemana(gSem[di][h]) : heatNivel(cel.s, oc), c = HEAT_CORES[nv], on = sel && sel.d === di && sel.h === h;
                      const txt = semana ? heatHoraTxtSemana(nome, heatDM(segMs + di * HEAT_DIA_MS), h, gSem[di][h]) : heatHoraTxt(nome, h, cel.s, oc, cel.a);
                      const ag = destaque && agora.iso - 1 === di && agora.hora === h; // célula de agora: só contorno (a cor de fundo não muda)
                      const sombras = [...(ag ? ["inset 0 0 0 2px #fff", `0 0 0 3px ${HEAT_AZUL}`] : []), ...(on ? [ag ? "0 0 0 5px #1a1a1f" : "0 0 0 2px #1a1a1f"] : [])];
                      return <div key={h} data-heat-cel={`${di + 1}-${h}`} data-heat-v={semana ? gSem[di][h] : cel.a} {...(semana ? {} : { "data-heat-s":cel.s, "data-heat-o":oc })} data-heat-cor={nv} {...(ag ? { "data-heat-agora":true } : {})} title={txt} aria-label={`${txt} · ${c.frase}`} onClick={() => setSel({ d:di, h })} style={{ aspectRatio:"1 / 1", minWidth:0, background:c.bg, color:c.fg, borderRadius:4, display:"flex", alignItems:"center", justifyContent:"center", fontSize:"clamp(9px, 3vw, 16px)", fontWeight:900, lineHeight:1, cursor:"pointer", boxSizing:"border-box", boxShadow:sombras.length ? sombras.join(", ") : "none", ...(ag ? { position:"relative", zIndex:2, transform:"scale(1.08)" } : {}) }}>{c.sim}</div>;
                    })}
                  </React.Fragment>
                ))}
              </div>
              {blocoSel === bi
                ? <p ref={leituraRef} data-heat-leitura style={{ margin:"6px 0 0", fontSize:13, fontWeight:700, minHeight:18 }}>{leituraTxt()}</p>
                : <span aria-hidden="true" style={{ display:"block", margin:"6px 0 0", minHeight:18 }} />}
            </div>
          ))}
        </div>
        <div style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginTop:10 }}>
          <p style={{ margin:"0 0 8px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Janelas calmas (7h–24h, hora da Suíça)</p>
          {semana && <p data-heat-janelas-nota style={{ margin:"0 0 8px", fontSize:12, color:T.sub }}>Calculadas pela média do período, não por esta semana.</p>}
          {HEAT_DIAS.map((nome, di) => {
            const j = calmWindows(grid[di].map(c => c.s), limite);
            const hojeLinha = !!agora && agora.iso - 1 === di; // linha do dia de hoje (as janelas são sempre as da Média)
            return <p key={nome} data-heat-janela={di + 1} {...(hojeLinha ? { "data-heat-janela-hoje":true } : {})} style={{ margin:"3px 0", fontSize:14, overflowWrap:"anywhere", ...(hojeLinha ? { background:"#EEF3F9", fontWeight:800, borderRadius:8, padding:"2px 6px" } : {}) }}><b>{nome}</b> {j.length ? j.map((w, k) => <span key={k}>{k > 0 ? " · " : ""}<span {...(hojeLinha && agora.hora >= w.de && agora.hora < w.ate ? { "data-heat-janela-agora":true, title:"Agora" } : {})} style={hojeLinha && agora.hora >= w.de && agora.hora < w.ate ? { background:"#DCE6F2", color:HEAT_AZUL, fontWeight:900, borderRadius:8, boxShadow:`0 0 0 1.5px ${HEAT_AZUL}`, padding:"0 3px" } : undefined}><span data-heat-ponto aria-hidden="true" style={{ display:"inline-block", width:8, height:8, borderRadius:"50%", background:HEAT_CORES.verde.bg, marginRight:4 }} />{`${w.de}h–${w.ate}h`}</span></span>) : "sem janela calma"}</p>;
          })}
        </div>
        <div data-heat-legenda style={{ marginTop:10 }}>
          {(semana ? [["verde", "Verde", "0 ações nessa hora"], ["amarelo", "Amarelo", "1 a 2 ações"], ["vermelho", "Vermelho", "3 ou mais ações"]] : [["verde", "Verde", "nunca ou só numa semana"], ["amarelo", "Amarelo", "em algumas semanas"], ["vermelho", "Vermelho", "em mais de metade das semanas"]]).map(([k, nome, regra]) => (
            <div key={k} data-heat-legenda-item={k} style={{ display:"flex", alignItems:"center", gap:8, margin:"4px 0", fontSize:13 }}>
              <span aria-hidden="true" style={{ flex:"0 0 22px", width:22, height:22, borderRadius:4, background:HEAT_CORES[k].bg, color:HEAT_CORES[k].fg, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:900, fontSize:13 }}>{HEAT_CORES[k].sim}</span>
              <span style={{ minWidth:0, overflowWrap:"anywhere" }}><b>{nome}</b>: {regra} → {HEAT_CORES[k].frase}</span>
            </div>
          ))}
        </div>
        <p data-heat-calma style={{ margin:"8px 0 0", fontSize:12, color:T.sub }}>{semana ? "Conta as ações dessa hora nessa semana." : "Conta em quantas semanas houve atividade nessa hora, não o total de ações."}</p>
      </>)}
    </div>
  );
};
// Separador "Notas" do painel (só o super admin; na Lista cada nota leva um número visual por grupo de prioridade, pela ordem de position; não é gravado): lista de coisas por fazer, guardada na tabela admin_notes (REST direto; RLS só para o super admin).
// Escrita => não entra na RO_RPCS: no modo leitura a secção só mostra as notas e nenhum pedido de escrita sai da app (roCheck).
const NOTE_PRIOS = [["alta", "Alta", "#B42318", "#fff"], ["media", "Média", "#F5C518", "#1a1a1f"], ["baixa", "Baixa", "#1E8E3E", "#fff"]];
const NOTE_PRIO_RANK = { alta:0, media:1, baixa:2 };
const NOTE_ESTADOS = [["por_fazer", "Por fazer", "#5F5F66", "#fff"], ["em_curso", "Em curso", "#1D5FD1", "#fff"], ["feito", "Feito", "#1E8E3E", "#fff"]];
const NOTE_TITLE_MAX = 200, NOTE_DETAILS_MAX = 4000;
const parseNotes = raw => {
  if (!Array.isArray(raw)) throw new Error("Resposta inesperada do servidor.");
  return raw.map(r => {
    if (!r || typeof r !== "object" || !r.id || typeof r.title !== "string") return null;
    return {
      id:String(r.id), title:r.title, details:typeof r.details === "string" ? r.details : "",
      status:NOTE_ESTADOS.some(e => e[0] === r.status) ? r.status : "por_fazer",
      priority:NOTE_PRIO_RANK[r.priority] != null ? r.priority : "media",
      position:Math.round(Number(r.position)) || 0, created_at:r.created_at || "", updated_at:r.updated_at || "", done_at:r.done_at || "",
    };
  }).filter(Boolean);
};
// lista principal: Por fazer + Em curso, por prioridade (alta → média → baixa) e, dentro da mesma, por position
const notesMain = list => list.filter(n => n.status !== "feito").sort((a, b) => NOTE_PRIO_RANK[a.priority] - NOTE_PRIO_RANK[b.priority] || a.position - b.position || String(a.created_at).localeCompare(String(b.created_at)));
const notesArchive = list => list.filter(n => n.status === "feito").sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
// mover uma nota ↑ (-1) ou ↓ (+1) dentro da sua prioridade: devolve [{id, position}] só das que mudam (posições 1..n do grupo)
const notesMove = (list, id, dir) => {
  const main = notesMain(list), n = main.find(x => x.id === id); if (!n) return [];
  const grp = main.filter(x => x.priority === n.priority), i = grp.findIndex(x => x.id === id), j = i + dir;
  if (j < 0 || j >= grp.length) return [];
  const novo = grp.slice(); novo.splice(i, 1); novo.splice(j, 0, n);
  return novo.map((x, k) => ({ id:x.id, position:k + 1 })).filter(x => grp.find(g => g.id === x.id).position !== x.position);
};
const noteDate = iso => { const d = new Date(iso); if (!iso || isNaN(d)) return "—"; return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
const noteChip = (txt, bg, fg, attr) => <span {...attr} style={{ display:"inline-block", background:bg, color:fg, borderRadius:8, padding:"2px 8px", fontSize:12, fontWeight:800, whiteSpace:"nowrap" }}>{txt}</span>;
// estado aberto/fechado de cada grupo de prioridade, lembrado no aparelho (localStorage com try/catch; se falhar, vale o defeito: aberto com até 3 notas, fechado com mais)
const NOTAS_GRUPOS_KEY = "multeam.notas.grupos";
const notasGruposLer = () => { try { const j = JSON.parse(window.localStorage.getItem(NOTAS_GRUPOS_KEY) || "{}"); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch(e) { return {}; } };
const notasGruposGuardar = o => { try { window.localStorage.setItem(NOTAS_GRUPOS_KEY, JSON.stringify(o)); } catch(e) { /* sem armazenamento: vale o defeito */ } };
// Arquivo: notas feitas agrupadas por mês de done_at (mais recente primeiro); mês atual aberto, anteriores fechados; o estado de cada mês fica lembrado no aparelho
const NOTAS_ARQ_KEY = "multeam.notas.arquivo";
const notasArqLer = () => { try { const j = JSON.parse(window.localStorage.getItem(NOTAS_ARQ_KEY) || "{}"); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch(e) { return {}; } };
const notasArqGuardar = o => { try { window.localStorage.setItem(NOTAS_ARQ_KEY, JSON.stringify(o)); } catch(e) { /* sem armazenamento: vale o defeito */ } };
const mesChave = iso => { const d = new Date(iso); if (!iso || isNaN(d)) return "0000-00"; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const mesTitulo = k => k === "0000-00" ? "Sem data" : `${MESES_PT[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
// [[chave, [notas]]] com os meses do mais recente para o mais antigo; dentro de cada mês a ordem da lista (done_at mais recente primeiro)
const arquivoPorMes = list => { const g = {}; list.forEach(n => { const k = mesChave(n.done_at); (g[k] = g[k] || []).push(n); }); return Object.keys(g).sort().reverse().map(k => [k, g[k]]); };
const NOTE_PRIO_ICON = { alta:"🔴", media:"🟡", baixa:"🟢" };
const AdminNotesSection = ({ token }) => {
  const ro = RO.on;
  const [st, setSt] = useState({ status:"loading", notes:[], error:"" });
  const [vista, setVista] = useState("lista");
  const [form, setForm] = useState(null); // null | { id|null, title, details, priority, status }
  const [apagar, setApagar] = useState(null); // id à espera de confirmação
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ id:null, text:"" }); // erro/aviso (id = nota a que se refere; null = formulário)
  const [gAb, setGAb] = useState(notasGruposLer); // { alta|media|baixa: true|false } só dos grupos que o utilizador abriu/fechou
  const [abertas, setAbertas] = useState(() => new Set()); // notas com detalhes e botões à vista
  const [qN, setQN] = useState(""); // pesquisa nas notas (a partir de 8)
  const [arqAb, setArqAb] = useState(notasArqLer); // { "AAAA-MM": true|false } só dos meses que o utilizador abriu/fechou
  const mesAberto = k => typeof arqAb[k] === "boolean" ? arqAb[k] : k === mesChave(new Date().toISOString());
  const setMes = (k, v) => setArqAb(g => { const nv = { ...g, [k]:v }; notasArqGuardar(nv); return nv; });
  const grupoAberto = (p, n) => typeof gAb[p] === "boolean" ? gAb[p] : n <= 3;
  const setGrupo = (p, v) => setGAb(g => { const nv = { ...g, [p]:v }; notasGruposGuardar(nv); return nv; });
  const alternaNota = id => setAbertas(a => { const nv = new Set(a); if (nv.has(id)) nv.delete(id); else nv.add(id); return nv; });
  const load = async () => {
    setSt(s => ({ status:"loading", notes:s.notes, error:"" }));
    try { setSt({ status:"ok", notes:parseNotes(await api.get("admin_notes?select=*", token)), error:"" }); }
    catch(e) { setSt({ status:"error", notes:[], error:adminErrPt(e) }); }
  };
  useEffect(() => { load(); }, []);
  const notes = st.notes, main = notesMain(notes), arq = notesArchive(notes);
  const nqN = minNorm(qN);
  const mainV = nqN ? main.filter(n => minNorm(n.title).includes(nqN) || minNorm(n.details).includes(nqN)) : main;
  const agora = () => new Date().toISOString();
  const run = async (id, fn) => {
    if (busy) return false;
    setBusy(true); setMsg({ id:null, text:"" });
    try { await fn(); setBusy(false); return true; }
    catch(e) { setMsg({ id, text:adminErrPt(e) }); setBusy(false); return false; }
  };
  const abrirNova = () => { setForm({ id:null, title:"", details:"", priority:"media", status:"por_fazer" }); setMsg({ id:null, text:"" }); };
  const abrirEditar = n => { setForm({ id:n.id, title:n.title, details:n.details, priority:n.priority, status:n.status }); setMsg({ id:null, text:"" }); };
  const guardar = async () => {
    const title = form.title.trim();
    if (!title) { setMsg({ id:null, text:"O título é obrigatório." }); return; }
    if (title.length > NOTE_TITLE_MAX || form.details.length > NOTE_DETAILS_MAX) { setMsg({ id:null, text:"Texto demasiado longo." }); return; }
    const ok = await run(null, async () => {
      if (form.id == null) {
        const pos = notes.reduce((m, n) => Math.max(m, n.position), 0) + 1;
        const corpo = { title, details:form.details, status:form.status, priority:form.priority, position:pos };
        if (form.status === "feito") corpo.done_at = agora();
        const r = await api.post("admin_notes", corpo, token);
        const novo = parseNotes(r)[0];
        if (!novo) throw new Error("Resposta inesperada do servidor.");
        setSt(s => ({ ...s, notes:[...s.notes, novo] }));
      } else {
        const antigo = notes.find(n => n.id === form.id);
        const corpo = { title, details:form.details, status:form.status, priority:form.priority, updated_at:agora() };
        if (form.status === "feito" && antigo && antigo.status !== "feito") corpo.done_at = agora();
        if (form.status !== "feito" && antigo && antigo.status === "feito") corpo.done_at = null;
        const r = await api.patch(`admin_notes?id=eq.${encodeURIComponent(form.id)}`, corpo, token);
        const novo = parseNotes(r)[0] || { ...antigo, ...corpo, done_at:corpo.done_at === undefined ? antigo.done_at : (corpo.done_at || "") };
        setSt(s => ({ ...s, notes:s.notes.map(n => n.id === form.id ? novo : n) }));
      }
    });
    if (ok) {
      if (form.status !== "feito") { if (form.id != null) setAbertas(a => new Set(a).add(form.id)); setGrupo(form.priority, true); }
      setForm(null);
    }
  };
  const mudarEstado = async (n, status) => { const ok = await mudarEstadoRun(n, status); if (ok && status !== "feito") setGrupo(n.priority, true); return ok; };
  const mudarEstadoRun = (n, status) => run(n.id, async () => {
    const corpo = status === "feito" ? { status, done_at:agora(), updated_at:agora() } : { status, done_at:null, updated_at:agora() };
    const r = await api.patch(`admin_notes?id=eq.${encodeURIComponent(n.id)}`, corpo, token);
    const novo = parseNotes(r)[0] || { ...n, status, done_at:corpo.done_at || "", updated_at:corpo.updated_at };
    setSt(s => ({ ...s, notes:s.notes.map(x => x.id === n.id ? novo : x) }));
  });
  const confirmarApagar = id => run(id, async () => {
    await api.del(`admin_notes?id=eq.${encodeURIComponent(id)}`, token);
    setSt(s => ({ ...s, notes:s.notes.filter(n => n.id !== id) })); setApagar(null);
  });
  const mover = (n, dir) => {
    const mud = notesMove(notes, n.id, dir); if (!mud.length) return;
    return run(n.id, async () => {
      try { for (const m of mud) await api.patch(`admin_notes?id=eq.${encodeURIComponent(m.id)}`, { position:m.position }, token); }
      finally { setSt(s => ({ ...s, notes:s.notes.map(x => { const m = mud.find(y => y.id === x.id); return m ? { ...x, position:m.position } : x; }) })); load(); }
    });
  };
  // a cor da borda entra na propriedade "border" (nunca misturar border com borderColor: o React avisa ao mudar entre renders)
  const btn = (extra) => { const { borderColor, ...resto } = extra || {}; return { minHeight:44, minWidth:44, padding:"0 12px", borderRadius:10, border:`1.5px solid ${borderColor || T.border}`, background:"transparent", color:T.sub, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit", ...resto }; };
  const prio = p => NOTE_PRIOS.find(x => x[0] === p) || NOTE_PRIOS[1];
  const est = s => NOTE_ESTADOS.find(x => x[0] === s) || NOTE_ESTADOS[0];
  const Cartao = ({ n, arquivo }) => {
    const [, pl, pbg, pfg] = prio(n.priority), [, el, ebg, efg] = est(n.status);
    const grp = main.filter(x => x.priority === n.priority), i = grp.findIndex(x => x.id === n.id);
    const aberta = abertas.has(n.id);
    return (
      <div key={n.id} data-nota={n.id} data-nota-estado={n.status} data-nota-prioridade={n.priority} data-nota-aberta={aberta ? "sim" : "nao"} data-nota-arquivada={arquivo ? "sim" : "nao"} style={{ background:T.card, borderRadius:14, padding:"4px 14px", marginBottom:6, ...(arquivo ? { borderLeft:"4px solid #1E8E3E" } : {}) }}>
        <div role="button" tabIndex={0} aria-expanded={aberta} data-nota-linha onClick={() => alternaNota(n.id)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternaNota(n.id); } }}
          style={{ display:"flex", alignItems:"center", gap:8, minHeight:44, cursor:"pointer" }}>
          {arquivo && <span data-nota-visto aria-label="Feita" style={{ flex:"0 0 auto", width:22, height:22, borderRadius:11, background:"#1E8E3E", color:"#fff", display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:900 }}>✓</span>}
          {!arquivo && i >= 0 && <span data-nota-num style={{ flex:"0 0 auto", minWidth:22, fontSize:14, fontWeight:900, color:T.sub }}>{i + 1}.</span>}
          <span data-nota-titulo style={{ flex:"1 1 auto", minWidth:0, fontSize:15, fontWeight:arquivo ? 600 : 800, overflowWrap:"anywhere", ...(arquivo ? { color:T.sub, textDecoration:"line-through" } : {}) }}>{n.title}</span>
          {arquivo ? <span data-nota-feito-em style={{ flex:"0 0 auto", fontSize:12, color:T.sub }}>Feito em {noteDate(n.done_at)}</span> : noteChip(el, ebg, efg, { "data-nota-chip-estado":true })}
        </div>
        {aberta && (
          <div data-nota-corpo style={{ padding:"2px 0 10px" }}>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:6 }}>
              {noteChip(`Prioridade ${pl.toLowerCase()}`, pbg, pfg, { "data-nota-chip-prio":true })}
              {arquivo && noteChip(el, ebg, efg, { "data-nota-chip-estado":true })}
            </div>
            {n.details && <p data-nota-detalhes style={{ margin:"0 0 6px", fontSize:13, color:T.sub, whiteSpace:"pre-wrap", overflowWrap:"anywhere" }}>{n.details}</p>}
            {msg.id === n.id && msg.text && <p role="alert" data-nota-erro style={{ margin:"0 0 6px", fontSize:13, fontWeight:700, color:"#B42318" }}>{msg.text}</p>}
            {apagar === n.id ? (
              <div data-nota-confirmar style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
                <span style={{ fontSize:13, fontWeight:700, flex:"1 1 100%" }}>Apagar esta nota?</span>
                <button data-nota-apagar-sim disabled={busy} onClick={() => confirmarApagar(n.id)} style={btn({ background:"#B42318", borderColor:"#B42318", color:"#fff" })}>Apagar</button>
                <button data-nota-apagar-nao onClick={() => setApagar(null)} style={btn()}>Cancelar</button>
              </div>
            ) : !ro && (
              <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                {!arquivo && <button data-nota-sobe aria-label="Subir" disabled={busy || i <= 0} onClick={() => mover(n, -1)} style={btn({ opacity:i <= 0 ? 0.4 : 1 })}>↑</button>}
                {!arquivo && <button data-nota-desce aria-label="Descer" disabled={busy || i < 0 || i >= grp.length - 1} onClick={() => mover(n, 1)} style={btn({ opacity:(i < 0 || i >= grp.length - 1) ? 0.4 : 1 })}>↓</button>}
                {!arquivo && <button data-nota-editar onClick={() => abrirEditar(n)} style={btn()}>Editar</button>}
                {!arquivo && n.status === "por_fazer" && <button data-nota-em-curso disabled={busy} onClick={() => mudarEstado(n, "em_curso")} style={btn()}>Em curso</button>}
                {!arquivo && n.status === "em_curso" && <button data-nota-por-fazer disabled={busy} onClick={() => mudarEstado(n, "por_fazer")} style={btn()}>Por fazer</button>}
                {!arquivo && <button data-nota-feito disabled={busy} onClick={() => mudarEstado(n, "feito")} style={btn({ borderColor:"#1E8E3E", color:"#1E8E3E" })}>✓ Feito</button>}
                {arquivo && <button data-nota-reabrir disabled={busy} onClick={() => mudarEstado(n, "por_fazer")} style={btn()}>Reabrir</button>}
                <button data-nota-apagar onClick={() => { setApagar(n.id); setMsg({ id:null, text:"" }); }} style={btn({ color:"#B42318", borderColor:"#B42318" })}>Apagar</button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  return (
    <div data-notas-painel>
      {ro && <p data-notas-ro role="status" style={{ margin:"0 0 10px", fontSize:13, fontWeight:700, color:T.sub }}>{RO_MSG}</p>}
      {st.status === "loading" && !notes.length && <p style={{ textAlign:"center", color:T.sub, padding:"20px 0" }}>A carregar…</p>}
      {st.status === "error" && <LoadWarn id="notas" onRetry={load}>Não foi possível ler as notas: {st.error}</LoadWarn>}
      {(st.status === "ok" || (st.status === "loading" && notes.length > 0)) && (<>
        <div style={{ display:"flex", gap:6, marginBottom:10 }}>
          {[["lista", `Lista (${main.length})`], ["arquivo", `Arquivo (${arq.length})`]].map(([k, l]) => (
            <button key={k} data-notas-vista={k} onClick={() => setVista(k)} aria-pressed={vista === k} style={{ flex:1, minHeight:44, borderRadius:10, border:`1.5px solid ${vista === k ? T.navy : T.border}`, background:vista === k ? T.navy : "transparent", color:vista === k ? "#fff" : T.sub, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{l}</button>
          ))}
        </div>
        {!ro && !form && vista === "lista" && <button data-nota-nova onClick={abrirNova} style={btn({ width:"100%", marginBottom:10, background:T.navy, borderColor:T.navy, color:"#fff" })}>＋ Nova nota</button>}
        {form && !ro && (
          <div data-nota-form style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginBottom:10 }}>
            <FL>Título ({form.title.length}/{NOTE_TITLE_MAX})</FL>
            <input data-nota-f-titulo value={form.title} maxLength={NOTE_TITLE_MAX} onChange={e => setForm(f => ({ ...f, title:e.target.value }))} style={{ width:"100%", boxSizing:"border-box", minHeight:44, padding:"0 12px", borderRadius:10, border:`1.5px solid ${T.border}`, fontSize:15, fontFamily:"inherit", background:T.inputBg, marginBottom:10 }} />
            <FL>Detalhes (opcional, {form.details.length}/{NOTE_DETAILS_MAX})</FL>
            <textarea data-nota-f-detalhes value={form.details} maxLength={NOTE_DETAILS_MAX} rows={4} onChange={e => setForm(f => ({ ...f, details:e.target.value }))} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:10, border:`1.5px solid ${T.border}`, fontSize:15, fontFamily:"inherit", background:T.inputBg, marginBottom:10 }} />
            <FL>Prioridade</FL>
            <div style={{ display:"flex", gap:6, marginBottom:10 }}>
              {NOTE_PRIOS.map(([k, l, bg, fg]) => <button key={k} data-nota-f-prio={k} aria-pressed={form.priority === k} onClick={() => setForm(f => ({ ...f, priority:k }))} style={btn({ flex:1, background:form.priority === k ? bg : "transparent", color:form.priority === k ? fg : T.sub, borderColor:form.priority === k ? bg : T.border })}>{l}</button>)}
            </div>
            <FL>Estado</FL>
            <div style={{ display:"flex", gap:6, marginBottom:10, flexWrap:"wrap" }}>
              {NOTE_ESTADOS.map(([k, l, bg, fg]) => <button key={k} data-nota-f-estado={k} aria-pressed={form.status === k} onClick={() => setForm(f => ({ ...f, status:k }))} style={btn({ flex:1, background:form.status === k ? bg : "transparent", color:form.status === k ? fg : T.sub, borderColor:form.status === k ? bg : T.border })}>{l}</button>)}
            </div>
            {msg.id === null && msg.text && <p role="alert" data-nota-f-erro style={{ margin:"0 0 10px", fontSize:13, fontWeight:700, color:"#B42318" }}>{msg.text}</p>}
            <div style={{ display:"flex", gap:6 }}>
              <button data-nota-f-guardar disabled={busy} onClick={guardar} style={btn({ flex:1, background:T.navy, borderColor:T.navy, color:"#fff" })}>{busy ? "A guardar…" : "Guardar"}</button>
              <button data-nota-f-cancelar disabled={busy} onClick={() => { setForm(null); setMsg({ id:null, text:"" }); }} style={btn({ flex:1 })}>Cancelar</button>
            </div>
          </div>
        )}
        {vista === "lista" && main.length >= 8 && (
          <input data-notas-q type="search" value={qN} onChange={e => setQN(e.target.value)} placeholder="Pesquisar nas notas…" aria-label="Pesquisar nas notas"
            style={{ width:"100%", boxSizing:"border-box", minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, fontSize:15, fontFamily:"inherit", outline:"none", marginBottom:8 }} />
        )}
        {vista === "lista" && nqN && mainV.length === 0 && <p data-minlist-vazio style={{ textAlign:"center", color:T.sub, padding:"10px 0" }}>Sem resultados <button type="button" data-minlist-limpar onClick={() => setQN("")} style={{ minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, color:T.navy, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Limpar filtro</button></p>}
        {vista === "lista" && (main.length === 0 ? <p data-notas-vazio style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>Sem notas por fazer.</p> : NOTE_PRIOS.map(([k, l]) => {
          const itens = mainV.filter(n => n.priority === k); if (!itens.length) return null;
          const aberto = grupoAberto(k, itens.length);
          return (
            <div key={k} data-nota-grupo={k} data-nota-grupo-aberto={aberto ? "sim" : "nao"} style={{ marginBottom:8 }}>
              <button data-nota-grupo-cab aria-expanded={aberto} onClick={() => setGrupo(k, !aberto)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, padding:"0 14px", marginBottom:aberto ? 6 : 0, borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", color:"#1a1a1f", fontWeight:800, fontSize:14, fontFamily:"inherit", cursor:"pointer" }}>
                <span data-nota-grupo-titulo>{`${NOTE_PRIO_ICON[k]} ${l} (${itens.length})`}</span><span aria-hidden="true">{aberto ? "▾" : "▸"}</span>
              </button>
              {aberto && itens.map(n => Cartao({ n, arquivo:false }))}
            </div>
          );
        }))}
        {vista === "arquivo" && (arq.length === 0 ? <p data-notas-vazio style={{ textAlign:"center", color:T.sub, padding:"14px 0" }}>Arquivo vazio.</p> : arquivoPorMes(arq).map(([k, itens]) => {
          const aberto = mesAberto(k);
          return (
            <div key={k} data-arq-mes={k} data-arq-mes-aberto={aberto ? "sim" : "nao"} style={{ marginBottom:8 }}>
              <button data-arq-mes-cab aria-expanded={aberto} onClick={() => setMes(k, !aberto)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, padding:"0 14px", marginBottom:aberto ? 6 : 0, borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", color:"#1a1a1f", fontWeight:800, fontSize:14, fontFamily:"inherit", cursor:"pointer" }}>
                <span data-arq-mes-titulo>{`${mesTitulo(k)} (${itens.length})`}</span><span aria-hidden="true">{aberto ? "▾" : "▸"}</span>
              </button>
              {aberto && itens.map(n => Cartao({ n, arquivo:true }))}
            </div>
          );
        }))}
      </>)}
    </div>
  );
};
// Separador "Estado" do painel (só o super admin chega aqui): interruptor verde/laranja + texto (máx. 200)
const AdminStatusSection = ({ token, onSaved }) => {
  const [st, setSt] = useState({ status:"loading", row:null, error:"" });
  const [modo, setModo] = useState("verde");
  const [texto, setTexto] = useState(STATUS_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ kind:"", text:"" });
  const load = async () => {
    setSt({ status:"loading", row:null, error:"" });
    try {
      const row = parseStatusRow(await rpcCall("get_app_status", {}, token));
      if (!row) throw new Error("Resposta inesperada do servidor.");
      setSt({ status:"ok", row, error:"" }); setModo(row.modo); setTexto(row.texto || STATUS_DEFAULT);
    } catch(e) { setSt({ status:"error", row:null, error:adminErrPt(e) }); }
  };
  useEffect(() => { load(); }, []);
  const save = async () => {
    if (busy) return;
    const t = statusText(texto) || (modo === "laranja" ? STATUS_DEFAULT : "");
    setBusy(true); setMsg({ kind:"", text:"" });
    try {
      await rpcCall("set_app_status", { p_modo:modo, p_texto:t }, token);
      setMsg({ kind:"ok", text:"Guardado ✓" });
      if (onSaved) onSaved();
      await load();
    } catch(e) { setMsg({ kind:"err", text:adminErrPt(e) }); }
    setBusy(false);
  };
  if (st.status === "loading") return <p style={{ textAlign:"center", color:T.sub, padding:"20px 0" }}>A carregar…</p>;
  if (st.status === "error") return (
    <LoadWarn id="estado" onRetry={load}>Não foi possível ler o estado: {st.error}</LoadWarn>
  );
  const laranja = modo === "laranja";
  const longo = st.row.modo === "laranja" && statusLong(st.row.desde);
  return (
    <div data-estado-painel style={{ background:T.card, borderRadius:16, padding:"16px" }}>
      <p style={{ margin:"0 0 10px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Estado da app</p>
      <p data-estado-atual style={{ margin:"0 0 12px", fontSize:14, fontWeight:700 }}>
        {st.row.modo === "laranja" ? `🟠 Laranja ${statusSince(st.row.desde)}` : "🟢 Verde: tudo normal"}
      </p>
      {longo && <p data-estado-longo role="alert" style={{ margin:"0 0 12px", fontSize:13, fontWeight:700, color:"#B42318" }}>Ligado há mais de {STATUS_LONG_H} h. Lembra-te de voltar a verde quando acabar.</p>}
      <button role="switch" aria-checked={laranja} data-estado-interruptor onClick={() => setModo(laranja ? "verde" : "laranja")}
        style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, width:"100%", minHeight:44, padding:"8px 14px", borderRadius:12, border:`2px solid ${laranja ? "#B54708" : T.green}`, background:laranja ? "#FFF1E3" : "#EAF7EE", color:T.text, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit", marginBottom:14 }}>
        <span>{laranja ? "🟠 Laranja (faixa ligada)" : "🟢 Verde (sem faixa)"}</span>
        <span style={{ fontSize:12, color:T.sub, fontWeight:700 }}>{laranja ? "Tocar para voltar a verde" : "Tocar para ligar laranja"}</span>
      </button>
      <FL>Texto da faixa ({statusText(texto).length}/{STATUS_MAX})</FL>
      <textarea data-estado-texto value={texto} maxLength={STATUS_MAX} rows={4} onChange={e => setTexto(e.target.value)}
        style={{ width:"100%", padding:"12px 14px", borderRadius:12, border:`1.5px solid ${T.border}`, fontSize:15, background:T.inputBg, boxSizing:"border-box", outline:"none", fontFamily:"inherit", marginBottom:14, resize:"vertical" }} />
      {msg.text && <p role={msg.kind === "err" ? "alert" : "status"} style={{ margin:"0 0 10px", fontSize:13, fontWeight:700, color:msg.kind === "err" ? "#B42318" : T.green }}>{msg.text}</p>}
      <PrimaryBtn onClick={save} disabled={busy} color={T.navy}>{busy ? "A guardar…" : "Guardar"}</PrimaryBtn>
    </div>
  );
};

const AppAdminTab = ({ token, onBack, onOpenTeam, initialSection, initialTeams, onStatusSaved }) => {
  const [stats, setStats] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null); // hora local da última carga dos dados
  const [teams, setTeams] = useState(Array.isArray(initialTeams) ? initialTeams : []); // initialTeams: lista já conhecida (ao voltar do modo leitura); é atualizada na mesma
  const [section, setSection] = useState(initialSection || "stats");
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [loading, setLoading] = useState(!(Array.isArray(initialTeams) && initialTeams.length));
  // aba Users: pede as duas rpc uma vez, ao abrir a aba (com a base de dados a validar o super admin)
  const [act, setAct] = useState({ status:"idle", data:null, error:"" });
  const [showAtiv, setShowAtiv] = useState(false); // aba Equipas: a atividade por equipa só se pede quando se carrega no botão (ou se a aba Users já a carregou)
  const verAtividade = () => { setShowAtiv(true); if (act.status === "idle" || act.status === "error") loadActivity(); };
  const loadActivity = async () => {
    setAct({ status:"loading", data:null, error:"" });
    try {
      const [tot, ov] = await Promise.all([rpcCall('get_app_activity_totals', {}, token), rpcCall('get_admin_teams_overview', {}, token)]);
      setAct({ status:"ok", data:parseAdminUsers(tot, ov), error:"" });
    } catch(e) { setAct({ status:"error", data:null, error:adminErrPt(e) }); }
  };
  useEffect(() => { if (section === "users" && act.status === "idle") loadActivity(); }, [section]);
  // aba Stats: cartões de crescimento, pedidos uma vez ao abrir a aba (em paralelo com os pedidos das Stats atuais; se falharem, as Stats atuais ficam)
  const [growth, setGrowth] = useState({ status:"idle", data:null, error:"" });
  const loadGrowth = async () => {
    setGrowth({ status:"loading", data:null, error:"" });
    try { setGrowth({ status:"ok", data:parseGrowth(await rpcCall('get_app_growth_stats', {}, token)), error:"" }); }
    catch(e) { setGrowth({ status:"error", data:null, error:adminErrPt(e) }); }
  };
  useEffect(() => { if (section === "stats" && growth.status === "idle") loadGrowth(); }, [section]);
  // opiniões de fim de época: pedidas uma vez ao abrir a aba Stats
  const [fb, loadFb] = useAdminFeedback(token);
  useEffect(() => { if (section === "stats" && fb.status === "idle") loadFb(); }, [section]);
  // aba Equipas: localização das equipas, pedida uma vez ao abrir a aba; se falhar, a lista de equipas fica igual, sem localização
  const [locs, setLocs] = useState({ status:"idle", data:null, error:"" });
  const [teamQ, setTeamQ] = useState("");
  const loadLocs = async () => {
    setLocs({ status:"loading", data:null, error:"" });
    try { setLocs({ status:"ok", data:parseLocations(await rpcCall('get_admin_teams_locations', {}, token)), error:"" }); }
    catch(e) { setLocs({ status:"error", data:null, error:adminErrPt(e) }); }
  };
  useEffect(() => { if (section === "teams" && locs.status === "idle") loadLocs(); }, [section]);

  const [loadErr, setLoadErr] = useState("");
  const [loadTick, setLoadTick] = useState(0);
  useEffect(() => {
    const load = async () => {
      if (loadTick > 0) { setLoading(true); setLoadErr(""); }
      try {
        const rpc = (fn, body="{}") => fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
          method:'POST', headers:{'apikey':SB_KEY,'Authorization':`Bearer ${token}`,'Content-Type':'application/json'}, body
        });
        // só agregados: contagens e totais (nunca nomes, emails, telefones nem valores por pessoa)
        const [sr, tr] = await Promise.all([rpc("get_app_admin_stats"), rpc("get_all_teams_admin")]);
        if (sr.ok) setStats(await sr.json());
        if (tr.ok) setTeams(await tr.json() || []);
        if (!sr.ok || !tr.ok) setLoadErr(adminErrPt(new Error(`erro ${!sr.ok ? sr.status : tr.status}`)));
        setUpdatedAt(new Date());
      } catch(e) { console.error(e); setLoadErr(adminErrPt(e)); }
      setLoading(false);
    };
    load();
  }, [token, loadTick]);

  if (loading) return <Spinner msg="A carregar painel admin..." />;

  // Detalhe da equipa: só agregados que já vêm da lista (nada de nomes, motivos, adversários nem locais; sem pedido extra)
  if (selectedTeam) {
    const t = selectedTeam;
    const has = v => v !== undefined && v !== null && v !== "";
    const lastAct = t.last_activity_at || t.last_activity || null; // só aparece se a função da base de dados o devolver
    const rows = [
      ["👥", "Membros", t.members_count],
      ["📅", "Treinos e jogos", t.trainings_count],
      ["🟥", "Multas", t.fines_count],
      ["💶", "Total de multas", has(t.fines_total) ? fmtMoney(t.fines_total, curCode(t.currency)) : null],
      ["💸", "Por pagar", has(t.unpaid_total) ? fmtMoney(t.unpaid_total, curCode(t.currency)) : null],
      ["🕒", "Última atividade", lastAct ? fmtDay(lastAct) : null],
    ];
    return (
      <div style={{ background:T.bg, minHeight:"100vh", paddingBottom:80 }}>
        <div style={{ background:`linear-gradient(135deg,${T.navy},#0d1f36)`, padding:"52px 16px 16px" }}>
          <button onClick={()=>setSelectedTeam(null)} style={{ minHeight:44, background:"rgba(255,255,255,0.15)", border:"none", color:"#fff", borderRadius:20, padding:"6px 14px", cursor:"pointer", fontFamily:"inherit", fontWeight:700, marginBottom:12 }}>← Voltar</button>
          <div style={{ display:"flex", alignItems:"center", gap:12 }}>
            <span style={{ fontSize:32 }}>{t.emoji}</span>
            <div>
              <h2 style={{ margin:0, color:"#fff", fontSize:20, fontWeight:900 }}>{t.name}</h2>
              <p style={{ margin:0, fontSize:13, color:"rgba(255,255,255,0.5)" }}>{t.season} · {plural(t.members_count,"membro","membros")}</p>
            </div>
          </div>
        </div>
        <div style={{ padding:"16px" }}>
          {onOpenTeam && (
            <button onClick={()=>onOpenTeam(t.id, teams)} style={{ width:"100%", minHeight:48, marginBottom:12, background:T.navy, color:"#fff", border:"none", borderRadius:14, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Abrir equipa</button>
          )}
          {rows.map(([icon, label, val]) => (
            <div key={label} style={{ background:T.card, borderRadius:14, padding:"14px 16px", marginBottom:8, display:"flex", alignItems:"center", gap:12 }}>
              <span style={{ fontSize:22 }}>{icon}</span>
              <p style={{ margin:0, flex:1, fontSize:14, fontWeight:600 }}>{label}</p>
              <p style={{ margin:0, fontSize:18, fontWeight:900, color:T.navy, whiteSpace:"nowrap" }}>{has(val) ? val : "—"}</p>
            </div>
          ))}
          <p style={{ margin:"12px 0 0", fontSize:12, color:"#5F5F66" }}>Só totais: o painel não mostra nomes, emails nem valores por pessoa.</p>
        </div>
      </div>
    );
  }

  // Cartão de estatística: letra fluida (clamp) e sem quebra de linha, para o valor caber sempre no cartão (3 colunas: cols=3; 2 colunas: cols=2)
  const StatCard = ({ label, value, color, cols = 2, sub }) => (
    <div style={{ background:T.card, borderRadius:14, padding:"clamp(10px, 3vw, 14px) clamp(6px, 2.5vw, 16px)", flex:1, minWidth:0 }}>
      <p style={{ margin:"0 0 4px", fontSize:"clamp(8.5px, 2.7vw, 11px)", fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:"clamp(0px, 0.15vw, 0.5px)", whiteSpace:"nowrap", minWidth:0 }}>{label}</p>
      <p style={{ margin:0, fontSize:cols===3 ? "clamp(18.7px, 6.4vw, 26px)" : "clamp(18.7px, 5.8vw, 26px)", lineHeight:1.15, fontWeight:900, color: color||T.navy, whiteSpace:"nowrap", minWidth:0 }}>{value}</p>
      {sub && <p style={{ margin:"2px 0 0", fontSize:"clamp(9.5px, 2.9vw, 12px)", color:"#5F5F66", whiteSpace:"nowrap", minWidth:0 }}>{sub}</p>}
    </div>
  );

  // percentagem por pagar / total (só apresentação): 0% se o total for 0 ou não for número; sem divisão por zero
  const totalN = Number(stats && stats.fines_total), unpaidN = Number(stats && stats.fines_unpaid);
  const unpaidPct = totalN > 0 && Number.isFinite(unpaidN) ? Math.round(unpaidN / totalN * 100) : 0;
  const tabs = [["stats","📊 Stats"],["teams","⚽ Equipas"],["users","👥 Users"],["estado","🚦 Estado"],["visitas","👁️ Visitas"],["atividade","📈 Atividade"],["notas","📝 Notas"]];

  return (
    <div style={{ background:T.bg, minHeight:"100vh", paddingBottom:80 }}>
      <div style={{ background:`linear-gradient(135deg,${T.navy},#0d1f36)`, padding:"52px 16px 16px" }}>
        <button onClick={onBack} style={{ minHeight:44, background:"rgba(255,255,255,0.15)", border:"none", color:"#fff", borderRadius:20, padding:"6px 14px", cursor:"pointer", fontFamily:"inherit", fontWeight:700, marginBottom:12, fontSize:13 }}>← Voltar</button>
        <p style={{ margin:"0 0 2px", fontSize:12, color:"rgba(255,255,255,0.5)", fontWeight:700, textTransform:"uppercase", letterSpacing:1 }}>🛡️ Gestão</p>
        <h2 style={{ margin:0, color:"#fff", fontSize:22, fontWeight:900 }}>Visão Geral</h2>
        <p style={{ margin:"4px 0 0", fontSize:13, color:"rgba(255,255,255,0.7)" }}>Monitorização da plataforma</p>
        {updatedAt && <p style={{ margin:"2px 0 0", fontSize:12, color:"rgba(255,255,255,0.7)" }}>Atualizado às {String(updatedAt.getHours()).padStart(2,"0")}:{String(updatedAt.getMinutes()).padStart(2,"0")}</p>}
      </div>
      <div data-admin-tabs style={{ display:"flex", gap:6, padding:"12px 16px", background:T.card, borderBottom:`1px solid ${T.border}`, flexWrap:"wrap" }}>
        {tabs.map(([id,label]) => (
          <button key={id} onClick={()=>setSection(id)} style={{ flex:"1 0 auto", padding:"8px 10px", minHeight:44, borderRadius:10, border:`1.5px solid ${section===id?T.navy:T.border}`, background:section===id?T.navy:"transparent", color:section===id?"#fff":T.sub, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>{label}</button>
        ))}
      </div>
      <div style={{ padding:"16px" }}>
        {loadErr && <LoadWarn id="painel" onRetry={()=>setLoadTick(t=>t+1)}>Não foi possível carregar todos os dados do painel: {loadErr}</LoadWarn>}
        {section==="stats" && stats && (
          <>
            <div style={{ display:"flex", gap:"clamp(4px, 1.5vw, 8px)", marginBottom:8 }}>
              <StatCard cols={3} label="Equipas"      value={stats.teams}   color={T.navy} />
              <StatCard cols={3} label="Utilizadores" value={stats.users}   color="#6c47ff" />
              <StatCard cols={3} label="Membros"      value={stats.members} color={T.green} />
            </div>
            <div style={{ display:"flex", gap:8, marginBottom:8 }}>
              <StatCard label="Multas"        value={stats.fines}     color={T.brand} />
              <StatCard label="Treinos/Jogos" value={stats.trainings} color={T.green} />
            </div>
            <div style={{ display:"flex", gap:8 }}>
              <StatCard label="Total"     value={fmtMoney(stats.fines_total, "")}  color={T.brand} />
              <StatCard label="Por pagar" value={fmtMoney(stats.fines_unpaid, "")} color="#F76800" sub={`${unpaidPct}% do total`} />
            </div>
          </>
        )}
        {section==="stats" && <GrowthSection g={growth} onRetry={loadGrowth} StatCard={StatCard} />}
        {section==="stats" && <FeedbackList st={fb} onRetry={loadFb} />}
        {section==="teams" && (
          <>
            {teams.length===0 && <p style={{ color:T.sub, textAlign:"center", padding:"20px 0" }}>Nenhuma equipa ainda</p>}
            {locs.status==="loading" && <p role="status" style={{ margin:"0 0 10px", fontSize:13, fontWeight:700, color:"#5F5F66" }}>A carregar localização...</p>}
            {locs.status==="error" && (
              <div role="alert" style={{ background:"#fff", border:"2px solid #C94F00", borderRadius:14, padding:"12px 14px", marginBottom:12 }}>
                <p style={{ margin:"0 0 10px", fontSize:14, fontWeight:700, color:"#1a1a1f" }}>Não foi possível carregar a localização das equipas: {locs.error}</p>
                <button onClick={loadLocs} style={{ minHeight:48, minWidth:44, padding:"0 18px", background:T.navy, color:"#fff", border:"none", borderRadius:12, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Tentar novamente</button>
              </div>
            )}
            {locs.status==="ok" && teams.length>0 && <LocationSummary locs={locs.data} teams={teams} />}
            {teams.length>0 && act.status!=="ok" && !showAtiv && <button data-atividade-ver onClick={verAtividade} style={{ width:"100%", minHeight:44, marginBottom:12, background:T.card, border:`1.5px solid ${T.navy}`, borderRadius:12, color:T.navy, fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>🕒 Ver a atividade das equipas</button>}
            {teams.length>0 && showAtiv && act.status==="loading" && <p data-atividade-aviso="a-carregar" role="status" style={{ margin:"0 0 8px", fontSize:12, color:T.sub }}>🕒 A calcular a atividade das equipas…</p>}
            {teams.length>0 && showAtiv && act.status==="error" && <div data-atividade-aviso="erro" style={{ margin:"0 0 8px", display:"flex", flexWrap:"wrap", alignItems:"center", gap:8 }}><span style={{ fontSize:12, color:"#B42318", fontWeight:700 }}>🕒 Atividade das equipas indisponível: {act.error}</span><button onClick={verAtividade} style={{ minHeight:44, minWidth:44, padding:"0 12px", background:"transparent", border:`1.5px solid ${T.navy}`, borderRadius:10, color:T.navy, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Voltar a calcular</button></div>}
            {teams.length>0 && (
              <input type="search" aria-label="Pesquisar equipas por cidade ou país (ou nome da equipa)" placeholder="Pesquisar por cidade ou país (ou equipa)" value={teamQ} onChange={e=>setTeamQ(e.target.value)}
                style={{ width:"100%", boxSizing:"border-box", minHeight:48, marginBottom:12, padding:"0 14px", fontSize:16, fontFamily:"inherit", border:"2px solid #1a1a1f", borderRadius:12, background:"#fff", color:"#1a1a1f" }} />
            )}
            {(() => {
              const q = locKey(teamQ);
              const shown = !q ? teams : teams.filter(t => { const l = locs.status==="ok" ? locs.data[t.id] : null; return locKey(t.name).includes(q) || (l && (locKey(l.city).includes(q) || locKey(l.country).includes(q))); });
              return q && shown.length===0 ? <p role="status" style={{ color:T.sub, textAlign:"center", padding:"12px 0", fontWeight:700 }}>Nenhuma equipa encontrada</p> : null;
            })()}
            <MinList dataId="admin-equipas" vis={5} limiar={9999} forcarTodos={!!locKey(teamQ)}
              itens={(() => { const q = locKey(teamQ); return !q ? teams : teams.filter(t => { const l = locs.status==="ok" ? locs.data[t.id] : null; return locKey(t.name).includes(q) || (l && (locKey(l.city).includes(q) || locKey(l.country).includes(q))); }); })()}
              renderItem={t => (
              <div key={t.id} className="mt-hover" onClick={()=>{ setSection("teams"); setSelectedTeam(t); }} style={{ background:T.card, borderRadius:14, padding:"14px 16px", marginBottom:10, cursor:"pointer", border:`1.5px solid ${T.border}` }}>
                <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
                  <span style={{ fontSize:28 }}>{t.emoji}</span>
                  <div style={{ flex:1 }}>
                    <p style={{ margin:0, fontWeight:800, fontSize:16 }}>{t.name}</p>
                    <p style={{ margin:0, fontSize:12, color:T.sub }}>{t.season} · criada {new Date(t.created_at).toLocaleDateString("pt-PT")}</p>
                    {locs.status==="ok" && (() => { const l = locs.data[t.id]; return (
                      <p data-loc="team" style={{ margin:"4px 0 0", fontSize:13, fontWeight:700, color:"#1a1a1f" }}>📍 {locLine(l)}{l && l.postal ? ` · ${l.postal}` : ""}{l && l.sport ? ` · ${l.sport}` : ""}</p>
                    ); })()}
                  </div>
                  <span style={{ color:T.sub, fontSize:18 }}>›</span>
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  {[["👥",t.members_count,"membro","membros"],["🟥",t.fines_count,"multa","multas"],["💸",fmtMoney(t.unpaid_total, curCode(t.currency)),"por pagar","por pagar"],["📅",t.trainings_count,"treino","treinos"]].map(([icon,val,one,many]) => { const label = Number(val) === 1 ? one : many; return (
                    <div key={many} style={{ flex:1, background:T.bg, borderRadius:10, padding:"8px 6px", textAlign:"center" }}>
                      <p style={{ margin:0, fontSize:10, color:T.sub }}>{icon}</p>
                      <p style={{ margin:0, fontWeight:800, fontSize:14 }}>{val}</p>
                      <p style={{ margin:0, fontSize:9, color:T.sub }}>{label}</p>
                    </div>
                  ); })}
                </div>
                <AtividadeEquipa act={act} teamId={t.id} />
              </div>
            )} />
          </>
        )}
        {section==="users" && <AdminUsersSection act={act} onRetry={loadActivity} StatCard={StatCard} onOpenTeam={onOpenTeam} teamsList={teams} />}
        {section==="estado" && <AdminStatusSection token={token} onSaved={onStatusSaved} />}
        {section==="visitas" && <><AdminVisitsSection token={token} /><AdminRecentVisitsSection token={token} /></>}
        {section==="atividade" && <AdminHeatmapSection token={token} />}
        {section==="notas" && <AdminNotesSection token={token} />}
      </div>
    </div>
  );
};




// Privacidade (fim de Geral): texto fixo, sem promessas que a app não possa verificar
// Aviso discreto (alto contraste) com "Tentar novamente"; usado quando um carregamento falha em vez de ficar vazio em silêncio.
const LoadWarn = ({ id, children, onRetry, retryLabel = "Tentar novamente" }) => (
  <div role="alert" data-warn={id} style={{ margin:"8px 0", background:"#FFF8E1", border:"2px solid #8A5A00", borderRadius:12, padding:"10px 12px", display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
    <p style={{ margin:0, flex:1, minWidth:180, fontSize:13, fontWeight:800, color:"#1a1a1f" }}>{children}</p>
    {onRetry && <button onClick={onRetry} style={{ minHeight:44, padding:"0 16px", borderRadius:12, border:"2px solid #1a1a1f", background:"#1a1a1f", color:"#fff", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>{retryLabel}</button>}
  </div>
);

// ── Convite "Ajuda a Multeam a crescer": aparece em Geral uma vez por época (julho a junho); "Agora não" ou partilhar esconde-o até à época seguinte ──
const INVITE_SEEN_KEY = "multeam_convite_epoca";
const INVITE_MSG = "Olá! Uso a Multeam para as multas e as presenças da minha equipa: é grátis e foi feita por um jogador. Vê aqui:";
const InviteCard = () => {
  const season = absSeason(todayLocal());
  const [seen, setSeen] = useState(() => { try { return window.localStorage.getItem(INVITE_SEEN_KEY) === season; } catch(e) { return false; } });
  const [mode, setMode] = useState(null); // null | "copiado" | "manual"
  if (seen) return null;
  const mark = () => { try { window.localStorage.setItem(INVITE_SEEN_KEY, season); } catch(e) { /* sem armazenamento: só esconde nesta sessão */ } setSeen(true); };
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title:"Multeam", text:INVITE_MSG, url:APP_URL }); mark(); return; }
    } catch(e) { if (e && e.name === "AbortError") return; /* cancelou: fica para outra vez */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(`${INVITE_MSG} ${APP_URL}`); setMode("copiado"); return; }
    } catch(e) { /* sem acesso à área de transferência: mostra o texto para copiar à mão */ }
    setMode("manual");
  };
  const btn = (bg, fg, border) => ({ minHeight:44, padding:"0 16px", borderRadius:12, border:`2px solid ${border}`, background:bg, color:fg, fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" });
  return (
    <div data-invite style={{ marginTop:8, background:T.card, border:`1px solid ${T.border}`, borderRadius:14, padding:"12px 16px" }}>
      <p style={{ margin:"0 0 2px", fontSize:15, fontWeight:800, color:"#1a1a1f" }}>Ajuda a Multeam a crescer 💙</p>
      {mode === null && (<>
        <p style={{ margin:"0 0 10px", fontSize:13, color:"#5F5F66" }}>Conta a outra equipa: a Multeam é grátis.</p>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          <button onClick={share} style={btn("#1a1a1f", "#fff", "#1a1a1f")}>Convidar outra equipa</button>
          <button onClick={mark} style={btn("#fff", "#1a1a1f", "#1a1a1f")}>Agora não</button>
        </div>
      </>)}
      {mode === "copiado" && (<>
        <p role="status" style={{ margin:"0 0 10px", fontSize:13, color:"#1a1a1f", fontWeight:700 }}>Link copiado ✓ Cola-o numa mensagem. Obrigado!</p>
        <button onClick={mark} style={btn("#fff", "#1a1a1f", "#1a1a1f")}>Fechar</button>
      </>)}
      {mode === "manual" && (<>
        <p style={{ margin:"0 0 6px", fontSize:13, color:"#5F5F66" }}>Copia esta mensagem e envia-a a outra equipa:</p>
        <textarea readOnly aria-label="Mensagem de convite" value={`${INVITE_MSG} ${APP_URL}`} rows={3} onFocus={e => e.target.select()} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:14, fontFamily:"inherit", marginBottom:10 }} />
        <button onClick={mark} style={btn("#fff", "#1a1a1f", "#1a1a1f")}>Fechar</button>
      </>)}
    </div>
  );
};

// ── Opinião de fim de época: de 1 de junho a 15 de julho pede-se (uma vez, opcional) como foi a época com a Multeam ──
// rpc: my_feedback(p_season), save_feedback(p_season, p_mood, p_text, p_team_id), delete_feedback(p_season); o admin lê com get_app_feedback().
const FEEDBACK_SEEN_KEY = "multeam_opiniao_epoca";
const FEEDBACK_MOODS = [{ id:"gostei", emoji:"😀", label:"Gostei" }, { id:"normal", emoji:"🙂", label:"Mais ou menos" }, { id:"nao", emoji:"🙁", label:"Não gostei" }];
const FEEDBACK_MAX = 500;
// época a que a opinião se refere ("2026/27") se a data está na janela de 1 de junho a 15 de julho; senão ""
const feedbackSeason = iso => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); if (!m) return "";
  const y = +m[1], mo = +m[2], d = +m[3];
  return (mo === 6 || (mo === 7 && d <= 15)) ? `${y - 1}/${String(y % 100).padStart(2, "0")}` : "";
};
// a função ainda não existe na base de dados: a funcionalidade fica escondida (sem avisos)
const feedbackUnavailable = e => /Could not find the function|schema cache|PGRST202/i.test(String(e && e.message));
const moodOf = id => FEEDBACK_MOODS.find(m => m.id === id) || null;
const SeasonFeedbackCard = ({ token, teamId }) => {
  const season = feedbackSeason(todayLocal());
  const [hidden, setHidden] = useState(() => { try { return !!season && window.localStorage.getItem(FEEDBACK_SEEN_KEY) === season; } catch(e) { return false; } });
  const [st, setSt] = useState({ status:"loading", mine:null, error:"" }); // loading | ok | error | off
  const [mood, setMood] = useState(""); const [text, setText] = useState(""); const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const flight = React.useRef(false);
  const load = async () => {
    setSt(s0 => ({ ...s0, status:"loading", error:"" }));
    try { const r = await rpcCall("my_feedback", { p_season:season }, token); const row = Array.isArray(r) ? r[0] : r; setSt({ status:"ok", mine:(row && row.mood) ? row : null, error:"" }); }
    catch(e) { setSt(feedbackUnavailable(e) ? { status:"off", mine:null, error:"" } : { status:"error", mine:null, error:errPt(e) }); }
  };
  useEffect(() => { if (season && !hidden && token && !RO.on) load(); }, [season, hidden]);
  if (!season || hidden || RO.on || st.status === "off") return null;
  if (st.status === "loading") return null;
  const dismiss = () => { try { window.localStorage.setItem(FEEDBACK_SEEN_KEY, season); } catch(e) { /* sem armazenamento: só esconde nesta sessão */ } setHidden(true); };
  const save = async () => {
    if (flight.current || !mood) return;
    flight.current = true; setBusy(true); setErr("");
    try {
      const r = await rpcCall("save_feedback", { p_season:season, p_mood:mood, p_text:text.trim() || null, p_team_id:teamId || null }, token);
      const row = Array.isArray(r) ? r[0] : r;
      setSt({ status:"ok", mine:(row && row.mood) ? row : { mood, text:text.trim() }, error:"" }); setEditing(false);
    } catch(e) { setErr(errPt(e)); }
    setBusy(false); flight.current = false;
  };
  const remove = async () => {
    if (flight.current) return;
    if (!window.confirm("Apagar a tua opinião?")) return;
    flight.current = true; setBusy(true); setErr("");
    try { await rpcCall("delete_feedback", { p_season:season }, token); setSt({ status:"ok", mine:null, error:"" }); setMood(""); setText(""); setEditing(false); }
    catch(e) { setErr(errPt(e)); }
    setBusy(false); flight.current = false;
  };
  const btn = (bg, fg) => ({ minHeight:44, padding:"0 16px", borderRadius:12, border:"2px solid #1a1a1f", background:bg, color:fg, fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" });
  const wrap = ch => <div data-feedback style={{ marginTop:8, background:T.card, border:`1px solid ${T.border}`, borderRadius:14, padding:"12px 16px" }}>{ch}</div>;
  if (st.status === "error") return wrap(<LoadWarn id="opiniao" onRetry={load}>Não foi possível carregar a tua opinião: {st.error}</LoadWarn>);
  const mine = st.mine;
  if (mine && !editing) {
    const m = moodOf(mine.mood);
    return wrap(<>
      <p style={{ margin:"0 0 4px", fontSize:15, fontWeight:800, color:"#1a1a1f" }}>Obrigado pela tua opinião! 💙</p>
      <p data-feedback-mine style={{ margin:"0 0 10px", fontSize:14, color:"#1a1a1f", overflowWrap:"anywhere" }}>{m ? `${m.emoji} ${m.label}` : ""}{mine.text ? ` · ${mine.text}` : ""}</p>
      {err && <p role="alert" style={{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"#B42318" }}>{err}</p>}
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        <button disabled={busy} onClick={() => { setMood(mine.mood || ""); setText(mine.text || ""); setErr(""); setEditing(true); }} style={btn("#fff", "#1a1a1f")}>Editar</button>
        <button disabled={busy} onClick={remove} style={btn("#fff", "#B42318")}>Apagar</button>
      </div>
    </>);
  }
  return wrap(<>
    <p style={{ margin:"0 0 2px", fontSize:15, fontWeight:800, color:"#1a1a1f" }}>Como foi a época com a Multeam?</p>
    <p style={{ margin:"0 0 10px", fontSize:13, color:"#5F5F66" }}>A tua opinião ajuda a melhorar a app (opcional).</p>
    <div role="group" aria-label="Como foi a época" style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:10 }}>
      {FEEDBACK_MOODS.map(m => (
        <button key={m.id} type="button" aria-pressed={mood === m.id} onClick={() => setMood(m.id)} style={{ ...btn(mood === m.id ? "#1a1a1f" : "#fff", mood === m.id ? "#fff" : "#1a1a1f"), flex:"1 1 90px", display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"0 8px" }}>
          <span aria-hidden="true" style={{ fontSize:20 }}>{m.emoji}</span><span>{m.label}</span>
        </button>
      ))}
    </div>
    <textarea aria-label="Opinião sobre a app" value={text} maxLength={FEEDBACK_MAX} rows={3} placeholder="Queres acrescentar alguma coisa? (opcional)" onChange={e => setText(e.target.value)} style={{ width:"100%", boxSizing:"border-box", padding:"10px 12px", borderRadius:12, border:"2px solid #1a1a1f", fontSize:16, fontFamily:"inherit" }} />
    <p style={{ margin:"2px 0 8px", fontSize:11, color:"#5F5F66", textAlign:"right" }}>{text.length}/{FEEDBACK_MAX}</p>
    {err && <p role="alert" style={{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"#B42318" }}>{err}</p>}
    <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
      <button disabled={busy || !mood} onClick={save} style={{ ...btn("#1a1a1f", "#fff"), opacity:(busy || !mood) ? 0.5 : 1 }}>{busy ? "A enviar..." : "Enviar"}</button>
      {editing ? <button disabled={busy} onClick={() => { setEditing(false); setErr(""); }} style={btn("#fff", "#1a1a1f")}>Cancelar</button> : <button disabled={busy} onClick={dismiss} style={btn("#fff", "#1a1a1f")}>Agora não</button>}
    </div>
  </>);
};

// Painel do super admin (aba Stats): opiniões de fim de época (só época, equipa, data e texto; sem nomes nem emails)
// estado e pedido das opiniões (a aba Stats guarda-os, como o crescimento: pedido uma vez ao abrir a aba)
const useAdminFeedback = token => {
  const [st, setSt] = useState({ status:"idle", rows:[], error:"" }); // idle | loading | ok | error | off
  const load = async () => {
    setSt(s0 => ({ ...s0, status:"loading", error:"" }));
    try { const r = await rpcCall("get_app_feedback", {}, token); setSt({ status:"ok", rows:Array.isArray(r) ? r : [], error:"" }); }
    catch(e) { setSt(feedbackUnavailable(e) ? { status:"off", rows:[], error:"" } : { status:"error", rows:[], error:adminErrPt(e) }); }
  };
  return [st, load];
};
const FeedbackSection = ({ token }) => {
  const [st, load] = useAdminFeedback(token);
  useEffect(() => { load(); }, []);
  return <FeedbackList st={st} onRetry={load} />;
};
const FeedbackList = ({ st, onRetry }) => {
  const head = <p style={{ margin:"20px 0 8px", fontSize:12, fontWeight:700, color:"#5F5F66", textTransform:"uppercase", letterSpacing:0.5 }}>💬 Opiniões de fim de época</p>;
  if (st.status === "idle" || st.status === "loading") return <div data-feedback-admin>{head}<p role="status" style={{ margin:"4px 0", fontSize:14, color:"#5F5F66" }}>A carregar opiniões...</p></div>;
  if (st.status === "off") return <div data-feedback-admin>{head}<p style={{ margin:"4px 0", fontSize:14, color:"#5F5F66" }}>Ainda não está ativo na base de dados.</p></div>;
  if (st.status === "error") return (
    <div data-feedback-admin>{head}
      <div role="alert" style={{ background:"#FFE5E5", borderRadius:12, padding:"12px 16px", fontSize:14, color:"#8A0000", marginBottom:10 }}>Não foi possível carregar as opiniões: {st.error}</div>
      <button onClick={onRetry} style={{ width:"100%", minHeight:48, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Tentar novamente</button>
    </div>
  );
  const rows = st.rows;
  const count = id => rows.filter(r => r.mood === id).length;
  const fmt = iso => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  return (
    <div data-feedback-admin>{head}
      {rows.length === 0 && <p style={{ margin:"4px 0", fontSize:14, color:"#5F5F66" }}>Ainda sem opiniões.</p>}
      {rows.length > 0 && <>
        <p data-feedback-counts style={{ margin:"0 0 8px", fontSize:14, fontWeight:800, color:"#1a1a1f" }}>{FEEDBACK_MOODS.map(m => `${m.emoji} ${count(m.id)}`).join("   ")}</p>
        {rows.slice(0, 50).map((r, i) => { const m = moodOf(r.mood); return (
          <div key={r.id || i} data-feedback-row style={{ background:T.card, borderRadius:12, padding:"10px 14px", marginBottom:6 }}>
            <p style={{ margin:0, fontSize:14, fontWeight:800, color:"#1a1a1f" }}>{m ? `${m.emoji} ${m.label}` : "—"}</p>
            <p style={{ margin:"2px 0 0", fontSize:12, color:"#5F5F66" }}>{[r.season, r.team_name, fmt(r.created_at)].filter(Boolean).join(" · ")}</p>
            {r.text && <p style={{ margin:"4px 0 0", fontSize:14, color:"#1a1a1f", overflowWrap:"anywhere" }}>{r.text}</p>}
          </div>); })}
      </>}
    </div>
  );
};

const PrivacySection = () => {
  const [open, setOpen] = useState(false);
  return (
    <div data-privacy style={{ marginTop:12, borderTop:`1px solid ${T.border}`, paddingTop:8 }}>
      <button aria-expanded={open} onClick={()=>setOpen(o=>!o)} style={{ width:"100%", minHeight:44, background:"transparent", border:"none", textAlign:"left", fontSize:14, fontWeight:800, color:"#1a1a1f", cursor:"pointer", fontFamily:"inherit", display:"flex", alignItems:"center", gap:8 }}>
        <span>🔒 Privacidade</span><span style={{ marginLeft:"auto", color:"#5F5F66" }}>{open ? "▲" : "▼"}</span>
      </button>
      {open && <>
        <p data-privacy-text style={{ margin:"4px 0 8px", fontSize:14, lineHeight:1.5, color:"#1a1a1f" }}>O administrador da plataforma tem acesso de leitura aos dados da app para manutenção, suporte e segurança.</p>
        <p data-privacy-contact style={{ margin:"0 0 8px", fontSize:14, lineHeight:1.5, color:"#1a1a1f" }}>O email de contacto é só da Multeam.</p>
      </>}
      <a data-contacto href="mailto:support@multeam.ch?subject=Multeam%20-%20Geral" style={{ display:"flex", alignItems:"center", minHeight:44, padding:"0 2px", fontSize:14, fontWeight:600, color:"#5F5F66", textDecoration:"underline", fontFamily:"inherit" }}>✉️ Contacto</a>
      <p data-notif-help style={{ margin:"0 0 8px", fontSize:13, lineHeight:1.5, color:"#5F5F66" }}>Não recebes notificações? Confirma que as permitiste no telemóvel. Se continuar sem chegar, escreve-nos em <a data-contacto-notif href="mailto:support@multeam.ch?subject=Multeam%20-%20Notifica%C3%A7%C3%B5es" style={{ display:"inline-block", minHeight:44, lineHeight:"44px", padding:"0 2px", color:"#5F5F66", fontWeight:700, textDecoration:"underline" }}>Contacto</a>.</p>
    </div>
  );
};

const GeneralTab = ({ adminTeamIds, activeTeam, user, myUserId, teams, members, onEditProfile, onManageTeam, onCreateTeam, onJoinTeam, onLeaveTeam, onLogout, onAdminOpen, isAppAdmin, token, readOnly, myClaims, onEditClaimNote, onCancelClaim, onAnswerClaim, claimCounts, pushIssue, onRetryPush, claimsWarn, onRetryClaims }) => {
  // modo leitura (super admin): só a equipa aberta, sem ser membro
  const myTeams = readOnly ? teams : teams.filter(t => 
    members.some(m=>m.teamId===t.id&&m.userId===myUserId) || t.createdBy===myUserId || !!(adminTeamIds && adminTeamIds.has(t.id)) // admin de uma equipa que não é a ativa: aparece (e tem Gerir) mesmo sem os membros carregados
  );
  const myAge = age(user.birthday);
  const [tapCount, setTapCount] = useState(0);
  const [showMembers, setShowMembers] = useState(null);
  const [verTodasEquipas, setVerTodasEquipas] = useState(false); // "Equipas": 3 à vista e "Ver todas (N)"
  useEffect(() => { setVerTodasEquipas(false); }, [activeTeam && activeTeam.id]);
  const [membersWarn, setMembersWarn] = useState("");
  const [teamMembers, setTeamMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const tapTimer = React.useRef(null);
  const photoTaps = React.useRef(0);
  useEffect(() => () => clearTimeout(tapTimer.current), []);
  // foto do perfil (só super admin): 3 toques na mesma janela abrem o painel; 1 toque sozinho abre o zoom quando a janela acaba; 2 toques não abrem nada
  const photoTap = openZoom => {
    const next = photoTaps.current + 1;
    photoTaps.current = next;
    clearTimeout(tapTimer.current);
    if (next >= 3) { photoTaps.current = 0; setTapCount(0); onAdminOpen(); return; }
    tapTimer.current = setTimeout(() => { const n = photoTaps.current; photoTaps.current = 0; if (n === 1) openZoom(); }, 800);
  };

  const handleAvatarTap = () => {
    if (!isAppAdmin) return;
    const next = tapCount + 1;
    setTapCount(next);
    clearTimeout(tapTimer.current);
    if (next >= 3) { setTapCount(0); onAdminOpen(); return; }
    tapTimer.current = setTimeout(() => setTapCount(0), 800);
  };

  const openTeamMembers = async (teamId) => {
    setShowMembers(teamId);
    if (readOnly) { setTeamMembers(members.filter(m => m.teamId === teamId)); setLoadingMembers(false); return; } // já vêm carregados (get_team_as_admin)
    setLoadingMembers(true); setMembersWarn("");
    try {
      const mRaw = await api.get(`team_members?team_id=eq.${teamId}&select=*`, token);
      const uids = mRaw.map(m=>m.user_id).filter(Boolean);
      let profilesMap = {};
      if (uids.length > 0) {
        let profs = null;
        try { profs = await rpcCall('get_team_profiles', { p_team_id: teamId }, token); } catch(e) { console.warn('get_team_profiles failed:', e && e.message); }
        if (Array.isArray(profs)) profs.forEach(p => { profilesMap[p.id] = p; });
        else {
          // reserva: leitura direta, só quando a rpc falhou; avisa sempre
          setMembersWarn(PROFILES_WARN);
          const direct = await api.get(`profiles?id=in.(${uids.join(',')})`, token).catch(()=>null);
          if (Array.isArray(direct)) direct.forEach(p => { profilesMap[p.id] = p; });
        }
      }
      const merged = mRaw.map(m => ({
        ...aMember({ ...m, profiles: profilesMap[m.user_id] || null }, teams.find(t => t.id === teamId)?.sport)
      }));
      setTeamMembers(merged);
    } catch(e) { console.error(e); setMembersWarn("Não foi possível carregar os membros da equipa."); }
    setLoadingMembers(false);
  };

  if (showMembers) {
    const t = teams.find(x=>x.id===showMembers);
    const tm = sortMembers(teamMembers);
    return (
      <div style={{ padding:"16px 16px 100px" }}>
        <button onClick={()=>setShowMembers(null)} style={{ minHeight:44, background:`${t?.color||T.navy}18`, border:"none", borderRadius:10, padding:"7px 14px", fontSize:14, cursor:"pointer", fontWeight:600, color:t?.color||T.navy, fontFamily:"inherit", marginBottom:16 }}>← Voltar</button>
        <h2 style={{ margin:"0 0 4px", fontSize:20, fontWeight:900 }}>{t?.emoji} {t?.name}</h2>
        <p style={{ margin:"0 0 16px", fontSize:13, color:T.sub }}>{loadingMembers ? "A carregar..." : `${tm.length} membro${tm.length!==1?"s":""}`}</p>
        {membersWarn && !loadingMembers && <LoadWarn id="membros" onRetry={()=>openTeamMembers(showMembers)}>{membersWarn}</LoadWarn>}
        <MinList dataId="membros" itens={tm} vis={5} resetKey={showMembers} placeholder="Pesquisar membro…"
          filtrar={(m, q) => minNorm(m.name).includes(q) || minNorm(m.position).includes(q)}
          chips={[{ id:"admin", label:"Admins", test:m => m.role === "admin" }, { id:"jogador", label:"Jogadores", test:m => m.role !== "admin" }]}
          renderItem={m => (
          <div key={m.id} style={{ background:T.card, borderRadius:16, padding:"14px", marginBottom:10, display:"flex", alignItems:"center", gap:14 }}>
            {m.avatarUrl
              ? <ZoomPhoto src={m.avatarUrl} name={m.name} style={{ width:54, height:54, borderRadius:27, objectFit:"cover", flexShrink:0 }} />
              : <div style={{ width:54, height:54, borderRadius:27, background:t?.color||T.navy, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:18, flexShrink:0 }}>{m.initials}</div>
            }
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:4 }}>
                <p style={{ margin:0, fontWeight:800, fontSize:16 }}>{m.name}</p>
                <span style={{ fontSize:11, background:m.role==="admin"?`${t?.color||T.navy}20`:"transparent", color:m.role==="admin"?t?.color||T.navy:T.sub, borderRadius:6, padding:"2px 6px", fontWeight:700, border:`1px solid ${m.role==="admin"?t?.color||T.navy:T.border}` }}>{m.role==="admin"?"Admin":roleWord(t?.sport)}</span>
              </div>
              {m.position && <p style={{ margin:"0 0 3px", fontSize:13, color:T.sub }}>{posIcon(t)} {m.position}</p>}
              {m.phone && <p style={{ margin:"0 0 3px", fontSize:13, color:T.text }}>📱 <a href={`tel:${m.phone}`} style={{ color:T.navy, textDecoration:"none", fontWeight:600 }}>{m.phone}</a></p>}
              {m.birthday && <p style={{ margin:0, fontSize:13, color:T.sub }}>🎂 {fmtDate(m.birthday)}{age(m.birthday)?` · ${age(m.birthday)} anos`:""}</p>}
            </div>
          </div>
        )} />
      </div>
    );
  }
  return (
    <div style={{ padding:"16px 16px 100px" }}>
      {!readOnly && pushIssue && <LoadWarn id="push" onRetry={onRetryPush}>🔔 {pushIssueText(pushIssue)}</LoadWarn>}
      {!readOnly && claimsWarn && <LoadWarn id="pedidos-admin" onRetry={onRetryClaims}>{typeof claimsWarn === "string" ? claimsWarn : "Não foi possível ver as equipas onde és administrador. Os pedidos de perfil podem não aparecer."}</LoadWarn>}
      {/* Profile card */}
      {!readOnly && <div style={{ background:T.card, borderRadius:20, padding:"14px", marginBottom:10, position:"relative" }}>
        <button onClick={onEditProfile} style={{ position:"absolute", top:16, right:16, minHeight:44, background:T.bg, border:"none", borderRadius:10, padding:"7px 13px", fontSize:13, fontWeight:700, cursor:"pointer", color:T.navy, fontFamily:"inherit" }}>✏️ Editar</button>
        <div style={{ display:"flex", alignItems:"center", gap:14, marginBottom:12, paddingRight:80 }}>
          <div onClick={handleAvatarTap} style={{ cursor: isAppAdmin ? "pointer" : "default" }}>
            <Avatar initials={user.initials} color={T.navy} size={54} photo={user.avatarUrl} name={user.name} onTapGesture={isAppAdmin ? photoTap : undefined} />
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <h2 style={{ margin:0, fontSize:20, fontWeight:900 }}>{user.name}</h2>
            <p style={{ margin:0, color:T.sub, fontSize:13, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{user.email}</p>
          </div>
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
          {[
            [`${posIcon(activeTeam)} Posição`, user.position || "—", false],
            ["📱 Telefone", user.phone || "—", false],
            ["🎂 Aniversário", user.birthday ? `${fmtDate(user.birthday)}${myAge?` · ${myAge} anos`:""}` : "—", true],
          ].map(([l,v,full]) => (
            <div key={l} style={{ background:T.bg, borderRadius:12, padding:"12px 14px", gridColumn:full?"1 / -1":"auto" }}>
              <p style={{ margin:0, fontSize:11, color:T.sub, fontWeight:600 }}>{l}</p>
              <p style={{ margin:0, fontSize:14, fontWeight:600, marginTop:2 }}>{v}</p>
            </div>
          ))}
        </div>
      </div>}

      {!readOnly && <MyClaimsCard claims={myClaims} members={members} myUserId={myUserId} onEditNote={onEditClaimNote} onCancel={onCancelClaim} onAnswer={onAnswerClaim} />}
      {/* Teams */}
      <Sec label={`Equipas (${myTeams.length})`} />
      {(verTodasEquipas ? myTeams : myTeams.slice(0, 3)).map(t => {
        const me = members.find(m=>m.teamId===t.id&&m.userId===myUserId);
        const admin = !readOnly && (me?.role==="admin" || t.createdBy===myUserId || !!(adminTeamIds && adminTeamIds.has(t.id)));
        return (
          <div key={t.id} style={{ background:T.card, borderRadius:14, padding:"14px", marginBottom:8 }}>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:44, height:44, borderRadius:12, background:t.color, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>{t.emoji}</div>
              <div style={{ flex:1 }}>
                <p style={{ margin:0, fontWeight:700, fontSize:16 }}>{t.name}</p>
                <div style={{ display:"flex", gap:6, alignItems:"center", marginTop:3 }}>
                  {!readOnly && <RoleBadgeLight role={admin?"admin":"player"} sport={t.sport} />}
                  <span style={{ fontSize:12, color:T.sub }}>{t.season}</span>
                </div>
                {t.tactic && <p data-tactic-line style={{ margin:"3px 0 0", fontSize:13, color:T.sub }}>🎯 Tática: <b style={{ color:T.text, fontWeight:800 }}>{t.tactic}</b></p>}
              </div>
              {admin && (
                <button onClick={() => onManageTeam(t.id)} style={{ position:"relative", minHeight:44, background:`${t.color}15`, border:"none", borderRadius:10, padding:"8px 12px", fontSize:13, fontWeight:700, cursor:"pointer", color:t.color, fontFamily:"inherit" }}>Gerir →{(claimCounts && claimCounts[t.id] > 0) ? <span data-badge="claims-team"><CountBadge n={claimCounts[t.id]} /></span> : null}</button>
              )}
            </div>
            <button onClick={() => openTeamMembers(t.id)} style={{ width:"100%", minHeight:44, marginTop:10, background:T.bg, border:`1px solid ${T.border}`, borderRadius:10, padding:"9px", fontSize:13, fontWeight:700, cursor:"pointer", color:T.sub, fontFamily:"inherit", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
              👥 Ver membros da equipa
            </button>
            {readOnly && <div style={{ marginTop:10 }}><ClaimsAdminSection team={t} members={members} token={token} readOnly /></div>}
            {!admin && !readOnly && (
              <button onClick={() => { if(window.confirm(`Sair de "${t.name}"? Perdes o acesso à equipa.`)) onLeaveTeam(t.id); }} style={{ width:"100%", marginTop:6, background:"transparent", border:`1px solid ${T.brand}`, borderRadius:10, padding:"8px", fontSize:12, fontWeight:700, cursor:"pointer", color:T.brand, fontFamily:"inherit" }}>
                🚪 Sair desta equipa
              </button>
            )}
          </div>
        );
      })}
      {myTeams.length > 3 && (
        <button type="button" data-equipas-mais aria-expanded={verTodasEquipas} onClick={() => setVerTodasEquipas(v => !v)} style={{ width:"100%", minHeight:44, marginBottom:8, background:T.card, border:`1.5px solid ${T.border}`, borderRadius:12, padding:"0 12px", fontSize:14, fontWeight:700, color:T.navy, cursor:"pointer", fontFamily:"inherit" }}>{verTodasEquipas ? "Mostrar menos" : `Ver todas (${myTeams.length})`}</button>
      )}
      {!readOnly && <>
      <button onClick={onCreateTeam} style={{ width:"100%", background:"transparent", border:`1.5px dashed ${T.border}`, borderRadius:14, padding:"14px", fontSize:15, fontWeight:700, cursor:"pointer", color:T.sub, marginTop:4, fontFamily:"inherit" }}>
        ➕ Criar nova equipa
      </button>
      <button onClick={onJoinTeam} style={{ width:"100%", background:"transparent", border:`1.5px solid ${T.navy}`, borderRadius:14, padding:"14px", fontSize:15, fontWeight:700, cursor:"pointer", color:T.navy, marginTop:8, fontFamily:"inherit" }}>
        🔗 Entrar numa equipa com código
      </button>
      </>}
      {!readOnly && <SeasonFeedbackCard token={token} teamId={(myTeams[0] || {}).id} />}
      {!readOnly && <InviteCard />}
      <button onClick={onLogout} style={{ width:"100%", minHeight:44, background:"transparent", border:"none", borderRadius:14, padding:"14px", fontSize:15, fontWeight:700, cursor:"pointer", color:"#B42318", marginTop:8, fontFamily:"inherit" }}>
        Terminar sessão
      </button>
      <PrivacySection />
    </div>
  );
};

// ── SUB-SCREENS ───────────────────────────────────────────────

// ── FINE TYPES MANAGER ────────────────────────────────────────
const FINE_EMOJIS = [
  // Cartões
  "🟨","🟥",
  // Tempo/atraso
  "⏰","⌚","🏃","🏃‍♂️",
  // Equipamento
  "👕","🎽","👟","⚽",
  // Comportamento
  "🚫","❌","🤦","😤","🗣️","📵",
  // Físico/treino
  "🤕","💪","🏋️","🦵",
  // Extra
  "🍺","💸","🚗","🎯","💬","🤳",
];

const EmojiPicker = ({ value, onChange, color }) => (
  <div style={{ marginBottom:12 }}>
    <p style={{ margin:"0 0 6px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Emoji</p>
    <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
      {FINE_EMOJIS.map(e => (
        <button key={e} onClick={()=>onChange(e)} style={{
          fontSize:22, width:42, height:42, display:"flex", alignItems:"center", justifyContent:"center",
          background:value===e?`${color}20`:"transparent",
          border:`2px solid ${value===e?color:T.border}`,
          borderRadius:10, cursor:"pointer", transition:"all 0.1s"
        }}>{e}</button>
      ))}
    </div>
    <p style={{ margin:"8px 0 0", fontSize:12, color:T.sub }}>Selecionado: <span style={{ fontSize:20 }}>{value}</span></p>
  </div>
);

const FineTypesManager = ({ team, fineTypes, onAdded, onDeleted, onUpdated, token }) => {
  const money = useMoney();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState(""); const [amount, setAmount] = useState(""); const [custom, setCustom] = useState(null);
  const [editCustom, setEditCustom] = useState(null); const [editName, setEditName] = useState(""); const [editAmount, setEditAmount] = useState("");
  const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  const tf = fineTypes.filter(f => f.teamId === team.id);

  const save = async () => {
    if (!name.trim() || !amount) return;
    setSaving(true); setErr("");
    try {
      const ft = needRows(await api.post(`fine_types`, { team_id: team.id, name: name.trim(), amount: Number(amount), emoji: storableIcon(resolveTypeIcon(name.trim(), custom)) }, token))[0];
      onAdded(ft);
      setName(""); setAmount(""); setCustom(null); setAdding(false);
    } catch(e) { setErr(errPt(e)); }
    setSaving(false);
  };

  const startEdit = ft => {
    setEditingId(ft.id); setEditCustom(ft.emoji === iconForFine(ft.name, '') ? null : ft.emoji); setEditName(ft.name); setEditAmount(String(ft.amount));
  };

  const saveEdit = async (id) => {
    if (!editName.trim() || !editAmount) return;
    setSaving(true);
    try {
      const em = resolveTypeIcon(editName.trim(), editCustom);
      needRows(await api.patch(`fine_types?id=eq.${id}`, { emoji: storableIcon(em), name: editName.trim(), amount: Number(editAmount) }, token));
      onUpdated(id, { emoji: em, name: editName.trim(), amount: Number(editAmount) });
      setEditingId(null);
    } catch(e) { setErr(errPt(e)); }
    setSaving(false);
  };

  const del = async id => {
    try {
      await api.del(`fine_types?id=eq.${id}`, token);
      const still = await api.get(`fine_types?id=eq.${id}&select=id`, token);
      if (still.length) throw new Error("sem permissão (o registo continua a existir)");
      onDeleted(id);
    } catch(e) { setErr(errPt(e)); }
  };

  return (
    <div style={{ marginBottom:16 }}>
      {err && <p style={{ color:T.brand, fontSize:13, margin:"0 0 8px", background:"#FFE5E5", borderRadius:8, padding:"8px 12px" }}>{err}</p>}
      <MinList dataId="tipos-multa" itens={tf} vis={5} resetKey={team.id} placeholder="Pesquisar tipo de multa…" filtrar={(ft, q) => minNorm(ft.name).includes(q)}
        renderItem={ft => (
        <div key={ft.id}>
          <div style={{ background:T.card, borderRadius:12, padding:"12px 14px", marginBottom:8, display:"flex", alignItems:"center", gap:12 }}>
            <FineIcon icon={ft.emoji} size={26} />
            <div style={{ flex:1 }}>
              <p style={{ margin:0, fontWeight:700, fontSize:14 }}>{ft.name}</p>
              <p style={{ margin:0, fontSize:12, color:T.sub }}>{money(ft.amount)}</p>
            </div>
            <button onClick={() => editingId===ft.id ? setEditingId(null) : startEdit(ft)} style={{ background:"none", border:`1.5px solid ${editingId===ft.id?team.color:T.border}`, borderRadius:8, fontSize:13, fontWeight:700, color:editingId===ft.id?team.color:T.sub, cursor:"pointer", padding:"4px 10px", fontFamily:"inherit" }}>✏️</button>
            <button onClick={() => del(ft.id)} style={{ background:"none", border:"none", fontSize:18, cursor:"pointer", color:T.sub, padding:"4px 8px" }}>🗑️</button>
          </div>
          {editingId===ft.id && (
            <div style={{ background:T.card, borderRadius:12, padding:"14px", marginBottom:8, marginTop:-4 }}>
              <FineIconField name={editName} custom={editCustom} onCustom={setEditCustom} />
              <FL>Nome</FL>
              <FI value={editName} onChange={e=>setEditName(e.target.value)} placeholder="Nome do tipo..." />
              <FL>Valor ({money.sym})</FL>
              <FI type="number" value={editAmount} onChange={e=>setEditAmount(e.target.value)} placeholder="0" />
              <div style={{ display:"flex", gap:8 }}>
                <PrimaryBtn onClick={() => saveEdit(ft.id)} disabled={!editName.trim()||!editAmount||saving} color={team.color}>
                  {saving ? "A guardar..." : "✓ Guardar"}
                </PrimaryBtn>
                <button onClick={()=>setEditingId(null)} style={{ flex:1, padding:"15px", borderRadius:14, border:`1.5px solid ${T.border}`, background:"transparent", cursor:"pointer", fontFamily:"inherit", fontWeight:700, fontSize:14 }}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
        )} />
      {adding ? (
        <div style={{ background:T.card, borderRadius:12, padding:"14px", marginBottom:8 }}>
          <FineIconField name={name} custom={custom} onCustom={setCustom} />
          <FI value={name} onChange={e=>setName(e.target.value)} placeholder="Nome (ex: Atraso)" />
          <FI type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder={`Valor em ${money.sym} (ex: 5)`} />
          <div style={{ display:"flex", gap:8 }}>
            <PrimaryBtn onClick={save} disabled={!name.trim()||!amount||saving} color={team.color}>
              {saving ? "A guardar..." : "✓ Adicionar"}
            </PrimaryBtn>
            <button onClick={()=>{setAdding(false);setErr("");}} style={{ flex:1, padding:"15px", borderRadius:14, border:`1.5px solid ${T.border}`, background:"transparent", cursor:"pointer", fontFamily:"inherit", fontWeight:700, fontSize:14 }}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} style={{ width:"100%", background:"transparent", border:`1.5px dashed ${T.border}`, borderRadius:12, padding:"12px", fontSize:14, fontWeight:700, cursor:"pointer", color:T.sub, fontFamily:"inherit" }}>
          ➕ Adicionar tipo de multa
        </button>
      )}
    </div>
  );
};

const TeamDataSection = ({ team, onSave }) => {
  const opt = (list, cur) => (cur && !list.includes(cur)) ? [cur, ...list] : list;
  const init = () => ({ name:team.name||"", emoji:team.emoji||"⚽", color:team.color||"#1D3557", season:team.season||"", sport:team.sport||"", currency:team.currency||"", country:team.country||"", city:team.city||"", postal:team.postal||"", tactic:team.tactic||"", force_rsvp:team.forceRsvp===true, league_url:team.leagueUrl||"" });
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sportSel, setSportSel] = useState(() => sportSplit(team.sport).sel);
  const [sportOther, setSportOther] = useState(() => sportSplit(team.sport).text);
  const [curAsk, setCurAsk] = useState(null); // país mudado → pergunta se a moeda também muda (nunca muda sozinha)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const nameIssue = teamNameIssue(f.name);
  const legacyOutro = normSport(team.sport).toLowerCase() === SPORT_OTHER.toLowerCase(); // equipa antiga com "Outro": fica como está
  const sportIssue = sportSel === SPORT_OTHER ? sportOtherIssue(sportOther, legacyOutro) : "";
  const nameOk = !nameIssue, seasonOk = f.season.trim().length > 0;
  const ligaLink = normalizaLinkLiga(f.league_url); // link da classificação: vazio apaga; só https
  const canSave = nameOk && seasonOk && !sportIssue && ligaLink.ok && !busy;
  const open = () => { setCurAsk(null); setF(init()); const sp = sportSplit(team.sport); setSportSel(sp.sel); setSportOther(sp.text); setErr(""); setEditing(true); };
  const save = async () => {
    if (!canSave) return;
    const cur = init(), next = { ...f, name:normTeamName(f.name), season:f.season.trim(), city:normPlace(f.city), postal:normPlace(f.postal), tactic:normTactic(f.tactic), force_rsvp:!!f.force_rsvp, league_url:ligaLink.url || "", sport:sportJoin(sportSel, sportOther, team.sport || SPORT_OTHER) };
    const patch = {};
    Object.keys(next).forEach(k => { if (next[k] !== cur[k] && !((k === "city" || k === "postal") && next[k] === normPlace(cur[k]))) patch[k] = next[k]; }); // cidade/postal antigos só diferem em espaços: não se reescrevem
    if (patch.tactic !== undefined) patch.tactic = patch.tactic || null; // apagar = voltar a "Por definir" (null)
    if (patch.league_url !== undefined) patch.league_url = patch.league_url || null; // campo vazio apaga o link (null)
    if (!Object.keys(patch).length) { setEditing(false); return; }
    setBusy(true); setErr("");
    try { await onSave(team.id, patch); setEditing(false); }
    catch(e) { setErr(errPt(e, "Erro ao guardar")); } // mantém os campos preenchidos
    setBusy(false);
  };
  const Val = ({ label, v }) => (
    <div style={{ display:"flex", justifyContent:"space-between", gap:12, padding:"6px 0" }}>
      <span style={{ fontSize:13, color:T.sub }}>{label}</span>
      <span style={{ fontSize:14, fontWeight:600, textAlign:"right" }}>{v || "—"}</span>
    </div>
  );
  return (
    <div style={{ background:T.card, borderRadius:16, padding:"16px", marginBottom:20 }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:editing?12:6 }}>
        <p style={{ margin:0, fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Dados da equipa</p>
        {!editing && <button onClick={open} style={{ minHeight:44, background:`${team.color}15`, border:"none", borderRadius:10, padding:"7px 12px", fontSize:13, fontWeight:700, cursor:"pointer", color:team.color, fontFamily:"inherit" }}>✏️ Editar</button>}
      </div>
      {!editing ? (
        <>
          <div data-tactic-block style={{ background:`${team.color}12`, borderRadius:12, padding:"10px 14px", margin:"0 0 8px" }}>
            <p style={{ margin:"0 0 2px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Tática</p>
            <TacticBig tactic={team.tactic} />
          </div>
          <Val label="Nome" v={`${team.emoji||""} ${team.name||""}`.trim()} />
          <Val label="Obrigar a responder ao treino ou jogo" v={team.forceRsvp ? "Ligado" : "Desligado"} />
          {team.leagueUrl && <Val label="Link da classificação" v={hostDoLink(team.leagueUrl)} />}
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0" }}>
            <span style={{ fontSize:13, color:T.sub }}>Cor</span>
            <span style={{ width:20, height:20, borderRadius:10, background:team.color, display:"inline-block" }} />
          </div>
          <Val label="Época" v={team.season} />
          <Val label="Desporto" v={team.sport} />
          <Val label="Moeda" v={team.currency} />
          <Val label="País" v={team.country} />
          <Val label="Cidade" v={[team.postal, team.city].filter(Boolean).join(" ")} />
          <p style={{ margin:"4px 0 0", fontSize:12, color:T.sub }}>Cidade e país: usados para a previsão do tempo nos treinos e jogos.</p>
        </>
      ) : (
        <>
          <FL>Nome</FL>
          <FI value={f.name} onChange={e=>{ set("name",e.target.value); setErr(""); }} />
          {nameIssue && f.name.trim() && <p role="alert" data-team-name-error style={{ margin:"-6px 0 10px", fontSize:13, fontWeight:700, color:"#B42318" }}>{nameIssue}</p>}
          <FL>Emoji</FL>
          <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:14 }}>
            {opt(EMOJIS, f.emoji).map(e=>(
              <button key={e} onClick={()=>set("emoji",e)} style={{ width:40, height:40, borderRadius:10, fontSize:20, cursor:"pointer", border:`2px solid ${f.emoji===e?f.color:T.border}`, background:f.emoji===e?`${f.color}15`:"transparent" }}>{e}</button>
            ))}
          </div>
          <FL>Cor</FL>
          <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:14 }}>
            {opt(COLORS, f.color).map(c=>(
              <button key={c} onClick={()=>set("color",c)} aria-label={c} style={{ width:32, height:32, borderRadius:16, background:c, cursor:"pointer", border:f.color===c?`3px solid ${T.text}`:"3px solid transparent" }} />
            ))}
          </div>
          <FL>Época</FL>
          <FI value={f.season} onChange={e=>set("season",e.target.value)} placeholder="2025/26" />
          <FL>Desporto</FL>
          <FSel value={sportSel} onChange={e=>setSportSel(e.target.value)}>
            {opt(SPORTS, sportSel).map(x=><option key={x} value={x}>{x}</option>)}
          </FSel>
          {sportSel === SPORT_OTHER && <>
            <FL>Qual o desporto?</FL>
            <FI value={sportOther} onChange={e=>setSportOther(e.target.value)} placeholder="Ex: Andebol" data-sport-other />
            {sportIssue && <p role="alert" data-sport-error style={{ margin:"-6px 0 10px", fontSize:13, fontWeight:700, color:"#B42318" }}>{sportIssue}</p>}
          </>}
          <TacticField key={sportSel} sport={sportJoin(sportSel, sportOther, team.sport || SPORT_OTHER)} value={f.tactic} onChange={v=>set("tactic",v)} emptyLabel="Por definir" color={f.color} />
          <FL>Obrigar a responder ao treino ou jogo</FL>
          <button role="switch" aria-checked={!!f.force_rsvp} data-rsvp-switch onClick={()=>set("force_rsvp", !f.force_rsvp)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, width:"100%", minHeight:44, padding:"8px 14px", borderRadius:12, border:`2px solid ${f.force_rsvp ? f.color : T.border}`, background:f.force_rsvp ? `${f.color}15` : T.inputBg, color:T.text, fontSize:15, fontWeight:800, cursor:"pointer", fontFamily:"inherit", marginBottom:6 }}>
            <span>{f.force_rsvp ? "Ligado" : "Desligado"}</span>
            <span style={{ fontSize:12, color:T.sub, fontWeight:700 }}>{f.force_rsvp ? "Tocar para desligar" : "Tocar para ligar"}</span>
          </button>
          <p style={{ margin:"0 0 14px", fontSize:12, color:T.sub }}>Ligado: ao abrir a app, quem ainda não respondeu ao próximo treino ou jogo (daqui a 48 horas ou menos) vê um ecrã a perguntar «Vais?».</p>
          <FL>Moeda</FL>
          <FSel value={f.currency} onChange={e=>{ set("currency",e.target.value); setCurAsk(null); }}>
            {opt(CURRENCIES, f.currency).map(x=><option key={x} value={x}>{x}</option>)}
          </FSel>
          <FL>País</FL>
          <FSel value={f.country} onChange={e=>{ const v = e.target.value; set("country", v); const sug = COUNTRY_CUR[v]; setCurAsk(sug && curCode(sug) !== (curCode(f.currency) || "EUR") ? { country:v, cur:sug } : null); }}>
            {opt(COUNTRIES, f.country).map(x=><option key={x} value={x}>{x}</option>)}
          </FSel>
          {curAsk && (
            <div role="group" aria-label="Mudar a moeda" data-moeda-aviso style={{ background:"#FFF4D6", border:"1.5px solid #8A5A00", borderRadius:12, padding:"12px 14px", margin:"-6px 0 14px" }}>
              <p style={{ margin:"0 0 10px", fontSize:14, fontWeight:700, color:"#3D2B00" }}>Mudaste o país para {curAsk.country}. Mudar a moeda para {curAsk.cur}? Os valores já registados não são convertidos.</p>
              <div style={{ display:"flex", gap:8 }}>
                <button type="button" data-moeda-confirmar onClick={()=>{ set("currency", curAsk.cur); setCurAsk(null); }} style={{ flex:1, minHeight:44, border:"none", borderRadius:10, background:"#3D2B00", color:"#fff", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Confirmar</button>
                <button type="button" data-moeda-cancelar onClick={()=>setCurAsk(null)} style={{ flex:1, minHeight:44, border:"1.5px solid #3D2B00", borderRadius:10, background:"transparent", color:"#3D2B00", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Cancelar</button>
              </div>
            </div>
          )}
          <div style={{ display:"flex", gap:10 }}>
            <div style={{ flex:2 }}>
              <FL>Cidade</FL>
              <FI value={f.city} onChange={e=>set("city",e.target.value)} placeholder="Ex: Selzach" />
            </div>
            <div style={{ flex:1 }}>
              <FL>Cód. Postal</FL>
              <FI value={f.postal} onChange={e=>set("postal",e.target.value)} placeholder="2545" />
            </div>
          </div>
          <p style={{ margin:"-8px 0 14px", fontSize:12, color:T.sub }}>Usado para a previsão do tempo nos treinos e jogos.</p>
          <FL>Link da classificação (liga ou federação)</FL>
          <FI value={f.league_url} onChange={e=>{ set("league_url", e.target.value); setErr(""); }} placeholder="https://liga.pt/classificacao" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-league-url aria-label="Link da classificação (liga ou federação)" />
          {!ligaLink.ok && <p role="alert" data-league-error style={{ margin:"-6px 0 10px", fontSize:13, fontWeight:700, color:"#B42318" }}>{ligaLink.erro}</p>}
          <p style={{ margin:"-8px 0 14px", fontSize:12, color:T.sub }}>Opcional. Aparece aos jogadores como botão por baixo da classificação (só o domínio). Deixa vazio para apagar.</p>
          {(!nameOk || !seasonOk) && <p style={{ margin:"0 0 10px", fontSize:13, fontWeight:600, color:T.brand }}>{!nameOk ? "O nome não pode ficar vazio." : "A época não pode ficar vazia."}</p>}
          {err && <p style={{ margin:"0 0 10px", fontSize:13, fontWeight:600, color:T.brand }}>{err}</p>}
          <div style={{ display:"flex", gap:10 }}>
            <button onClick={()=>{ setEditing(false); setErr(""); }} disabled={busy} style={{ flex:1, padding:"15px", borderRadius:14, border:`1.5px solid ${T.border}`, background:"transparent", color:T.sub, fontSize:15, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Cancelar</button>
            <div style={{ flex:2 }}><PrimaryBtn onClick={save} disabled={!canSave} color={f.color}>{busy?"A guardar…":"Guardar"}</PrimaryBtn></div>
          </div>
        </>
      )}
    </div>
  );
};

// Caixa para criar/editar um registo. A nota (sem espaços nas pontas) é obrigatória: sem ela Guardar fica desativado e nada é escrito.
// onSave devolve true se a escrita foi confirmada; só então a caixa fecha (se falhar, fica aberta com o que foi escrito).
const AbsenceForm = ({ title, initial, withEnd, saveLabel, onSave, onClose, color }) => {
  const [kind, setKind] = useState(initial.kind || "lesao");
  const [emoji, setEmoji] = useState(initial.emoji || "🤕");
  const [note, setNote] = useState(initial.note || "");
  const [start, setStart] = useState(initial.start || todayLocal());
  const [end, setEnd] = useState(initial.end || "");
  const [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const noteOk = note.trim() !== "";
  const datesOk = !!start && (!withEnd || (!!end && end >= start));
  const save = async () => {
    if (lock.current || !noteOk || !datesOk) return;
    lock.current = true; setBusy(true);
    let ok = false;
    try { ok = await onSave({ kind, emoji, note: note.trim(), start, end: withEnd ? end : null }); }
    finally { lock.current = false; setBusy(false); }
    if (ok) onClose();
  };
  return (
    <Sheet title={title} onClose={busy ? ()=>{} : onClose}>
      <FL>Tipo</FL>
      <div style={{ display:"flex", gap:8, marginBottom:14 }}>
        {Object.entries(ABS_KINDS).map(([k, v]) => (
          <button key={k} onClick={()=>setKind(k)} aria-pressed={kind===k} style={{ flex:1, padding:"10px", borderRadius:10, border:`2px solid ${kind===k?T.green:T.border}`, background:kind===k?`${T.green}15`:"transparent", fontWeight:700, fontSize:14, cursor:"pointer", fontFamily:"inherit" }}>{v.label}</button>
        ))}
      </div>
      <FL>Ícone</FL>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:14 }}>
        {UNAVAIL_EMOJIS.map(e => (
          <button key={e} onClick={()=>setEmoji(e)} aria-label={`Ícone ${e}`} style={{ fontSize:18, width:34, height:34, borderRadius:8, border:`2px solid ${emoji===e?T.green:T.border}`, background:emoji===e?`${T.green}15`:"transparent", cursor:"pointer" }}>{e}</button>
        ))}
      </div>
      <FL>Nota (obrigatória)</FL>
      <FI value={note} onChange={e=>setNote(e.target.value)} placeholder="O que se passa? (ex: ligamentos, volta em novembro)" style={{ marginBottom:noteOk?14:4 }} />
      {!noteOk && <p style={{ margin:"0 0 14px", fontSize:12, color:T.brand }}>Escreve uma nota para poder guardar.</p>}
      <FL>Desde</FL>
      <FI type="date" value={start} onChange={e=>setStart(e.target.value)} />
      {withEnd && <>
        <FL>Até</FL>
        <FI type="date" value={end} onChange={e=>setEnd(e.target.value)} />
        {end && start && end < start && <p style={{ margin:"-8px 0 14px", fontSize:12, color:T.brand }}>A data de fim não pode ser anterior ao início.</p>}
      </>}
      <PrimaryBtn onClick={save} disabled={!noteOk || !datesOk || busy} color={color || T.green}>{busy ? "A guardar…" : (saveLabel || "Guardar")}</PrimaryBtn>
      <button onClick={onClose} disabled={busy} style={{ display:"block", width:"100%", marginTop:10, padding:"10px", background:"transparent", border:"none", color:T.sub, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>Cancelar</button>
    </Sheet>
  );
};

// "Fechar a lesão de Rui?" — só fecha (com data de fim = hoje) depois de confirmar
const CloseAbsenceSheet = ({ name, kind, onConfirm, onCancel }) => {
  const [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const go = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    let ok = false;
    try { ok = await onConfirm(); } finally { lock.current = false; setBusy(false); }
    if (ok) onCancel();
  };
  return (
    <Sheet title={`Fechar a ${(ABS_KINDS[kind] || ABS_KINDS.lesao).one} de ${name}?`} onClose={busy ? ()=>{} : onCancel}>
      <p style={{ margin:"0 0 16px", fontSize:14, color:T.sub }}>O registo fica no histórico com data de fim hoje ({fmtDMY(todayLocal())}).</p>
      <PrimaryBtn onClick={go} disabled={busy} color={T.green}>{busy ? "A fechar…" : "Fechar"}</PrimaryBtn>
      <button onClick={onCancel} disabled={busy} style={{ display:"block", width:"100%", marginTop:10, padding:"10px", background:"transparent", border:"none", color:T.sub, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>Cancelar</button>
    </Sheet>
  );
};

// lista de registos (do mais recente para o mais antigo) com editar, fechar (se em curso) e apagar
const AbsenceCards = ({ records, showName, color, onUpdate, onClose, onDelete, emptyText, readOnly }) => {
  const [editing, setEditing] = useState(null);
  const [closing, setClosing] = useState(null);
  const sorted = [...records].sort((a, b) => (b.start || "").localeCompare(a.start || "") || (b.end === null) - (a.end === null));
  if (!sorted.length) return <p style={{ textAlign:"center", color:T.sub, padding:24 }}>{emptyText || "Sem registos"}</p>;
  const btn = { padding:"4px 8px", borderRadius:7, border:`1px solid ${T.border}`, background:"transparent", color:T.sub, fontSize:12, cursor:"pointer", fontFamily:"inherit" };
  return (
    <>
      <MinList dataId="ausencias" itens={sorted} vis={5} limiar={9999}
        renderItem={a => {
        const k = ABS_KINDS[a.kind];
        const d = absDays(a);
        return (
          <div key={a.id} data-absence={a.id} style={{ background:T.card, borderRadius:14, padding:"12px 14px", marginBottom:8, borderLeft:`3px solid ${a.end ? T.border : T.brand}` }}>
            <div style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
              <span style={{ fontSize:22 }}>{a.emoji}</span>
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontSize:14, fontWeight:700, wordBreak:"break-word" }}>{showName ? `${a.memberName}${a.memberId ? "" : " (removido)"} · ` : ""}{k.label}{a.end ? "" : " · em curso"}</p>
                <p style={{ margin:"2px 0 0", fontSize:13, wordBreak:"break-word" }}>{a.note}</p>
                <p style={{ margin:"2px 0 0", fontSize:12, color:T.sub }}>{fmtDMY(a.start)}{a.end ? ` – ${fmtDMY(a.end)}` : " – hoje"} · {plural(d, "dia", "dias")}</p>
              </div>
            </div>
            {!readOnly && <div style={{ display:"flex", gap:6, marginTop:8, justifyContent:"flex-end", flexWrap:"wrap" }}>
              {!a.end && a.memberId && <button onClick={()=>setClosing(a)} style={btn}>Fechar</button>}
              <button onClick={()=>setEditing(a)} aria-label="Editar registo" style={btn}>✏️ Editar</button>
              <button onClick={()=>{ if (window.confirm(`Apagar este registo de ${a.memberName}? Não tem volta.`)) onDelete(a); }} aria-label="Apagar registo" style={btn}>🗑️</button>
            </div>}
          </div>
        );
      }} />
      {editing && <AbsenceForm title={`Editar ${ABS_KINDS[editing.kind].one}`} initial={editing} withEnd={!!editing.end} color={color} onSave={v => onUpdate(editing, v)} onClose={()=>setEditing(null)} />}
      {closing && <CloseAbsenceSheet name={closing.memberName} kind={closing.kind} onConfirm={()=>onClose(closing)} onCancel={()=>setClosing(null)} />}
    </>
  );
};

// Gerir > Arquivo: todos os registos da equipa, com filtros por jogador, tipo e época
const AbsenceArchive = ({ team, absences = [], onUpdate, onClose, onDelete }) => {
  const [fPlayer, setFPlayer] = useState("");
  const [fKind, setFKind] = useState("");
  const [fSeason, setFSeason] = useState("");
  if (absences === null) return <p style={{ color:T.brand, fontSize:13 }}>Não foi possível carregar o arquivo. Puxa para atualizar.</p>;
  const pkey = a => a.memberId || `n:${a.memberName}`;
  const players = []; const seen = new Set();
  absences.forEach(a => { if (!seen.has(pkey(a))) { seen.add(pkey(a)); players.push([pkey(a), a.memberName + (a.memberId ? "" : " (removido)")]); } });
  players.sort((x, y) => x[1].localeCompare(y[1], "pt"));
  const seasons = [...new Set(absences.map(a => absSeason(a.start)).filter(Boolean))].sort().reverse();
  const shown = absences.filter(a => (!fPlayer || pkey(a) === fPlayer) && (!fKind || a.kind === fKind) && (!fSeason || absSeason(a.start) === fSeason));
  const nL = shown.filter(a => a.kind === "lesao").length, nA = shown.filter(a => a.kind === "ausencia").length;
  return (
    <div data-testid="absence-archive">
      {absences.length > 0 && <>
        <FSel value={fPlayer} onChange={e=>setFPlayer(e.target.value)}><option value="">{`Todos os ${roleWord(team.sport, true, true)}`}</option>{players.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</FSel>
        <div style={{ display:"flex", gap:8 }}>
          <div style={{ flex:1 }}><FSel value={fKind} onChange={e=>setFKind(e.target.value)}><option value="">Todos os tipos</option><option value="lesao">Lesões</option><option value="ausencia">Ausências</option></FSel></div>
          <div style={{ flex:1 }}><FSel value={fSeason} onChange={e=>setFSeason(e.target.value)}><option value="">Todas as épocas</option>{seasons.map(s => <option key={s} value={s}>{s}</option>)}</FSel></div>
        </div>
        <p style={{ margin:"-4px 0 10px", fontSize:12, color:T.sub }}>{plural(shown.length, "registo", "registos")} · {plural(nL, "lesão", "lesões")} · {plural(nA, "ausência", "ausências")}</p>
      </>}
      <AbsenceCards records={shown} showName color={team.color} onUpdate={onUpdate} onClose={onClose} onDelete={onDelete} emptyText={absences.length ? "Nenhum registo com estes filtros" : "Ainda sem lesões nem ausências registadas"} />
    </div>
  );
};

const DeleteTeamModal = ({ team, token, onDelete, onClose }) => {
  const [counts, setCounts] = useState(null); // null = a carregar; valor null = indisponível
  const [tick, setTick] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    if (tick > 0) setCounts(null);
    const n = tbl => api.get(`${tbl}?team_id=eq.${team.id}&select=id`, token).then(r => r.length).catch(() => null);
    const abs = api.get(`member_absences?team_id=eq.${team.id}&select=kind`, token).then(r => [r.filter(x => x.kind === "lesao").length, r.filter(x => x.kind === "ausencia").length]).catch(() => [null, null]);
    Promise.all([n("team_members"), n("fines"), n("trainings"), n("cards"), n("expenses"), abs]).then(([a, b, c, d, e, [l, au]]) => { if (alive) setCounts([a, b, c, d, e, l, au]); });
    return () => { alive = false; };
  }, [team.id, tick]);
  const countsFailed = counts !== null && counts.some(x => x === null);
  const v = i => counts === null ? "…" : (counts[i] === null ? "—" : counts[i]);
  // "1 membro", "0 membros"; enquanto carrega ("…") ou se falhar ("—") fica no plural
  const q = (i, one, many) => `${v(i)} ${v(i) === 1 ? one : many}`;
  const match = text === team.name;
  const go = async () => {
    if (!match || busy) return;
    setBusy(true); setErr("");
    try { await onDelete(); }
    catch(e) { setErr(errPt(e, "Erro ao apagar a equipa")); setBusy(false); }
  };
  return (
    <Sheet title={`Apagar ${team.name}?`} onClose={busy ? ()=>{} : onClose}>
      <div style={{ background:"#FFF5F5", border:"1px solid #FFD0D0", borderRadius:12, padding:"12px 14px", marginBottom:14 }}>
        <p style={{ margin:"0 0 4px", fontSize:13, color:T.sub }}>Perde-se tudo:</p>
        <p style={{ margin:0, fontSize:15, fontWeight:700, color:T.brand }}>{q(0,"membro","membros")} · {q(1,"multa","multas")} · {q(2,"treino ou jogo","treinos e jogos")} · {q(3,"cartão","cartões")} · {q(4,"despesa","despesas")} · {q(5,"lesão","lesões")} · {q(6,"ausência","ausências")}</p>
      </div>
      {countsFailed && <LoadWarn id="contagens" onRetry={()=>setTick(t=>t+1)}>Não foi possível contar tudo o que se perde (—).</LoadWarn>}
      <p style={{ margin:"0 0 12px", fontSize:14 }}>Isto não tem volta. Escreve o nome da equipa para confirmar.</p>
      <FI value={text} onChange={e=>setText(e.target.value)} placeholder={team.name} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      {err && <p style={{ margin:"0 0 12px", fontSize:13, fontWeight:600, color:T.brand }}>{err}</p>}
      <PrimaryBtn onClick={onClose} disabled={busy} color={team.color}>Cancelar</PrimaryBtn>
      <button onClick={go} disabled={!match || busy} style={{ display:"block", width:"100%", marginTop:12, padding:"10px", background:"transparent", border:"none", color:T.brand, fontSize:13, fontWeight:600, cursor:match&&!busy?"pointer":"default", opacity:match&&!busy?1:0.35, fontFamily:"inherit" }}>
        {busy ? "A apagar…" : "Apagar definitivamente"}
      </button>
    </Sheet>
  );
};

// Interruptor "Indisponível". Ligar abre uma caixa (tipo, ícone, nota obrigatória) e o interruptor só liga depois de a escrita ser confirmada;
// desligar pede confirmação. Todas as escritas passam por onOpen/onClose/onUpdate/onLegacy (funções absence_* na base de dados).
const UnavailableControl = ({ m, record, color, onOpen, onClose, onUpdate, onLegacy }) => {
  const [box, setBox] = useState(null); // "open" | "close" | "edit" | "legacy-close" | "legacy-fill"
  const on = m.unavailable;
  const flip = () => {
    if (box) return;
    if (!on) setBox("open");
    else setBox(record ? "close" : "legacy-close");
  };
  const done = () => setBox(null);
  const cur = record || { kind:"lesao", emoji:m.unavailableEmoji, note:m.unavailableNote, start:m.unavailableSince };
  return (
    <div style={{ marginBottom:12 }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
        <span style={{ fontSize:14, fontWeight:600 }}>{m.unavailableEmoji||"🤕"} Indisponível</span>
        <button onClick={flip} role="switch" aria-checked={on} aria-label="Indisponível" style={{ width:46, height:26, borderRadius:13, border:"none", background:on?T.green:T.border, position:"relative", cursor:"pointer", padding:0 }}>
          <span style={{ position:"absolute", top:3, left:on?23:3, width:20, height:20, borderRadius:10, background:"#fff", transition:"left 0.15s" }} />
        </button>
      </div>
      {on && (
        <div style={{ marginTop:8, display:"flex", alignItems:"center", gap:8 }}>
          <p style={{ margin:0, flex:1, fontSize:12, color:T.sub }}>{m.unavailableEmoji||"🤕"} {m.unavailableNote || "Sem nota — escreve uma para poder desligar"}</p>
          <button onClick={()=>setBox(record ? "edit" : "legacy-fill")} style={{ background:"none", border:`1px solid ${T.border}`, borderRadius:8, padding:"4px 8px", fontSize:12, color:T.sub, cursor:"pointer", fontFamily:"inherit", flexShrink:0 }}>✏️ Alterar</button>
        </div>
      )}
      {box === "open" && <AbsenceForm title={`${m.name} está indisponível?`} initial={{ kind:"lesao", emoji:"🤕", note:"", start:todayLocal() }} color={color} onSave={v => onOpen(m.id, v)} onClose={done} />}
      {box === "edit" && record && <AbsenceForm title={`Alterar ${(ABS_KINDS[cur.kind]||ABS_KINDS.lesao).one}`} initial={cur} color={color} onSave={v => onUpdate(record, v)} onClose={done} />}
      {box === "legacy-fill" && <AbsenceForm title="Alterar indisponibilidade" initial={cur} color={color} onSave={v => onLegacy(m, v, false)} onClose={done} />}
      {box === "legacy-close" && <AbsenceForm title={`Fechar a indisponibilidade de ${m.name}`} initial={cur} saveLabel="Guardar e fechar" color={color} onSave={v => onLegacy(m, v, true)} onClose={done} />}
      {box === "close" && record && <CloseAbsenceSheet name={m.name} kind={record.kind} onConfirm={() => onClose(record)} onCancel={done} />}
    </div>
  );
};

const ManageTeamScreen = ({ team, members, fineTypes, token, myUserId, onBack, onAddMember, onToggleRole, onRemoveMember, onEditMember, onRegenerateCode, onDeleteTeam, onEditTeam, absences, absHandlers, setFineTypes, onClaimsChanged, joinNotices, onJoinNoticesChanged }) => {
  const tm = members.filter(m=>m.teamId===team.id);
  const [showDelete, setShowDelete] = useState(false);
  const [ftWarn, setFtWarn] = useState(false);
  const [ftTick, setFtTick] = useState(0);
  // ao abrir Gerir, volta a pedir os tipos de multa (o estado pode estar desatualizado); se falhar, fica a lista atual e avisa
  useEffect(() => {
    if (!setFineTypes || !token || RO.on) return;
    let alive = true;
    api.get(`fine_types?team_id=eq.${team.id}&order=amount.asc`, token).then(rows => {
      if (!alive) return;
      if (Array.isArray(rows)) { setFineTypes(p => [...p.filter(x => x.teamId !== team.id), ...rows.map(aFineType)]); setFtWarn(false); }
      else setFtWarn(true);
    }).catch(() => { if (alive) setFtWarn(true); });
    return () => { alive = false; };
  }, [team.id, ftTick]);
  const isCreator = team.createdBy === myUserId;
  const myRoleHere = (tm.find(x=>x.userId===myUserId)||{}).role;
  // só admin: a política de escrita de team_members é is_admin_of(team_id)
  const canMarkUnavailable = !!absHandlers && myRoleHere==="admin";
  const canEditTeam = tm.some(m=>m.userId===myUserId&&m.role==="admin") || team.createdBy===myUserId;
  const admins = tm.filter(m=>m.role==="admin");
  // a regra team_members_role_check da base de dados só aceita 'admin' e 'player':
  // qualquer outro papel (desconhecido) fica em "Jogadores" para nunca desaparecer
  // admins ficam só em Administradores (mesmo que a posição seja Treinador); os outros dividem-se em equipa técnica e jogadores
  const nonAdmin = tm.filter(m=>m.role!=="admin");
  const staff = sortMembers(nonAdmin.filter(m => isStaffPosition(m.position)));
  const players = sortMembers(nonAdmin.filter(m => !isStaffPosition(m.position)));
  const groups = [
    { role:"admin",  title:admins.length===1?"Administrador":"Administradores", color:"#1D3557", list:admins },
    { role:"staff",  title:"Equipa técnica",                                   color:"#2E7D32", list:staff },
    { role:"player", title:players.length===1?roleWord(team.sport):roleWord(team.sport, true),           color:T.sub,     list:players },
  ].filter(g => g.list.length > 0);
  const [roleErr, setRoleErr] = useState(null); // { id, msg }
  const [qMembros, setQMembros] = useState(""); // pesquisa de membros (a partir de 8)
  useEffect(() => { setQMembros(""); }, [team.id]);
  const changeRole = async (m, r) => {
    setRoleErr(null);
    try { await onToggleRole(m.id, r); }
    catch(e) { setRoleErr({ id:m.id, msg:errPt(e, "Erro ao alterar o papel") }); }
  };
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeErr, setRemoveErr] = useState("");
  const closeRemove = () => { setConfirmRemove(null); setRemoveErr(""); };
  const doRemove = async () => {
    if (removeBusy) return;
    setRemoveBusy(true); setRemoveErr("");
    try { await onRemoveMember(confirmRemove.id); closeRemove(); }
    catch(e) { setRemoveErr(errPt(e, "Erro ao remover")); }
    setRemoveBusy(false);
  };
  const [editingMember, setEditingMember] = useState(null);
  const [copied, setCopied] = useState(false);

  const copyCode = () => { setCopied(true); setTimeout(()=>setCopied(false), 2000); };

  const [expandedMember, setExpandedMember] = useState(null);

  const Row = ({ m }) => {
    const expanded = expandedMember === m.id;
    // linha por baixo do nome: "Posição · Indisponível desde DD/MM"; sem nada para mostrar, a linha não existe
    const subLine = [realPosition(m.position), m.unavailable ? `Indisponível${fmtDM(m.unavailableSince) ? ` desde ${fmtDM(m.unavailableSince)}` : ""}` : ""].filter(Boolean).join(" · ");
    return (
      <div style={{ background:T.card, borderRadius:14, marginBottom:8, overflow:"hidden" }}>
        {/* Collapsed header - always visible */}
        <div className="mt-hover" onClick={() => setExpandedMember(expanded ? null : m.id)}
          style={{ padding:"13px 14px", display:"flex", alignItems:"center", gap:12, cursor:"pointer" }}>
          <Avatar initials={m.initials} color={team.color} size={44} photo={m.avatarUrl} name={m.name} />
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", gap:6, alignItems:"center", flexWrap:"wrap" }}>
              <p style={{ margin:0, fontWeight:700, fontSize:15 }}>{m.name}{m.unavailable && ` ${m.unavailableEmoji||"🤕"}`}</p>
              {m.userId===myUserId && <Badge label="Tu" color={team.color} />}
              <RoleBadgeLight role={m.role} sport={team.sport} />
            </div>
            {subLine && <p style={{ margin:0, fontSize:13, color:T.sub }}>{subLine}</p>}
          </div>
          <span style={{ width:44, height:44, margin:"-6px -8px -6px 0", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", color:T.sub, fontSize:18 }}>
            <span style={{ transition:"transform 0.2s", display:"inline-block", transform:expanded?"rotate(180deg)":"rotate(0deg)" }}>⌄</span>
          </span>
        </div>

        {/* Expanded details + actions */}
        {expanded && (
          <div style={{ borderTop:`1px solid ${T.border}`, padding:"12px 14px" }}>
            <div style={{ marginBottom:12, display:"flex", flexDirection:"column", gap:6 }}>
              {m.phone && (
                <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                  <span style={{ fontSize:14, width:20 }}>📱</span>
                  <p style={{ margin:0, fontSize:13 }}><span style={{ color:T.sub }}>Telefone: </span><strong>{m.phone}</strong></p>
                </div>
              )}
              {m.birthday && (
                <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                  <span style={{ fontSize:14, width:20 }}>🎂</span>
                  <p style={{ margin:0, fontSize:13 }}><span style={{ color:T.sub }}>Aniversário: </span><strong>{fmtDate(m.birthday)}</strong></p>
                </div>
              )}
              {!m.phone && !m.birthday && (
                <p style={{ margin:0, fontSize:13, color:T.sub, fontStyle:"italic" }}>Sem informações adicionais</p>
              )}
            </div>
            {canMarkUnavailable && <UnavailableControl m={m} record={(absences||[]).find(a => a.memberId===m.id && !a.end)} color={team.color} onOpen={absHandlers.open} onClose={absHandlers.close} onUpdate={absHandlers.update} onLegacy={absHandlers.legacy} />}
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <button onClick={() => { setEditingMember(m); setExpandedMember(null); }} style={{ flex:1, padding:"10px", borderRadius:10, border:`1.5px solid ${team.color}`, background:`${team.color}12`, color:team.color, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>
                ✏️ Editar
              </button>
              {m.userId !== myUserId && (
                <>
                  <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                    {[["admin","🛡 Admin","#1D3557"],["player",`👤 ${roleWord(team.sport)}`,"#6B6B72"]].map(([r,l,c]) => (
                      <button key={r} onClick={() => m.role!==r && changeRole(m, r)} style={{ padding:"7px 10px", borderRadius:10, border:`1.5px solid ${m.role===r?solidForWhite(team.color):T.border}`, background:m.role===r?solidForWhite(team.color):"transparent", color:m.role===r?"#fff":T.sub, fontSize:12, fontWeight:m.role===r?800:700, cursor:m.role===r?"default":"pointer", fontFamily:"inherit" }}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {roleErr && roleErr.id===m.id && <p style={{ width:"100%", margin:"2px 0 0", fontSize:12, fontWeight:600, color:T.brand }}>{roleErr.msg}</p>}
                  <button onClick={() => setConfirmRemove(m)} style={{ width:"100%", padding:"9px", borderRadius:10, border:`1.5px solid ${T.brand}`, background:"transparent", color:T.brand, fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", marginTop:18 }}>
                    🗑 Remover membro
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ background:T.bg, minHeight:"100vh" }}>
      <div style={{ background:`linear-gradient(135deg, ${team.color}, ${team.color}cc)`, padding:"52px 16px 20px", color:"#fff" }}>
        <button onClick={onBack} style={{ minHeight:44, background:"rgba(255,255,255,0.2)", border:"none", color:"#fff", borderRadius:10, padding:"7px 14px", fontSize:14, cursor:"pointer", fontWeight:600, fontFamily:"inherit", marginBottom:12 }}>← Voltar</button>
        <h2 style={{ margin:0, fontSize:24, fontWeight:900 }}>Gerir {team.name}</h2>
        <p style={{ margin:"4px 0 0", opacity:0.7, fontSize:14 }}>{plural(tm.length,"membro","membros")} · {admins.length} admin{admins.length!==1?"s":""}</p>
      </div>

      <div style={{ padding:"16px 16px 100px" }}>
        {canEditTeam && onEditTeam && <TeamDataSection team={team} onSave={onEditTeam} />}

        {/* Invite code card */}
        <div style={{ background:T.card, borderRadius:16, padding:"16px", marginBottom:20, borderLeft:`3px solid ${team.color}` }}>
          <p style={{ margin:"0 0 4px", fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Código de convite</p>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
            <p style={{ margin:0, fontSize:26, fontWeight:900, letterSpacing:3, color:team.color, flex:1 }}>{team.inviteCode}</p>
            <button onClick={copyCode} style={{ padding:"8px 16px", borderRadius:10, background:`${team.color}15`, border:`1.5px solid ${team.color}`, color:team.color, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit", flexShrink:0 }}>
              {copied ? "✓ Copiado!" : "Copiar"}
            </button>
          </div>
          <p style={{ margin:"0 0 10px", fontSize:13, color:T.sub }}>{`Partilha o convite com os teus ${roleWord(team.sport, true, true)}:`}</p>
          <div style={{ display:"flex", gap:8 }}>
            <a href={`https://wa.me/?text=${encodeURIComponent(`🟥 *Multeam* — Junta-te à equipa *${team.name}*!\n\n1. Abre o link: ${APP_URL}/?invite=${team.inviteCode}\n2. Cria conta\n3. O código entra automaticamente!\n\nCódigo manual: *${team.inviteCode}*`)}`}
               target="_blank" rel="noopener" style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"11px", minHeight:44, borderRadius:12, background:"#0E7A3E", color:"#fff", fontWeight:700, fontSize:14, textDecoration:"none" }}>
              📱 WhatsApp
            </a>
            <a href={`mailto:?subject=Convite para ${team.name}&body=${encodeURIComponent(`Olá!\n\nEstou a convidar-te para a equipa ${team.name} no Multeam.\n\nAbre este link para entrares diretamente:\n${APP_URL}/?invite=${team.inviteCode}\n\nOu entra no app e usa o código: ${team.inviteCode}\n\nAté já!`)}`}
               style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"11px", minHeight:44, borderRadius:12, background:T.navy, color:"#fff", fontWeight:700, fontSize:14, textDecoration:"none" }}>
              ✉️ Email
            </a>
          </div>
        </div>

        {/* Role hierarchy info */}
        {!RO.on && <NewMembersSection team={team} list={joinNotices} token={token} onChanged={onJoinNoticesChanged} />}
        {!RO.on && <ClaimsAdminSection team={team} members={members} token={token} onChanged={onClaimsChanged} />}

        <div style={{ background:`${T.yellow}15`, borderRadius:14, padding:"12px 14px", marginBottom:16, display:"flex", gap:10, alignItems:"flex-start" }}>
          <span style={{ fontSize:20 }}>👑</span>
          <div>
            <p style={{ margin:0, fontWeight:700, fontSize:14 }}>Administradores têm nível máximo</p>
            <p style={{ margin:"2px 0 0", fontSize:13, color:T.sub }}>Podem gerir membros, atribuir multas, despesas, treinos e jogos. {roleWord(team.sport, true)} só veem e confirmam presenças.</p>
          </div>
        </div>

        <button onClick={onAddMember} style={{ width:"100%", background:team.color, color:"#fff", border:"none", borderRadius:14, padding:"14px", fontSize:15, fontWeight:800, cursor:"pointer", marginBottom:20, fontFamily:"inherit" }}>➕ Adicionar membro</button>

        {tm.length >= 8 && (
          <input data-membros-q type="search" value={qMembros} onChange={e => setQMembros(e.target.value)} placeholder="Pesquisar membro…" aria-label="Pesquisar membro"
            style={{ width:"100%", boxSizing:"border-box", minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, fontSize:15, fontFamily:"inherit", outline:"none", marginBottom:10 }} />
        )}
        {qMembros.trim() && !groups.some(g => g.list.some(m => minNorm(m.name).includes(minNorm(qMembros)) || minNorm(m.position).includes(minNorm(qMembros)))) && (
          <p data-minlist-vazio style={{ textAlign:"center", color:T.sub, fontSize:14, margin:"6px 0 12px" }}>Sem resultados <button type="button" data-minlist-limpar onClick={() => setQMembros("")} style={{ minHeight:44, padding:"0 14px", borderRadius:12, border:`1.5px solid ${T.border}`, background:T.card, color:T.navy, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>Limpar filtro</button></p>
        )}
        {groups.map((g0, gi) => {
          const nq = minNorm(qMembros);
          const g = nq ? { ...g0, list: g0.list.filter(m => minNorm(m.name).includes(nq) || minNorm(m.position).includes(nq)) } : g0;
          if (g.list.length === 0) return null;
          const unav = g.list.filter(m => m.unavailable).length;
          return (
            <React.Fragment key={g.role}>
              <p style={{ margin:gi===0?"0 0 8px":"16px 0 8px", fontSize:11, fontWeight:700, color:g.color, textTransform:"uppercase", letterSpacing:0.5, display:"flex", alignItems:"center", gap:5 }}>
                {g.role==="admin" ? <ShieldIcon size={11} color={g.color} /> : <PersonIcon size={11} color={g.color} />} {g.title} ({g.list.length}){unav>0 && ` · ${unav} ${unav===1?"indisponível":"indisponíveis"}`}
              </p>
              <MinList dataId={`gerir-${g.role}`} itens={g.list} vis={5} forcarTodos={!!nq} resetKey={team.id} renderItem={m => <React.Fragment key={m.id}>{Row({ m })}</React.Fragment>} />
            </React.Fragment>
          );
        })}

        {/* Fine Types Management */}
        <MinSec titulo="Tipos de multa" n={fineTypes.filter(x=>x.teamId===team.id).length} resetKey={team.id} dataId="gerir-tipos">
        {ftWarn && !RO.on && <LoadWarn id="tipos-multa" onRetry={()=>{ setFtWarn(false); setFtTick(t=>t+1); }}>Não foi possível atualizar os tipos de multa. A lista pode estar desatualizada.</LoadWarn>}
        <FineTypesManager team={team} fineTypes={fineTypes} onAdded={ft => setFineTypes(p=>[...p, aFineType(ft)])} onDeleted={id => setFineTypes(p=>p.filter(x=>x.id!==id))} onUpdated={(id, data) => setFineTypes(p=>p.map(x=>x.id===id?{...x,...(typeof data==="object"?data:{emoji:data})}:x))} token={token} />
        </MinSec>

        {/* Arquivo de lesões e ausências — só admin (a política da tabela só deixa admins ler e escrever) */}
        {canMarkUnavailable && <>
          <MinSec titulo="Arquivo de lesões e ausências" n={(absences || []).length} resetKey={team.id} dataId="gerir-arquivo">
            <AbsenceArchive team={team} absences={absences} onUpdate={absHandlers.update} onClose={absHandlers.close} onDelete={absHandlers.del} />
          </MinSec>
        </>}

        {/* Danger zone — só o criador (política DELETE: created_by = auth.uid()) */}
        {isCreator && <div style={{ marginTop:32, padding:"16px", background:"#FFF5F5", borderRadius:14, border:"1px solid #FFD0D0" }}>
          <p style={{ margin:"0 0 4px", fontWeight:700, fontSize:14, color:T.brand }}>⚠️ Zona de perigo</p>
          <p style={{ margin:"0 0 12px", fontSize:13, color:T.sub }}>Apagar a equipa remove todos os dados permanentemente.</p>
          <button onClick={()=>setShowDelete(true)} style={{ width:"100%", padding:"13px", borderRadius:12, border:`1.5px solid ${T.brand}`, background:"transparent", color:T.brand, fontWeight:700, cursor:"pointer", fontFamily:"inherit", fontSize:15 }}>
            🗑️ Apagar equipa
          </button>
        </div>}
      </div>

      {showDelete && isCreator && <DeleteTeamModal team={team} token={token} onDelete={onDeleteTeam} onClose={()=>setShowDelete(false)} />}

      {/* Confirm remove dialog */}
      {confirmRemove && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.6)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:300, padding:20 }}>
          <div style={{ background:T.card, borderRadius:20, padding:"24px", width:"100%", maxWidth:360 }}>
            <p style={{ fontSize:36, textAlign:"center", margin:"0 0 10px" }}>⚠️</p>
            <p style={{ fontWeight:800, fontSize:18, textAlign:"center", margin:"0 0 8px" }}>Remover {confirmRemove.name}?</p>
            <p style={{ color:T.sub, fontSize:14, textAlign:"center", margin:"0 0 24px" }}>Este {roleWord(team.sport, false, true)} perderá o acesso à equipa. Podes adicioná-lo novamente com um novo convite. As multas e o dinheiro dele ficam registados na equipa.</p>
            {removeErr && <p style={{ margin:"-12px 0 16px", fontSize:13, fontWeight:600, color:T.brand, textAlign:"center" }}>{removeErr}</p>}
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={closeRemove} disabled={removeBusy} style={{ flex:1, padding:"13px", borderRadius:12, border:`1.5px solid ${T.border}`, background:"transparent", fontWeight:700, cursor:"pointer", fontFamily:"inherit", fontSize:15 }}>Cancelar</button>
              <button onClick={doRemove} disabled={removeBusy} style={{ flex:1, padding:"13px", borderRadius:12, border:"none", background:T.brand, color:"#fff", fontWeight:800, cursor:removeBusy?"default":"pointer", opacity:removeBusy?0.6:1, fontFamily:"inherit", fontSize:15 }}>{removeBusy?"A remover…":"Remover"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit member modal */}
      {editingMember && (
        <EditMemberModal
          member={editingMember} team={team}
          onSave={(id, data) => { onEditMember(id, data); setEditingMember(null); }}
          onClose={() => setEditingMember(null)}
        />
      )}
    </div>
  );
};

const MemberDetailScreen = ({ member, team, fines, onBack, onTogglePaid, onDeleteFine, isAdmin, absences, absHandlers, readOnly, trainings }) => {
  const money = useMoney();
  const [ptab, setPtab] = useState("multas");
  const [adding, setAdding] = useState(false);
  const showHist = isAdmin && !!absHandlers; // histórico de lesões/ausências: só o admin da equipa; nunca no modo leitura (dados de saúde)
  const mine = (absences || []).filter(a => a.memberId === member.id);
  const pf = fines.filter(f=>f.teamId===team.id&&f.memberId===member.id).sort(byDayDesc);
  const unpaid = pf.filter(f=>!f.paid).reduce((s,f)=>s+f.amount,0);
  const paid = pf.filter(f=>f.paid).reduce((s,f)=>s+f.amount,0);
  const golosEpoca = golosEpocaMembro(trainings || [], team.id, member.id); // golos da época atual (mesma época da classificação)
  return (
    <div style={{ background:T.bg, minHeight:"100vh" }}>
      <div style={{ background:`linear-gradient(135deg, ${team.color}, ${team.color}bb)`, padding:"16px 16px 24px", color:"#fff", textAlign:"center" }}>
        <div style={{ display:"flex", alignItems:"center", marginBottom:20 }}>
          <button onClick={onBack} style={{ minHeight:44, background:"rgba(255,255,255,0.2)", border:"none", color:"#fff", borderRadius:10, padding:"6px 12px", fontSize:14, cursor:"pointer", fontWeight:600, fontFamily:"inherit" }}>← Voltar</button>
        </div>
        <Avatar initials={member.initials} color="rgba(255,255,255,0.2)" size={64} photo={member.avatarUrl} name={member.name} />
        <h2 style={{ margin:"12px 0 2px", fontSize:24, fontWeight:800 }}>{member.name}</h2>
        <p style={{ margin:0, opacity:0.7, fontSize:14 }}>{`${member.position ? member.position + " · " : ""}${member.role==="admin"?"Admin":roleWord(team.sport)}`}</p>
        {member.phone && <p style={{ margin:"4px 0 0", opacity:0.6, fontSize:13 }}>📱 {member.phone}</p>}
        {member.birthday && <p style={{ margin:"2px 0 0", opacity:0.6, fontSize:13 }}>🎂 {fmtDate(member.birthday)}</p>}
        {golosEpoca > 0 && <p data-golos-epoca style={{ margin:"4px 0 0", opacity:0.85, fontSize:13, fontWeight:700 }}>⚽ {plural(golosEpoca, "golo", "golos")} nesta época</p>}
        <div style={{ display:"flex", justifyContent:"center", gap:28, marginTop:18 }}>
          <div><p style={{ margin:0, fontSize:24, fontWeight:900, color:"#FFD6D6" }}>{money(unpaid)}</p><p style={{ margin:0, fontSize:11, opacity:0.7 }}>POR PAGAR</p></div>
          <div style={{ width:1, background:"rgba(255,255,255,0.2)" }} />
          <div><p style={{ margin:0, fontSize:24, fontWeight:900 }}>{money(paid)}</p><p style={{ margin:0, fontSize:11, opacity:0.7 }}>PAGO</p></div>
        </div>
      </div>
      <div style={{ padding:"16px 16px 100px" }}>
        {member.unavailable && <div style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:12, padding:"10px 12px", marginBottom:14, fontSize:13, color:T.sub }}>{member.unavailableEmoji||"🤕"} {unavailText(member)}</div>}
        {showHist && (
          <div role="tablist" style={{ display:"flex", gap:8, marginBottom:6 }}>
            {[["multas","Multas"],["historico","Histórico"]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={ptab===k} onClick={()=>setPtab(k)} style={{ flex:1, padding:"9px", borderRadius:10, border:`1.5px solid ${ptab===k?team.color:T.border}`, background:ptab===k?`${team.color}15`:"transparent", color:ptab===k?team.color:T.sub, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>{l}</button>
            ))}
          </div>
        )}
        {showHist && ptab==="historico" && (
          <div data-testid="member-history">
            <Sec label="Histórico de lesões e ausências" />
            {absences === null
              ? <p style={{ color:T.brand, fontSize:13 }}>Não foi possível carregar o histórico. Puxa para atualizar.</p>
              : <>
                  <p style={{ margin:"0 0 10px", fontSize:12, color:T.sub }}>{plural(mine.length, "registo", "registos")} · {plural(mine.filter(a=>a.kind==="lesao").length, "lesão", "lesões")} · {plural(mine.filter(a=>a.kind==="ausencia").length, "ausência", "ausências")}</p>
                  <AbsenceCards records={mine} color={team.color} readOnly={readOnly} onUpdate={absHandlers && absHandlers.update} onClose={absHandlers && absHandlers.close} onDelete={absHandlers && absHandlers.del} emptyText="Sem lesões nem ausências registadas" />
                  {!readOnly && (!member.unavailable
                    ? <button onClick={()=>setAdding(true)} style={{ width:"100%", padding:"11px", borderRadius:10, border:`1.5px dashed ${T.border}`, background:"transparent", color:T.sub, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>+ Adicionar registo passado</button>
                    : <p style={{ fontSize:12, color:T.sub, textAlign:"center" }}>Para adicionar um registo passado, fecha primeiro a indisponibilidade atual.</p>)}
                  {adding && <AbsenceForm title="Registo passado" initial={{ kind:"lesao", emoji:"🤕", note:"", start:todayLocal(), end:todayLocal() }} withEnd color={team.color} onSave={v => absHandlers.addPast(member.id, v)} onClose={()=>setAdding(false)} />}
                </>}
          </div>
        )}
        {(!showHist || ptab==="multas") && <>
        <Sec label="Histórico de multas" />
        {pf.length===0 && <p style={{ textAlign:"center", color:T.sub, padding:32 }}>Sem multas 🎉</p>}
        <MinList dataId="multas-membro" itens={pf} vis={5} resetKey={member.id} placeholder="Pesquisar multa…" filtrar={(f, q) => minNorm(f.reason).includes(q)}
          chips={[{ id:"pagas", label:"Pagas", test:f => !!f.paid }, { id:"porpagar", label:"Por pagar", test:f => !f.paid }]}
          renderItem={f => (
          <div key={f.id} style={{ background:T.card, borderRadius:14, padding:"13px 14px", marginBottom:8, display:"flex", alignItems:"center", gap:12, borderLeft:`3px solid ${f.paid?T.green:T.brand}` }}>
            <FineIcon icon={f.emoji} size={24} />
            <div style={{ flex:1 }}>
              <p style={{ margin:0, fontSize:14, fontWeight:600 }}>{f.reason}</p>
              <p style={{ margin:0, fontSize:12, color:T.sub }}>{fmtDay(f.date)}</p>
            </div>
            <div style={{ textAlign:"right" }}>
              <p style={{ margin:0, fontWeight:800, fontSize:16, color:f.paid?T.green:T.brand }}>{money(f.amount)}</p>
              {isAdmin && (
                <button onClick={() => onTogglePaid(f.id)} style={{ marginTop:4, padding:"3px 8px", borderRadius:7, border:`1.5px solid ${f.paid?T.green:T.brand}`, background:"transparent", color:f.paid?T.green:T.brand, fontSize:11, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>
                  {f.paid?"✓":"Pagar"}
                </button>
              )}
              {isAdmin && onDeleteFine && (
                <button onClick={() => { if(window.confirm("Apagar esta multa?")) onDeleteFine(f.id); }} style={{ display:"block", marginTop:4, padding:"3px 8px", borderRadius:7, border:"1.5px solid #666", background:"transparent", color:"#888", fontSize:11, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>🗑️</button>
              )}
            </div>
          </div>
        )} />
        </>}
      </div>
    </div>
  );
};

// ── LOGIN ─────────────────────────────────────────────────────
// Último email usado neste aparelho (só localStorage; nada no código). Falhas (modo privado, armazenamento bloqueado) ficam em silêncio.
const LAST_EMAIL_KEY = "multeam.ultimoEmail";
const lastEmailGet = () => { try { const v = window.localStorage.getItem(LAST_EMAIL_KEY); return (typeof v === "string" && v.length <= 254 && v.includes("@")) ? v : ""; } catch(e) { return ""; } };
const lastEmailSet = (v) => { try { const e = String(v || "").trim(); if (e && e.length <= 254 && e.includes("@")) window.localStorage.setItem(LAST_EMAIL_KEY, e); } catch(e) {} };
const lastEmailClear = () => { try { window.localStorage.removeItem(LAST_EMAIL_KEY); } catch(e) {} };
const LoginScreen = ({ onLogin }) => {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("••••••••");
  const inp = { width:"100%", padding:"14px 16px", borderRadius:14, border:"none", background:"rgba(255,255,255,0.12)", color:"#fff", fontSize:16, marginBottom:12, boxSizing:"border-box", outline:"none", fontFamily:"inherit" };
  return (
    <div style={{ minHeight:"100vh", background:`linear-gradient(160deg, ${T.navy} 0%, #0a1628 100%)`, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:28 }}>
      <div style={{ marginBottom:44, textAlign:"center" }}>
        <div style={{ width:80, height:80, borderRadius:22, background:T.brand, display:"flex", alignItems:"center", justifyContent:"center", fontSize:38, margin:"0 auto 18px", boxShadow:`0 8px 32px ${T.brand}66` }}>🟥</div>
        <h1 style={{ color:"#fff", fontSize:34, fontWeight:900, margin:0, letterSpacing:-1.5 }}>Multeam</h1>
        <p style={{ color:"rgba(255,255,255,0.45)", margin:"5px 0 0", fontSize:14, letterSpacing:0.3 }}>Equipas · Multas · Treinos e jogos</p>
      </div>
      <div style={{ width:"100%", maxWidth:340 }}>
        <input style={inp} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" />
        <input style={inp} type="password" value={pass} onChange={e=>setPass(e.target.value)} placeholder="Password" />
        <button onClick={onLogin} style={{ width:"100%", padding:16, borderRadius:14, border:"none", background:T.brand, color:"#fff", fontSize:17, fontWeight:800, cursor:"pointer", marginTop:4, boxShadow:`0 6px 24px ${T.brand}55`, fontFamily:"inherit" }}>Entrar</button>
        <p style={{ textAlign:"center", color:"rgba(255,255,255,0.35)", fontSize:13, marginTop:16 }}>Não tens conta? Pede ao teu admin.</p>
      </div>
    </div>
  );
};

// ── MAIN ──────────────────────────────────────────────────────
// ── RESET PASSWORD SCREEN ─────────────────────────────────────
const ResetPasswordScreen = ({ accessToken, onDone }) => {
  const [pass, setPass] = useState(""); const [pass2, setPass2] = useState("");
  const [showPass, setShowPass] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(false); const [loading, setLoading] = useState(false);
  const inp = { width:"100%", padding:"14px 16px", borderRadius:14, border:"none", background:"rgba(255,255,255,0.12)", color:"#fff", fontSize:16, marginBottom:12, boxSizing:"border-box", outline:"none", fontFamily:"inherit" };
  const save = async () => {
    if (pass.length < 6) return setErr("Mínimo 6 caracteres");
    if (pass !== pass2) return setErr("As passwords não coincidem");
    setLoading(true); setErr("");
    try { await api.updatePassword(pass, accessToken); setDone(true); setTimeout(onDone, 2500); }
    catch(e) { setErr(errPt(e)); }
    setLoading(false);
  };
  return (
    <div style={{ minHeight:"100vh", background:`linear-gradient(160deg, #1D3557 0%, #0a1628 100%)`, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:28 }}>
      <div style={{ marginBottom:28, textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:12 }}>🔑</div>
        <h2 style={{ color:"#fff", fontSize:26, fontWeight:900, margin:0 }}>Nova password</h2>
        <p style={{ color:"rgba(255,255,255,0.45)", margin:"6px 0 0", fontSize:14 }}>Define a tua nova password</p>
      </div>
      {done ? <div style={{ background:"rgba(45,198,83,0.2)", borderRadius:14, padding:"16px 20px", color:"#7fff9a", textAlign:"center", fontWeight:700 }}>✅ Password alterada! A redirecionar...</div> : (
        <div style={{ width:"100%", maxWidth:340 }}>
          <div style={{ position:"relative", marginBottom:12 }}>
            <input style={{ ...inp, marginBottom:0, paddingRight:50 }} type={showPass?"text":"password"} placeholder="Nova password" value={pass} onChange={e=>setPass(e.target.value)} />
            <button onClick={()=>setShowPass(p=>!p)} style={{ position:"absolute", right:14, top:"50%", transform:"translateY(-50%)", background:"none", border:"none", color:"rgba(255,255,255,0.5)", fontSize:20, cursor:"pointer", padding:4 }}>{showPass?"🙈":"👁️"}</button>
          </div>
          <input style={inp} type="password" placeholder="Confirmar password" value={pass2} onChange={e=>setPass2(e.target.value)} />
          {err && <div style={{ background:"rgba(230,57,70,0.2)", borderRadius:10, padding:"10px 14px", marginBottom:12, color:"#FFB3B8", fontSize:13 }}>{err}</div>}
          <button disabled={loading||!pass||!pass2} onClick={save} style={{ width:"100%", padding:16, borderRadius:14, border:"none", background:loading?"#666":"#E63946", color:"#fff", fontSize:17, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>
            {loading?"A guardar...":"💾 Guardar password"}
          </button>
        </div>
      )}
    </div>
  );
};

// ── AUTH SCREEN ───────────────────────────────────────────────
const AuthScreen = ({ onLogin, onRegister, error, loading, appStatus }) => {
  const [mode, setMode] = useState("login");
  const [lembrado, setLembrado] = useState(() => lastEmailGet());
  const [email, setEmail] = useState(() => lastEmailGet()); const [pass, setPass] = useState(""); const [name, setName] = useState("");
  const [showPass, setShowPass] = useState(false);
  const inp = { width:"100%", padding:"14px 16px", borderRadius:14, border:"none", background:"rgba(255,255,255,0.12)", color:"#fff", fontSize:16, marginBottom:12, boxSizing:"border-box", outline:"none", fontFamily:"inherit" };
  return (
    <div style={{ minHeight:"100vh", background:`linear-gradient(160deg, ${T.navy} 0%, #0a1628 100%)`, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"68px 28px 28px", position:"relative" }}>
      <a href="/sobre/" target="_blank" rel="noopener" style={{ position:"absolute", top:"calc(env(safe-area-inset-top, 0px) + 12px)", right:14, display:"flex", alignItems:"center", justifyContent:"center", gap:6, minHeight:44, padding:"0 16px", borderRadius:22, border:"1.5px solid rgba(255,255,255,0.6)", background:"rgba(255,255,255,0.12)", color:"#fff", fontSize:14, fontWeight:700, textDecoration:"none", fontFamily:"inherit" }}>ⓘ Sobre a app</a>
      <div style={{ width:"100%", maxWidth:360 }}><StatusBanner status={appStatus} where="login" /></div>
      <div style={{ marginBottom:36, textAlign:"center" }}>
        <div style={{ width:80, height:80, borderRadius:22, margin:"0 auto 18px", background:"#12121f", display:"flex", alignItems:"center", justifyContent:"center", boxShadow:"0 8px 32px rgba(230,57,70,0.5)", position:"relative", overflow:"visible" }}>
          <svg width="60" height="72" viewBox="0 0 60 72" style={{ position:"absolute" }}>
            <rect x="18" y="4" width="36" height="48" rx="5" fill="#FFCC00" transform="rotate(12 36 28)"/>
            <rect x="6" y="6" width="36" height="48" rx="5" fill="#E63946"/>
          </svg>
        </div>
        <h1 style={{ color:"#fff", fontSize:34, fontWeight:900, margin:0, letterSpacing:-1.5 }}>Multeam</h1>
        <p style={{ color:"rgba(255,255,255,0.75)", margin:"8px auto 0", fontSize:15, lineHeight:1.35, maxWidth:280 }}>Multas, presenças e caixa da equipa. Grátis.</p>
      </div>
      <div style={{ width:"100%", maxWidth:340 }}>
        <div style={{ display:"flex", background:"rgba(255,255,255,0.1)", borderRadius:14, padding:4, marginBottom:20 }}>
          {[["login","Entrar"],["register","Criar conta"]].map(([m,l])=>(
            <button key={m} onClick={()=>setMode(m)} style={{ flex:1, padding:"10px", minHeight:44, borderRadius:10, border:"none", background:mode===m?"#fff":"transparent", color:mode===m?T.navy:"rgba(255,255,255,0.6)", fontWeight:700, cursor:"pointer", fontSize:14, fontFamily:"inherit" }}>{l}</button>
          ))}
        </div>
        {mode==="register" && <input style={inp} placeholder="Nome completo" value={name} onChange={e=>setName(e.target.value)} />}
        <input style={inp} type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} />
        {mode==="login" && lembrado && <button type="button" data-esquecer-email onClick={()=>{ lastEmailClear(); setLembrado(""); setEmail(""); }} style={{ display:"block", margin:"-6px 0 8px auto", minHeight:44, padding:"0 8px", background:"none", border:"none", color:"rgba(255,255,255,0.7)", fontSize:13, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit" }}>Esquecer o email neste aparelho</button>}
        <div style={{ position:"relative", marginBottom:12 }}>
          <input style={{ ...inp, marginBottom:0, paddingRight:50 }} type={showPass?"text":"password"} placeholder="Password" value={pass} onChange={e=>setPass(e.target.value)} />
          <button onClick={()=>setShowPass(p=>!p)} style={{ position:"absolute", right:14, top:"50%", transform:"translateY(-50%)", background:"none", border:"none", color:"rgba(255,255,255,0.55)", fontSize:20, cursor:"pointer", padding:4 }}>
            {showPass ? "🙈" : "👁️"}
          </button>
        </div>
        {error && <div style={{ background:"rgba(230,57,70,0.2)", borderRadius:10, padding:"10px 14px", marginBottom:12, color:"#FFB3B8", fontSize:13 }}>{error}</div>}
        <button disabled={loading} onClick={()=>mode==="login"?onLogin(email,pass):onRegister(email,pass,name)} style={{ width:"100%", padding:16, borderRadius:14, border:"none", background:loading?T.sub:T.brand, color:"#fff", fontSize:17, fontWeight:800, cursor:loading?"default":"pointer", fontFamily:"inherit", marginTop:4 }}>
          {loading?"A carregar...":(mode==="login"?"Entrar":"Criar conta")}
        </button>
        {mode==="login" && <p onClick={async()=>{ if(!email){alert("Escreve o teu email primeiro");return;} await api.resetPassword(email); alert("Email de recuperação enviado para "+email);}} style={{ textAlign:"center", color:"rgba(255,255,255,0.7)", fontSize:13, marginTop:0, padding:"14px 0", cursor:"pointer", textDecoration:"underline" }}>Esqueceste a password?</p>}
        {mode==="login" && <p onClick={async()=>{ if(!email){alert("Mete o teu email primeiro");return;} await fetch(`${SB_URL}/auth/v1/recover`,{method:"POST",headers:{"apikey":SB_KEY,"Content-Type":"application/json"},body:JSON.stringify({email})}); alert("Email de recuperação enviado para "+email);}} style={{ textAlign:"center", color:"rgba(255,255,255,0.7)", fontSize:13, marginTop:0, padding:"14px 0", cursor:"pointer", textDecoration:"underline" }}>Esqueci a password</p>}
        <a href="/sobre/" target="_blank" rel="noopener" style={{ display:"flex", alignItems:"center", justifyContent:"center", width:"100%", boxSizing:"border-box", minHeight:44, marginTop:16, padding:"10px 16px", borderRadius:14, border:"1.5px solid rgba(255,255,255,0.85)", background:"transparent", color:"#fff", fontSize:15, fontWeight:700, textDecoration:"none", fontFamily:"inherit" }}>Como funciona a Multeam</a>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", flexWrap:"wrap", marginTop:8, color:"rgba(255,255,255,0.7)", fontSize:13 }}>
          <span>Precisas de ajuda?</span>
          <a href="mailto:support@multeam.ch?subject=Multeam%20-%20Login" style={{ display:"inline-flex", alignItems:"center", minHeight:44, padding:"0 8px", color:"rgba(255,255,255,0.85)", fontWeight:700, textDecoration:"underline", fontFamily:"inherit" }}>Contacto</a>
        </div>
      </div>
    </div>
  );
};

// ── SPINNER ───────────────────────────────────────────────────
const Spinner = ({ msg="A carregar..." }) => (
  <div style={{ minHeight:"100vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", background:T.bg, fontFamily:"system-ui" }}>
    <div style={{ width:40, height:40, border:`3px solid ${T.border}`, borderTop:`3px solid ${T.navy}`, borderRadius:20 }} className="spin" />
    <p style={{ marginTop:16, color:T.sub, fontSize:14 }}>{msg}</p>
    <style>{`@keyframes spin{to{transform:rotate(360deg)}} .spin{animation:spin 1s linear infinite}`}</style>
  </div>
);

// ── MAIN APP ──────────────────────────────────────────────────
// ── CARTÕES ───────────────────────────────────────────────────
const plur = (n, one, many) => `${n} ${n===1 ? one : many}`;

const KindPicker = ({ value, onChange }) => (
  <div style={{ display:"flex", gap:10, marginBottom:14 }}>
    {[["amarelo","🟨 Amarelo",T.yellow,"#1D1D1F"],["vermelho","🟥 Vermelho",T.brand,"#fff"]].map(([k,l,bg,fg])=>(
      <button key={k} onClick={()=>onChange(k)} style={{ flex:1, padding:"16px 8px", borderRadius:14, border:value===k?`3px solid ${T.navy}`:`2px solid ${T.border}`, background:value===k?bg:T.inputBg, color:value===k?fg:T.sub, fontSize:16, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>{l}</button>
    ))}
  </div>
);

const AddCardModal = ({ team, members, cards, onAdd, onClose }) => {
  const tm = sortMembers(members.filter(m => m.teamId===team.id));
  const [mid, setMid] = useState("");
  const [kind, setKind] = useState("amarelo");
  const [date, setDate] = useState(todayLocal());
  const [opponent, setOpponent] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const sel = tm.find(m => String(m.id)===String(mid));
  const y = mid ? cardCount(cards, team.id, mid).yellows : 0;
  const after = y + 1;
  const consequence = !sel ? null
    : kind==="vermelho" ? { t:"Cartão vermelho. O castigo é dado pela associação.", color:T.brand, strong:false }
    : after>=5 ? { t:"Fica SUSPENSO por 1 jogo.", color:"#B00020", strong:true }
    : after===4 ? { t:"Fica com 4 amarelos — a 1 da suspensão.", color:T.brand, strong:true }
    : { t:`Fica com ${plur(after,"amarelo","amarelos")}.`, color:T.sub, strong:false };
  const save = async () => {
    if (!mid || !date || saving) return;
    setSaving(true); setErr("");
    try { await onAdd({ teamId:team.id, memberId:mid, kind, date, opponent:opponent.trim(), note:note.trim() }); onClose(); }
    catch(e) { setErr(errPt(e)); setSaving(false); }
  };
  return (
    <Sheet onClose={onClose} title="Lançar cartão">
      {sel && (
        <div style={{ display:"flex", alignItems:"center", gap:12, background:`${T.navy}12`, border:`2px solid ${T.navy}`, borderRadius:14, padding:"10px 12px", marginBottom:14 }}>
          <Avatar initials={sel.initials} photo={sel.avatarUrl} color={team.color} size={44} name={sel.name} />
          <div>
            <p style={{ margin:0, fontSize:11, fontWeight:700, color:T.sub, textTransform:"uppercase", letterSpacing:0.5 }}>Cartão para</p>
            <p style={{ margin:0, fontSize:17, fontWeight:900 }}>{sel.name}</p>
          </div>
        </div>
      )}
      <FL>{sel ? `Mudar ${roleWord(team.sport, false, true)}` : roleWord(team.sport)}</FL>
      <div style={{ maxHeight:200, overflowY:"auto", marginBottom:14, border:`1.5px solid ${T.border}`, borderRadius:12 }}>
        {tm.map(m => (
          <div key={m.id} onClick={()=>setMid(m.id)} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 12px", cursor:"pointer", background:String(mid)===String(m.id)?`${T.navy}18`:"transparent", borderBottom:`1px solid ${T.border}` }}>
            <Avatar initials={m.initials} photo={m.avatarUrl} color={team.color} size={32} name={m.name} />
            <span style={{ flex:1, fontWeight:String(mid)===String(m.id)?800:600, fontSize:14 }}>{m.name}</span>
            {String(mid)===String(m.id) && <span style={{ color:T.navy, fontWeight:800 }}>✓</span>}
          </div>
        ))}
      </div>
      <FL>Tipo</FL>
      <KindPicker value={kind} onChange={setKind} />
      {consequence && (
        <p style={{ margin:"0 0 14px", padding:consequence.strong?"10px 12px":0, borderRadius:10, background:consequence.strong?consequence.color:"transparent", color:consequence.strong?"#fff":consequence.color, fontWeight:consequence.strong?800:600, fontSize:14 }}>{consequence.t}</p>
      )}
      <FL>Data do jogo</FL>
      <FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Adversário (opcional)</FL>
      <FI value={opponent} onChange={e=>setOpponent(e.target.value)} placeholder="Ex: Os Vizinhos FC" />
      <FL>Nota (opcional)</FL>
      <FI value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex: protestos" />
      {err && <p style={{ color:T.brand, fontSize:13, margin:"0 0 8px" }}>{err}</p>}
      <PrimaryBtn onClick={save} disabled={!mid || !date || saving}>{saving ? "A guardar..." : `Lançar ${kind}`}</PrimaryBtn>
    </Sheet>
  );
};

const EditCardModal = ({ card, onSave, onClose }) => {
  const [kind, setKind] = useState(card.kind);
  const [date, setDate] = useState(card.date || todayLocal());
  const [opponent, setOpponent] = useState(card.opponent);
  const [note, setNote] = useState(card.note);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!date || saving) return;
    setSaving(true);
    const done = await onSave(card.id, { kind, date, opponent:opponent.trim(), note:note.trim() });
    if (done !== false) onClose(); // só fecha com a escrita confirmada
    else setSaving(false);
  };
  return (
    <Sheet onClose={onClose} title="Editar cartão">
      <FL>Tipo</FL>
      <KindPicker value={kind} onChange={setKind} />
      <FL>Data do jogo</FL>
      <FI type="date" value={date} onChange={e=>setDate(e.target.value)} />
      <FL>Adversário (opcional)</FL>
      <FI value={opponent} onChange={e=>setOpponent(e.target.value)} />
      <FL>Nota (opcional)</FL>
      <FI value={note} onChange={e=>setNote(e.target.value)} />
      <PrimaryBtn onClick={save} disabled={!date || saving}>{saving ? "A guardar..." : "Guardar"}</PrimaryBtn>
    </Sheet>
  );
};

// Frase do estado de um jogador (nunca um número sozinho)
const cardSegments = r => {
  const hasConsumed = r.yellowsTotal > r.yellows;
  const segs = [];
  if (r.yellows >= 5) {
    segs.push({ t:"SUSPENDE 1 JOGO", color:"#B00020", bold:true });
  } else if (r.yellows === 4) {
    segs.push({ t:`4 amarelos${hasConsumed?" em vigor":""} · falta 1 para suspensão`, color:T.brand, bold:true });
  } else if (r.yellows > 0) {
    segs.push({ t:`${plur(r.yellows,"amarelo","amarelos")}${hasConsumed?" em vigor":""}`, color:T.text });
  } else if (hasConsumed) {
    segs.push({ t:"Sem amarelos em vigor", color:T.sub });
  } else if (r.reds === 0) {
    segs.push({ t:"Sem cartões", color:"#B0B0B8" });
  }
  if (hasConsumed) segs.push({ t:`${r.yellowsTotal} esta época`, color:T.sub });
  if (r.reds > 0) segs.push({ t:plur(r.reds,"vermelho","vermelhos"), color:T.brand, bold:true });
  return segs;
};

// Bloco recolhido dos cartões já cumpridos (estado local; fecha ao fechar a linha do jogador)
const CompletedCards = ({ count, children }) => {
  const [show, setShow] = useState(false);
  return (
    <div style={{ marginTop:8, borderTop:`1px dashed ${T.border}` }}>
      <button onClick={()=>setShow(v=>!v)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", background:"transparent", border:"none", cursor:"pointer", padding:"10px 0 6px", fontFamily:"inherit" }}>
        <span style={{ fontSize:13, fontWeight:800, color:T.sub }}>Já cumpridos ({count})</span>
        <span style={{ fontSize:12, color:T.sub }}>{show?"▾":"▸"}</span>
      </button>
      {show && (
        <>
          <p style={{ margin:"0 0 4px", fontSize:11, fontWeight:700, color:T.sub }}>Contam para a época, não para a suspensão.</p>
          {children}
        </>
      )}
    </div>
  );
};

const CardsTab = ({ team, cards, members, canManage, readOnly, onAddCard, onEditCard, onDeleteCard, onServeSuspension }) => {
  const [open, setOpen] = useState(null);
  const [showNone, setShowNone] = useState(false);
  const [showRisk, setShowRisk] = useState(false); // "em risco": 3 à vista e "Ver todos (N)"
  useEffect(() => { setOpen(null); setShowNone(false); setShowRisk(false); }, [team.id]);
  const rows = members.filter(m => m.teamId===team.id).map(m => ({ m, ...cardCount(cards, team.id, m.id) }))
    .sort((a,b) => b.yellows - a.yellows || a.m.name.localeCompare(b.m.name, "pt"));
  const risk = rows.filter(r => r.yellows >= 4);
  const withCards = rows.filter(r => r.all.length > 0);
  const noCards = rows.filter(r => r.all.length === 0);

  const confirmDelete = (r, c) => {
    const nome = r.m.name;
    let efeito;
    if (c.kind==="vermelho") efeito = `Os vermelhos descem para ${r.reds-1}.`;
    else if (c.consumed) efeito = `Já estava cumprido: o contador em vigor não muda, mas desce para ${r.yellowsTotal-1} esta época.`;
    else efeito = `O contador desce para ${r.yellows-1}.`;
    if (window.confirm(`Apagar este ${c.kind} de ${nome}? ${efeito}`)) onDeleteCard(c.id);
  };

  const renderRow = r => {
    const st = cardStatus(r.yellows);
    const isOpen = open===r.m.id;
    const segs = cardSegments(r);
    const active = r.all.filter(c => !c.consumed).sort((a,b) => (b.date||'').localeCompare(a.date||'') || (b.id-a.id));
    const done = r.all.filter(c => c.consumed).sort((a,b) => (b.date||'').localeCompare(a.date||'') || (b.id-a.id));
    const histRow = c => (
      <div key={c.id} style={{ display:"flex", alignItems:"center", gap:8, padding:"7px 0", opacity:c.consumed?0.5:1, color:c.consumed?"#888":T.text }}>
        <span style={{ fontSize:20, filter:c.consumed?"grayscale(1)":"none" }}>{c.kind==="amarelo"?"🟨":"🟥"}</span>
        <div style={{ flex:1, minWidth:0 }}>
          <p style={{ margin:0, fontSize:13, fontWeight:700 }}>{fmtDate(c.date)}{c.opponent ? ` · vs ${c.opponent}` : ""}</p>
          {c.note && <p style={{ margin:0, fontSize:12, color:T.sub }}>{c.note}</p>}
        </div>
        {canManage && <button onClick={()=>onEditCard(c)} style={{ padding:"3px 7px", borderRadius:7, border:`1.5px solid ${T.sub}`, background:"transparent", fontSize:12, cursor:"pointer" }}>✏️</button>}
        {canManage && <button onClick={()=>confirmDelete(r, c)} style={{ padding:"3px 7px", borderRadius:7, border:"1.5px solid #888", background:"transparent", fontSize:12, cursor:"pointer" }}>🗑️</button>}
      </div>
    );
    return (
      <div key={r.m.id} style={{ background:T.card, borderRadius:14, marginBottom:8, overflow:"hidden", borderLeft:`4px solid ${st?st.color:T.border}` }}>
        <div className="mt-hover" onClick={()=>setOpen(isOpen?null:r.m.id)} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 12px", cursor:"pointer" }}>
          <Avatar initials={r.m.initials} photo={r.m.avatarUrl} color={team.color} size={38} name={r.m.name} />
          <div style={{ flex:1, minWidth:0 }}>
            <p style={{ margin:"0 0 3px", fontWeight:800, fontSize:14, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{r.m.name}</p>
            <p style={{ margin:0, fontSize:13, lineHeight:1.4 }}>
              {segs.map((s,i) => <span key={i} style={{ color:s.color, fontWeight:s.bold?800:500 }}>{i>0 && <span style={{ color:T.sub, fontWeight:500 }}> · </span>}{s.t}</span>)}
            </p>
          </div>
          <span style={{ color:T.sub, fontSize:12 }}>{isOpen?"▼":"▶"}</span>
        </div>
        {r.yellows>=5 && canManage && (
          <div style={{ padding:"0 12px 10px" }}>
            <button onClick={()=>{ if(window.confirm(`${r.m.name} já cumpriu o jogo de castigo? O contador volta a 0. Os 5 amarelos continuam no histórico, marcados como cumpridos.`)) onServeSuspension(r.m.id); }} style={{ width:"100%", padding:"10px", borderRadius:10, border:"none", background:"#B00020", color:"#fff", fontWeight:800, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>Já cumpriu o castigo</button>
          </div>
        )}
        {isOpen && (
          <div style={{ borderTop:`1px solid ${T.border}`, padding:"8px 12px 10px" }}>
            {r.all.length===0 && <p style={{ margin:"6px 0", fontSize:13, color:T.sub }}>Sem cartões.</p>}
            {active.map(histRow)}
            {done.length>0 && <CompletedCards count={done.length}>{done.map(histRow)}</CompletedCards>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ padding:"14px 16px 100px" }}>
      <h3 style={{ margin:"0 0 2px", fontSize:20, fontWeight:900 }}>Cartões</h3>
      <p style={{ margin:"0 0 14px", fontSize:12, color:T.sub }}>5 amarelos = 1 jogo de castigo. Os castigos são dados pela associação.</p>
      {risk.length>0 && (
        <div style={{ background:"#B00020", borderRadius:16, padding:"14px", marginBottom:16, color:"#fff" }}>
          <p style={{ margin:"0 0 10px", fontSize:13, fontWeight:900, letterSpacing:1 }}>🚨 EM RISCO</p>
          {(showRisk ? risk : risk.slice(0, 3)).map(r => (
            <div key={r.m.id} style={{ display:"flex", alignItems:"center", gap:10, background:"rgba(255,255,255,0.15)", borderRadius:12, padding:"8px 10px", marginBottom:6 }}>
              <Avatar initials={r.m.initials} photo={r.m.avatarUrl} color={T.navy} size={36} name={r.m.name} />
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ margin:0, fontWeight:800, fontSize:14 }}>{r.m.name}</p>
                <p style={{ margin:0, fontSize:12, opacity:0.95 }}>{r.yellows>=5 ? "Suspende 1 jogo" : "A 1 amarelo da suspensão"}</p>
              </div>
            </div>
          ))}
          {risk.length > 3 && (
            <button type="button" data-risco-mais aria-expanded={showRisk} onClick={() => setShowRisk(v => !v)} style={{ width:"100%", minHeight:44, marginTop:2, background:"rgba(255,255,255,0.18)", border:"1.5px solid rgba(255,255,255,0.6)", borderRadius:12, color:"#fff", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>{showRisk ? "Mostrar menos" : `Ver todos (${risk.length})`}</button>
          )}
        </div>
      )}
      {canManage && <button onClick={onAddCard} style={{ width:"100%", minHeight:44, padding:"12px", borderRadius:14, border:"none", background:T.navy, color:"#fff", fontSize:16, fontWeight:800, cursor:"pointer", fontFamily:"inherit", marginBottom:14 }}>+ Lançar cartão</button>}
      {rows.length===0 && <p style={{ textAlign:"center", color:T.sub }}>Sem {roleWord(team.sport, true, true)} na equipa.</p>}
      {withCards.map(renderRow)}
      {noCards.length>0 && (
        <>
          <button onClick={()=>setShowNone(v=>!v)} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", width:"100%", minHeight:44, background:"transparent", border:"none", cursor:"pointer", padding:"12px 0 8px", fontFamily:"inherit" }}>
            <span style={{ fontSize:13, fontWeight:800, color:T.sub }}>Sem cartões ({noCards.length})</span>
            <span style={{ fontSize:12, color:T.sub }}>{showNone?"▼":"▶"}</span>
          </button>
          {showNone && noCards.map(renderRow)}
        </>
      )}
      {!canManage && !readOnly && <p style={{ margin:"14px 0 0", fontSize:12, color:T.sub, textAlign:"center" }}>Só o admin pode lançar cartões.</p>}
    </div>
  );
};

const SessionSplash = () => (
  <div role="status" aria-live="polite" data-session-splash style={{ minHeight:"100vh", background:`linear-gradient(160deg, ${T.navy} 0%, #0a1628 100%)`, color:"#fff", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"0 28px", boxSizing:"border-box", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
    <p style={{ margin:"0 0 8px", fontSize:28, fontWeight:900, letterSpacing:-0.5 }}>Multeam</p>
    <p style={{ margin:0, fontSize:16, fontWeight:700, opacity:0.9 }}>A entrar…</p>
  </div>
);
const SessionOffline = ({ onRetry, onOther, busy }) => (
  <div data-session-offline style={{ minHeight:"100vh", background:`linear-gradient(160deg, ${T.navy} 0%, #0a1628 100%)`, color:"#fff", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"0 28px", boxSizing:"border-box", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", textAlign:"center" }}>
    <p style={{ margin:"0 0 8px", fontSize:28, fontWeight:900, letterSpacing:-0.5 }}>Sem ligação</p>
    <p style={{ margin:"0 0 22px", fontSize:15, lineHeight:1.4, maxWidth:320, opacity:0.92 }}>Não foi possível entrar agora. A tua sessão está guardada: tenta outra vez quando tiveres rede.</p>
    <button onClick={onRetry} disabled={busy} style={{ width:"100%", maxWidth:320, minHeight:48, borderRadius:14, border:"none", background:T.brand, color:"#fff", fontWeight:800, fontSize:16, cursor:"pointer", marginBottom:10, fontFamily:"inherit", opacity:busy?0.6:1 }}>{busy ? "A tentar…" : "Tentar novamente"}</button>
    <button onClick={onOther} style={{ width:"100%", maxWidth:320, minHeight:48, borderRadius:14, border:"2px solid rgba(255,255,255,0.7)", background:"transparent", color:"#fff", fontWeight:800, fontSize:15, cursor:"pointer", fontFamily:"inherit" }}>Entrar com outra conta</button>
  </div>
);

// ── Motivar: as visitas (abrir a app) também contam. Registo automático, no máximo 1 chamada por equipa e dia (data de Europe/Zurich), falha silenciosa.
// Só se envia o uuid da equipa. Não se chama em modo leitura. Se a rpc ainda não existir, a app continua normalmente (nada é mostrado nem bloqueado).
const motivarVisitaFeita = new Set();
const motivarDiaZurich = () => {
  try { const p = {}; new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Zurich", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; }); return `${p.year}-${p.month}-${p.day}`; }
  catch (e) { return new Date().toISOString().slice(0, 10); }
};
const motivarRegistarVisita = (teamId, token) => {
  try {
    if (!teamId || !token || RO.on) return;
    const dia = motivarDiaZurich();
    const chave = `${teamId}:${dia}`;
    if (motivarVisitaFeita.has(chave)) return;
    const lsKey = `mt_visita_${teamId}`;
    try { if (window.localStorage.getItem(lsKey) === dia) { motivarVisitaFeita.add(chave); return; } } catch (e) { /* sem armazenamento: só a memória */ }
    motivarVisitaFeita.add(chave); // uma só tentativa por equipa e dia nesta sessão (mesmo que falhe)
    Promise.resolve().then(() => rpcCall("motivar_registar_visita", { p_team_id: teamId }, token))
      .then(() => { try { window.localStorage.setItem(lsKey, dia); } catch (e) { /* ignora */ } })
      .catch(() => { /* silencioso: nunca bloqueia nem mostra erro */ });
  } catch (e) { /* nunca pode afetar a app */ }
};
export default function App() {
  // Detect tokens from email links (magic link or password recovery)
  const [recoveryToken] = useState(() => {
    const h = window.location.hash;
    if (!h.includes("type=recovery")) return null;
    const m = h.match(/access_token=([^&#&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  });
  // Auto-login from magic link
  const [magicToken] = useState(() => {
    const h = window.location.hash;
    if (!h.includes("access_token=")) return null;
    if (h.includes("type=recovery")) return null;
    const at = h.match(/access_token=([^&#&]+)/);
    const rt = h.match(/refresh_token=([^&#&]+)/);
    if (!at) return null;
    return { access: decodeURIComponent(at[1]), refresh: rt ? decodeURIComponent(rt[1]) : "" };
  });

  const [token, setToken]       = useState(null);
  const [myUserId, setMyUserId] = useState(null);
  const [profile, setProfile]   = useState(null);
  const [teams, setTeams]       = useState([]);
  const [members, setMembers]   = useState([]);
  const [fineTypes, setFineTypes] = useState([]);
  const [fines, setFines]       = useState([]);
  const [cards, setCards]       = useState([]);
  const [editingCard, setEditingCard] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [absences, setAbsences] = useState([]); // null = não foi possível carregar (só admins leem a tabela)
  const [presences, setPresences] = useState({});
  const [loadWarn, setLoadWarn] = useState([]); // nomes do que não carregou em loadTeam
  const loadSeq = React.useRef(0); // numeração dos carregamentos da equipa (resposta antiga não sobrepõe a nova)
  const [pushIssue, setPushIssue] = useState(null); // { code, detail } quando as notificações não ficaram ativas neste dispositivo
  const [teamId, setTeamId]     = useState(null);
  const [tab, setTab]           = useState("home");
  const [sub, setSub]           = useState(null);
  const [modal, setModal]       = useState(null);
  const [editingFine, setEditingFine] = useState(null);
  const [treinosModal, setTreinosModal] = useState(null);
  const [loading, setLoading]   = useState(false);
  const [appReady, setAppReady] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [adminView, setAdminView] = useState(false); // modo super admin: só em memória
  const [adminErr, setAdminErr] = useState(null);     // { msg, id } quando um pedido do modo falha
  const [adminStart, setAdminStart] = useState(null);   // separador com que o painel abre ("teams" ao voltar do modo leitura)
  const [adminTeamsCache, setAdminTeamsCache] = useState(null); // lista de equipas do painel (get_all_teams_admin), para voltar sem esperar
  const roHistoryRef = React.useRef(false);  // há uma entrada de histórico do modo leitura (só em memória; o URL não muda)
  const ignorePopRef = React.useRef(0);      // popstate provocados por nós (ao consumir a entrada) que devem ser ignorados
  const exitRoRef = React.useRef(null);      // última versão de exitAdminView, para o botão "atrás" do navegador

  const team = teams.find(t=>t.id===teamId);
  const freeSport = !!team && isFreeSport(team.sport); // desporto livre ("Outro"): posição em texto livre, só na equipa
  // modo leitura só existe para o super admin (profile.isAppAdmin); aí ninguém é admin da equipa aberta
  const roMode = adminView && !!profile?.isAppAdmin;
  const isAdmin = !roMode && (members.some(m=>m.teamId===teamId&&m.userId===myUserId&&m.role==="admin") || team?.createdBy===myUserId);
  const myRole = members.find(m=>m.teamId===teamId&&m.userId===myUserId)?.role||"player";
  const canManageTrainings = !roMode && (isAdmin || myRole==="treinador" || myRole==="diretor");

  // Load team data from DB
  // Membros de uma equipa que não é a ativa (só os membros + perfis; não muda a equipa ativa). Usado ao abrir "Gerir" noutra equipa.
  const loadMembersOf = async (tok, tid, sport) => {
    const mRaw = await api.get(`team_members?team_id=eq.${tid}&select=*`, tok);
    let profilesMap = {}, profFailed = false;
    try {
      const profs = await fetch(`${SB_URL}/rest/v1/rpc/get_team_profiles`, {
        method:'POST', headers:{'apikey':SB_KEY,'Authorization':`Bearer ${tok}`,'Content-Type':'application/json'},
        body: JSON.stringify({ p_team_id: tid })
      }).then(r=>{ if (!r.ok) { profFailed = true; return []; } return r.json(); }).catch(()=>{ profFailed = true; return []; });
      (Array.isArray(profs)?profs:[]).forEach(p => { profilesMap[p.id] = p; });
    } catch(e) { profFailed = true; }
    if (profFailed && Object.keys(profilesMap).length === 0) {
      try {
        const uids = mRaw.map(m=>m.user_id).filter(Boolean);
        if (uids.length > 0) {
          const profs = await api.get(`profiles?id=in.(${uids.join(',')})`, tok).catch(()=>[]);
          (Array.isArray(profs)?profs:[]).forEach(p => { profilesMap[p.id] = p; });
        }
      } catch(e) { /* sem perfis: ficam como "Utilizador" */ }
    }
    return (Array.isArray(mRaw) ? mRaw : []).map(m => aMember({ ...m, profiles: profilesMap[m.user_id] || null }, sport));
  };
  const loadTeam = async (tok, tid) => {
    const failedParts = []; // presenças/cartões/ausências que não carregaram (em vez de listas vazias em silêncio)
    const soft = (name, empty, perm) => e => { if (!(perm && /permission|policy|42501|not authorized|403/i.test(String(e && e.message)))) failedParts.push(name); return empty; };
    const [mRaw, ftData, fData, eData, tData, pData, cData, aData] = await Promise.all([
      api.get(`team_members?team_id=eq.${tid}&select=*`, tok),
      api.get(`fine_types?team_id=eq.${tid}&order=amount.asc`, tok),
      api.get(`fines?team_id=eq.${tid}&order=created_at.desc`, tok),
      api.get(`expenses?team_id=eq.${tid}&order=created_at.desc`, tok),
      api.get(`trainings?team_id=eq.${tid}&order=date.asc,time.asc`, tok),
      api.get(`presences?select=*,trainings!inner(team_id)&trainings.team_id=eq.${tid}`, tok).catch(soft('presenças', [])),
      api.get(`cards?team_id=eq.${tid}&order=match_date.desc,created_at.desc`, tok).catch(soft('cartões', [])),
      api.get(`member_absences?team_id=eq.${tid}&order=start_date.desc,created_at.desc`, tok).catch(soft('ausências', null, true)),
    ]);
    // Fetch profiles via SECURITY DEFINER RPC (bypasses RLS - todos os membros podem ver)
    let profilesMap = {};
    let profFailed = false;
    try {
      const profs = await fetch(`${SB_URL}/rest/v1/rpc/get_team_profiles`, {
        method:'POST', headers:{'apikey':SB_KEY,'Authorization':`Bearer ${tok}`,'Content-Type':'application/json'},
        body: JSON.stringify({ p_team_id: tid })
      }).then(r=>{ if (!r.ok) { profFailed = true; return []; } return r.json(); }).catch(()=>{ profFailed = true; return []; });
      (Array.isArray(profs)?profs:[]).forEach(p => { profilesMap[p.id] = p; });
    } catch(e) { profFailed = true; console.warn('get_team_profiles failed:', e); }
    // Reserva: leitura direta de profiles, só quando a rpc falhou (pode falhar por RLS)
    if (profFailed && Object.keys(profilesMap).length === 0) {
      try {
        const uids = mRaw.map(m=>m.user_id).filter(Boolean);
        if (uids.length > 0) {
          const profs = await api.get(`profiles?id=in.(${uids.join(',')})`, tok).catch(()=>[]);
          (Array.isArray(profs)?profs:[]).forEach(p => { profilesMap[p.id] = p; });
        }
      } catch(e) { /* reserva também falhou: o aviso abaixo já cobre */ }
    }
    if (profFailed && mRaw.some(m => m.user_id)) failedParts.push('perfis');
    // Merge profiles into members
    const mData = mRaw.map(m => ({ ...m, profiles: profilesMap[m.user_id] || null }));
    // Build presences map {trainingId: {memberId: status}} (recorrentes: só a ocorrência de hoje/próxima)
    const presMap = presenceView(pData, tData.map(aTraining));
    return { members:mData.map(aMember), fineTypes:ftData.map(aFineType), fines:fData.map(aFine), expenses:eData.map(aExpense), trainings:tData.map(aTraining), presences:presMap, absences:Array.isArray(aData)?aData.map(aAbsence):null, cards:(Array.isArray(cData)?cData:[]).map(aCard), warn:failedParts };
  };

  // Modo super admin: UM pedido (rpc get_team_as_admin) convertido com os mesmos adaptadores do loadTeam
  const roErrPt = e => {
    const m = String(e && e.message ? e.message : "");
    if (/not authorized|permission denied|42501|Sem permissão|403/i.test(m)) return "Sem permissão";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sem ligação à internet";
    if (/JWT|expired/i.test(m)) return "A sessão expirou: volta a entrar";
    if (/resposta inválida/i.test(m)) return "Resposta inválida do servidor";
    return errPt(e, "erro desconhecido");
  };
  const loadTeamAdmin = async (tok, tid) => {
    const raw = await rpcCall('get_team_as_admin', { p_team_id: tid }, tok);
    const r = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
    const bad = () => new Error("resposta inválida");
    if (!r || typeof r !== "object" || Array.isArray(r)) throw bad();
    if (!r.team || typeof r.team !== "object" || String(r.team.id) !== String(tid)) throw bad();
    // essenciais (sem eles os ecrãs enganavam): membros, multas, caixa, treinos; os outros assumem lista vazia
    const lst = (k, essential) => { const v = r[k]; if (v == null) { if (essential) throw bad(); return []; } if (!Array.isArray(v)) throw bad(); return v; };
    const mRaw = lst("members", true), fData = lst("fines", true), eData = lst("expenses", true), tData = lst("trainings", true);
    const ftData = lst("fine_types"), pData = lst("presences"), cData = lst("cards"), aData = lst("absences"), profs = lst("profiles");
    const profilesMap = {}; profs.forEach(p => { if (p && p.id != null) profilesMap[p.id] = p; });
    const presMap = presenceView(pData, tData.map(aTraining));
    return { team:aTeam(r.team), members:mRaw.map(m => semSaude(aMember({ ...m, profiles: semDadosPrivados(profilesMap[m.user_id]) || null }, r.team.sport))), fineTypes:ftData.map(aFineType), fines:fData.map(aFine), expenses:eData.map(aExpense), trainings:tData.map(aTraining), presences:presMap, absences:[] /* histórico de lesões/ausências: nunca no modo leitura (aData não é usado) */, cards:cData.map(aCard) };
  };
  const applyAdminData = td => {
    setTeams(p => p.some(x => x.id === td.team.id) ? p.map(x => x.id === td.team.id ? td.team : x) : [...p, td.team]);
    setMembers(td.members); setFineTypes(td.fineTypes); setFines(td.fines); setCards(td.cards);
    setExpenses(td.expenses); setTrainings(td.trainings); setPresences(td.presences); setAbsences(td.absences);
  };
  const loadAdmin = async id => {
    setLoading(true); setAdminErr(null);
    try { applyAdminData(await loadTeamAdmin(token, id)); }
    catch(e) { setAdminErr({ msg: roErrPt(e), id }); }
    setLoading(false);
  };
  // entrada: botão "Abrir equipa" do painel de super admin (list = resposta de get_all_teams_admin)
  const openAdminTeam = async (id, list) => {
    if (!profile?.isAppAdmin || !token) return;
    RO.on = true;
    setAdminTeamsCache(Array.isArray(list) ? list : null);
    // o botão "atrás" do telemóvel/navegador passa a ser "Voltar às equipas" (entrada sem mudar o URL)
    try { window.history.pushState({ multeamRO:true }, "", window.location.href); roHistoryRef.current = true; } catch(e) {}
    setAdminView(true); setSub(null); setModal(null); setTab("home");
    setTeams((Array.isArray(list) ? list : []).filter(t => t && t.id != null).map(aTeam));
    setTeamId(id);
    await loadAdmin(id);
  };
  // saída: volta ao painel e recarrega as equipas e os dados normais do utilizador
  // exitAdminView({ toTeams:true }) abre o painel na aba Equipas (Voltar às equipas); sem argumento = Sair (abre o painel como antes)
  const exitAdminView = async opts => {
    const toTeams = !!(opts && opts.toTeams);
    RO.on = false;
    if (roHistoryRef.current) {
      roHistoryRef.current = false;
      if (!(opts && opts.fromPop)) { ignorePopRef.current++; try { window.history.back(); } catch(e) { ignorePopRef.current--; } } // consome a entrada de histórico do modo
    }
    setAdminStart(toTeams ? "teams" : null);
    setAdminView(false); setAdminErr(null); setSub(null); setModal(null);
    setTeams([]); setMembers([]); setFineTypes([]); setFines([]); setCards([]); setExpenses([]); setTrainings([]); setPresences({}); setAbsences([]); setTeamId(null);
    setTab("appadmin");
    const ok = await initApp(token, myUserId);
    setTab("appadmin"); // o initApp pode ter posto o separador Geral (super admin sem equipas)
    if (ok === false) showToast("Não foi possível recarregar as tuas equipas", T.brand);
  };
  exitRoRef.current = exitAdminView;
  // botão "atrás" do telemóvel/navegador no modo leitura = Voltar às equipas (em vez de sair da app)
  useEffect(() => {
    const onPop = () => {
      if (LB.guard > 0) { LB.guard--; return; }          // popstate provocado por nós ao fechar a foto
      if (LB.n > 0) return;                              // foto ampliada aberta: o "atrás" só a fecha
      if (ignorePopRef.current > 0) { ignorePopRef.current--; return; }
      if (!roHistoryRef.current) return;
      roHistoryRef.current = false;
      if (exitRoRef.current) exitRoRef.current({ toTeams:true, fromPop:true });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Init app after login
  const initApp = async (tok, uid) => {
    setLoading(true);
    try {
      // Load profile (trigger creates it on signup, but add fallback)
      // O próprio perfil vem da rpc get_my_profile; se falhar ou vier vazia, lê-se profiles diretamente (reserva) para nunca bloquear a entrada
      let p = null;
      try { const mine = await rpcCall('get_my_profile', {}, tok); p = Array.isArray(mine) ? mine[0] : (mine && mine.id ? mine : null); }
      catch(e) { console.warn('get_my_profile failed:', e && e.message); }
      if (!p) { const profData = await api.get(`profiles?id=eq.${uid}`, tok); p = profData[0]; }

      // Fallback: create profile if doesn't exist yet
      if (!p) {
        try {
          const created = await api.post('profiles', { id: uid, name: 'Utilizador' }, tok);
          p = Array.isArray(created) ? created[0] : created;
        } catch(e) { console.warn('Profile creation fallback failed:', e); }
        if (!p) showToast("⚠️ Não foi possível carregar o teu perfil. Recarrega a app.", T.brand);
      }

      if (p) setProfile({ id:p.id, name:p.name||'', initials:mk(p.name||'U'), position:p.position||'', phone:p.phone||'', birthday:p.birthday||'', email:'', isAppAdmin: p.is_admin===true, avatarUrl: p.avatar_url||null });

      // Load teams via RPC (bypasses RLS, handles member + creator)
      // Carregar equipas via query direta (evita dependência do RPC get_my_teams)
      const membershipsR = await fetch(`${SB_URL}/rest/v1/team_members?user_id=eq.${uid}&select=team_id`, {
        headers:{'apikey':SB_KEY,'Authorization':`Bearer ${tok}`}
      });
      let adapted = [];
      if (!membershipsR.ok) throw new Error("Não foi possível carregar as tuas equipas.");
      if (membershipsR.ok) {
        const memberships = await membershipsR.json();
        const teamIds = (Array.isArray(memberships) ? memberships : []).map(m => m.team_id).filter(Boolean);
        if (teamIds.length > 0) {
          const teamsR = await fetch(`${SB_URL}/rest/v1/teams?id=in.(${teamIds.join(',')})&order=created_at.asc`, {
            headers:{'apikey':SB_KEY,'Authorization':`Bearer ${tok}`}
          });
          if (!teamsR.ok) throw new Error("Não foi possível carregar as tuas equipas.");
          if (teamsR.ok) {
            const teamsJson = await teamsR.json();
            adapted = (Array.isArray(teamsJson) ? teamsJson : []).map(aTeam);
          }
        }
      }
      setTeams(adapted);

      // isAppAdmin já é conhecido aqui (p.is_admin, lido acima): o super admin sem equipas não fica preso no ecrã "Sem equipas ainda"
      if (!adapted.length) { if (p && p.is_admin === true) setTab("geral"); setAppReady(true); setLoading(false); return true; }

      const first = adapted[0].id;
      setTeamId(first);
      const mySeq = ++loadSeq.current;
      const td = await loadTeam(tok, first);
      if (mySeq === loadSeq.current) {
        setMembers(td.members); setFineTypes(td.fineTypes);
        setFines(td.fines); setCards(td.cards); setExpenses(td.expenses);
        setTrainings(td.trainings); setPresences(td.presences); setAbsences(td.absences);
        setLoadWarn(td.warn || []);
      }
      setAppReady(true);
      return true;
    } catch(e) { setAuthError(`Erro: ${errPt(e)}`); return false; }
    finally { setLoading(false); }
  };

  // Switch team
  const switchTeam = async id => {
    setTeamId(id); setTab("home");
    if (roMode) { await loadAdmin(id); return; }
    setLoading(true);
    const my = ++loadSeq.current; // trocar de equipa durante um carregamento: só a resposta mais recente conta
    try {
      const td = await loadTeam(token, id);
      if (my === loadSeq.current) {
        setMembers(td.members); setFineTypes(td.fineTypes);
        setFines(td.fines); setCards(td.cards); setExpenses(td.expenses);
        setTrainings(td.trainings); setPresences(td.presences); setAbsences(td.absences);
        setLoadWarn(td.warn || []);
      }
    } catch(e) { console.error(e); if (my === loadSeq.current) showToast(`⚠️ Não foi possível carregar a equipa: ${errPt(e, "erro")}`, T.brand); }
    if (my === loadSeq.current) setLoading(false);
  };

  // Pull-to-refresh
  const refresh = useCallback(async (opts) => {
    loadStatus();
    const notify = !!(opts && opts.notify); // só o botão ↺ avisa "Atualizado ✓" (o puxar-para-atualizar tem a sua própria indicação)
    if (refreshing || !token || !teamId) return;
    setRefreshing(true);
    if (roMode) {
      try { applyAdminData(await loadTeamAdmin(token, teamId)); if (notify) showToast("Atualizado ✓", T.green); }
      catch(e) { showToast(`Não foi possível atualizar: ${roErrPt(e)}`, T.brand); }
      setRefreshing(false);
      return;
    }
    const my = ++loadSeq.current;
    try {
      const td = await loadTeam(token, teamId);
      if (my === loadSeq.current) {
        setMembers(td.members); setFineTypes(td.fineTypes);
        setFines(td.fines); setCards(td.cards); setExpenses(td.expenses);
        setTrainings(td.trainings); setPresences(td.presences); setAbsences(td.absences);
        setLoadWarn(td.warn || []);
        if (notify) showToast("Atualizado ✓", T.green);
      }
    } catch(e) { console.error(e); if (my === loadSeq.current) showToast(`Não foi possível atualizar: ${errPt(e, "erro")}`, T.brand); }
    setRefreshing(false);
  }, [token, teamId, refreshing, roMode]);
  // visita para o Motivar: só como membro normal (não em modo leitura nem a ver uma equipa onde não é membro)
  useEffect(() => {
    if (!token || !teamId || roMode || !myUserId) return;
    if (!members.some(m => String(m.teamId) === String(teamId) && m.userId === myUserId)) return;
    motivarRegistarVisita(teamId, token);
  }, [token, teamId, roMode, myUserId, members]);
  useEffect(() => { window.__multeamRefresh = refresh; }, [refresh]);
  // área de toque mínima de 44 px: o botão não muda de tamanho nem de aspeto, só a zona que responde ao toque (não nos botões vizinhos uns dos outros, para não sobrepor zonas)
  useEffect(() => {
    if (document.getElementById("multeam-hit-area")) return;
    const st = document.createElement("style");
    st.id = "multeam-hit-area";
    st.textContent = "button:not(:has(+ button)):not(button + button) { position: relative; } button:not(:has(+ button)):not(button + button)::after { content: ''; position: absolute; top: 50%; left: 50%; width: max(100%, 44px); height: max(100%, 44px); transform: translate(-50%, -50%); }";
    document.head.appendChild(st);
  }, []);
  // Scroll por cima dos cartões: o index.html põe overscroll-behavior:none em todos os elementos e os cartões têm overflow:hidden
  // (também são "contentores de scroll"); em alguns telemóveis o arrasto que começa num cartão deixava de rolar o ecrã.
  // Dentro do #root volta ao valor normal; o #root, o html e o body mantêm o "none" (sem efeito elástico).
  useEffect(() => {
    if (document.getElementById("multeam-scroll-fix")) return;
    const st = document.createElement("style");
    st.id = "multeam-scroll-fix";
    st.textContent = "#root * { overscroll-behavior: auto; }";
    document.head.appendChild(st);
  }, []);

  // Auth
  const handleLogin = async (email, pass) => {
    setLoading(true); setAuthError(null);
    try {
      const d = await api.signIn(email, pass);
      const tok = d.access_token || d.session?.access_token;
      const uid = d.user?.id;
      if (!tok || !uid) throw new Error(d.error_description || d.msg || 'Email ou password incorretos');
      const ss = sessFromAuth(d); if (ss) sessWrite(ss); // sessão persistente
      lastEmailSet(email); // lembra o último email neste aparelho
      setToken(tok); setMyUserId(uid); await initApp(tok, uid);
    } catch(e) { setAuthError(errPt(e)); setLoading(false); }
  };

  const handleRegister = async (email, pass, name) => {
    setLoading(true); setAuthError(null);
    try {
      const d = await api.signUp(email, pass, name);
      const tok = d.access_token || d.session?.access_token;
      const uid = d.user?.id;
      if (tok && uid) {
        // Update profile with the provided name
        let nameFailed = false;
        try { needRows(await api.patch(`profiles?id=eq.${uid}`, { name, initials: mk(name) }, tok)); } catch(e) { nameFailed = true; console.warn('profile name update failed:', e); }
        const ss = sessFromAuth(d); if (ss) sessWrite(ss); // sessão persistente
        setToken(tok); setMyUserId(uid); await initApp(tok, uid);
        if (nameFailed) showToast("⚠️ Conta criada, mas o teu nome não ficou guardado. Edita-o em Geral.", T.brand);
      } else if (uid) {
        try {
          const d2 = await api.signIn(email, pass);
          const tok2 = d2.access_token || d2.session?.access_token;
          if (tok2) { const ss = sessFromAuth(d2); if (ss) sessWrite(ss); setToken(tok2); setMyUserId(d2.user.id); await initApp(tok2, d2.user.id); }
          else setAuthError("Conta criada! Toca em 'Entrar' para aceder.");
        } catch { setAuthError("Conta criada! Toca em 'Entrar' para aceder."); }
      } else {
        setAuthError("Erro ao criar conta. Tenta novamente.");
      }
    } catch(e) { setAuthError(errPt(e)); }
    setLoading(false);
  };

  const handleLogout = (opts) => { RO.on = false; sessClear(); if (!(opts && opts.local)) sessServerLogout(token); roHistoryRef.current = false; setAdminView(false); setAdminErr(null); setToken(null); setMyUserId(null); setProfile(null); setTeams([]); setMembers([]); setFineTypes([]); setFines([]); setCards([]); setExpenses([]); setTrainings([]); setPresences({}); setAbsences([]); setTeamId(null); setAppReady(false); setTab("home"); };

  // Data actions
  const addFine = async d => {
    const [f]=needRows(await api.post('fines',{team_id:d.teamId,member_id:d.memberId,amount:d.amount,reason:d.reason,emoji:d.emoji,paid:false,assigned_by:myUserId},token));
    setFines(p=>[aFine(f),...p]);
  };
  // Escritas verificadas: um UPDATE/DELETE bloqueado por RLS responde com sucesso sem alterar nada,
  // por isso só se atualiza o ecrã depois de confirmar o resultado; se falhar, toast vermelho.
  const writeFailed = (what, e) => showToast(`⚠️ Não foi possível ${what}: ${errPt(e, "erro")}`, T.brand);
  const updated = res => { if (!Array.isArray(res) || !res.length) throw new Error("sem permissão, ou o registo já não existe"); return res; };
  const confirmGone = async path => { const still = await api.get(path, token); if (still.length) throw new Error("sem permissão (o registo continua a existir)"); };
  const togglePaid = async id => {
    const f=fines.find(f=>f.id===id); if(!f)return;
    const paid = !f.paid;
    try {
      updated(await api.patch(`fines?id=eq.${id}`,{paid,paid_at:paid?new Date().toISOString():null},token));
      setFines(p=>p.map(x=>x.id===id?{...x,paid}:x));
    } catch(e){ writeFailed(paid ? "marcar a multa como paga" : "marcar a multa como por pagar", e); }
  };
  const delFine = async id => {
    try {
      await api.del(`fines?id=eq.${id}`,token);
      await confirmGone(`fines?id=eq.${id}&select=id`);
      setFines(p=>p.filter(f=>f.id!==id));
    } catch(e){ writeFailed("apagar a multa", e); }
  };
  const editFine = async (id, data) => {
    try {
      updated(await api.patch(`fines?id=eq.${id}`,{emoji:data.emoji,reason:data.reason,amount:data.amount},token));
      setFines(p=>p.map(f=>f.id===id?{...f,...data}:f));
    } catch(e){ writeFailed("guardar a multa", e); }
  };
  const addCard = async d => {
    const [c] = needRows(await api.post('cards', { team_id:d.teamId, member_id:d.memberId, kind:d.kind,
      match_date:d.date, opponent:d.opponent||null, note:d.note||null, consumed:false,
      created_by:myUserId }, token));
    setCards(p => [aCard(c), ...p]);
    return aCard(c);
  };
  // Escritas de cartões verificadas (UPDATE/DELETE bloqueado por RLS responde com sucesso sem alterar nada); toque repetido ignorado
  const editCard = (id, d) => guarded(`card:${id}`, async () => {
    try {
      needRows(await api.patch(`cards?id=eq.${id}`, { kind:d.kind, match_date:d.date, opponent:d.opponent||null, note:d.note||null }, token));
      setCards(p => p.map(c => c.id===id ? {...c, ...d} : c));
      return true;
    } catch(e){ writeFailed("guardar o cartão", e); return false; }
  });
  const delCard = id => guarded(`card:${id}`, async () => {
    try {
      await api.del(`cards?id=eq.${id}`, token);
      await confirmGone(`cards?id=eq.${id}&select=id`);
      setCards(p => p.filter(c=>c.id!==id));
      return true;
    } catch(e){ writeFailed("apagar o cartão", e); return false; }
  });
  // Castigo cumprido: marca os 5 amarelos mais antigos ainda em vigor
  const serveSuspension = memberId => guarded(`susp:${memberId}`, async () => {
    const ids = cards
      .filter(c => c.teamId===teamId && String(c.memberId)===String(memberId)
                   && c.kind==='amarelo' && !c.consumed)
      .sort((a,b) => (a.date||'').localeCompare(b.date||'') || String(a.id).localeCompare(String(b.id)))
      .slice(0,5).map(c=>c.id);
    if (ids.length < 5) return false;
    try {
      const done = needRows(await api.patch(`cards?id=in.(${ids.join(',')})`, { consumed:true }, token)).map(r => r.id);
      setCards(p => p.map(c => done.includes(c.id) ? {...c, consumed:true} : c));
      if (done.length < ids.length) throw new Error(`só ${done.length} de ${ids.length} cartões foram atualizados`);
      showToast(`Contador de ${members.find(m => String(m.id)===String(memberId))?.name || roleWord(team?.sport, false, true)} reposto a 0`, T.navy);
      return true;
    } catch(e){ writeFailed("repor o contador", e); return false; }
  });
  // Despesas: editar e apagar (só admin), com escritas verificadas; valor tem de ser > 0 (uma despesa negativa estragava o saldo)
  const editExpense = (id, d) => guarded(`exp:${id}`, async () => {
    try {
      const desc = String(d.description || "").trim(), amt = Number(d.amount);
      if (!desc) throw new Error("a descrição é obrigatória");
      if (!Number.isFinite(amt) || amt <= 0) throw new Error("o valor tem de ser maior que zero");
      const [e] = updated(await api.patch(`expenses?id=eq.${id}`, { description:desc, amount:amt }, token));
      setExpenses(p => p.map(x => x.id === id ? aExpense(e) : x));
      return true;
    } catch(e) { writeFailed("guardar a despesa", e); return false; }
  });
  const deleteExpense = id => guarded(`exp:${id}`, async () => {
    try {
      await api.del(`expenses?id=eq.${id}`, token);
      await confirmGone(`expenses?id=eq.${id}&select=id`);
      setExpenses(p => p.filter(x => x.id !== id));
      showToast("Despesa apagada", T.navy);
      return true;
    } catch(e) { writeFailed("apagar a despesa", e); return false; }
  });
  const addExpense = async d => {
    try {
      const [e]=updated(await api.post('expenses',{team_id:d.teamId,description:d.description,amount:d.amount,created_by:myUserId},token));
      setExpenses(p=>[aExpense(e),...p]);
    } catch(e){ writeFailed("registar a despesa", e); }
  };
  const logSession = async (recurring, date, currentPresences) => {
    const alreadyLogged = trainings.find(t => t.teamId===recurring.teamId && t.type==="treino" && t.date===date && placeKey(t.location)===placeKey(recurring.location) && t.time===recurring.time);
    if (alreadyLogged) { alert("Sessão já foi registada!"); return; }
    try {
      const newT = needRows(await api.post("trainings", { team_id:recurring.teamId, type:"treino", date, time:recurring.time, location:recurring.location, notes:recurring.notes||null, recurring:false, ...(recurring.tactic?{tactic:recurring.tactic}:{}), created_by:myUserId }, token))[0];
      setTrainings(p => [...p, aTraining(newT)]);
      const presArr = Object.entries(currentPresences||{}).filter(([,s])=>s);
      if (presArr.length > 0) {
        // cada presença só conta se a escrita devolver a linha; as que falharem ficam de fora e avisa-se
        const saved = await Promise.all(presArr.map(([mid, status]) =>
          api.upsert("presences", { training_id:newT.id, member_id:mid, status }, token).then(r => Array.isArray(r) && r.length > 0).catch(() => false)
        ));
        const okArr = presArr.filter((_, i) => saved[i]);
        setPresences(p => ({ ...p, [newT.id]: Object.fromEntries(okArr) }));
        if (okArr.length < presArr.length) {
          const names = presArr.filter((_, i) => !saved[i]).map(([mid]) => (members.find(x => String(x.id) === String(mid)) || {}).name || "membro");
          const shown = names.slice(0, 4).join(", ") + (names.length > 4 ? ` e mais ${names.length - 4}` : "");
          writeFailed("guardar todas as presenças da sessão", new Error(`${presArr.length - okArr.length} de ${presArr.length} não foram guardadas (${shown})`));
        }
      }
    } catch(e) { writeFailed("registar a sessão", e); }
  };
  const addTraining = async d => {
    const res = needRows(await api.post('trainings',{team_id:d.teamId,type:d.type,date:d.date||null,time:d.time||null,location:d.location,notes:d.notes,recurring:d.recurring||false,days:d.days||null,opponent:d.opponent||null,home_away:d.homeAway||null,squad:d.squad||null,...(d.tactic?{tactic:d.tactic}:{}),...(Number.isInteger(d.goalsFor)&&Number.isInteger(d.goalsAgainst)?{goals_for:d.goalsFor,goals_against:d.goalsAgainst}:{}),created_by:myUserId},token));
    const t = Array.isArray(res) ? res[0] : res;
    if(t) {
      setTrainings(p=>[...p,aTraining(t)]);
      // Send push notification to all team members
      const tm = members.filter(m => m.teamId === d.teamId);
      const isJogo = d.type === "jogo";
      const title = isJogo ? `⚽ Jogo marcado${d.opponent ? ` vs ${d.opponent}` : ""}` : "📅 Novo treino agendado";
      const body = `${d.date ? new Date(d.date+"T00:00:00").toLocaleDateString("pt-PT",{weekday:"short",day:"numeric",month:"short"}) : "Recorrente"} · ${d.time} · ${d.location||""}`;
      sendPushToTeam(d.teamId, tm, title, body).catch(()=>{});
    }
  };
  const delTraining = id => guarded(`tr:${id}`, async () => {
    try {
      await api.del(`trainings?id=eq.${id}`,token);
      await confirmGone(`trainings?id=eq.${id}&select=id`);
      setTrainings(p=>p.filter(t=>t.id!==id));
      return true;
    } catch(e){ writeFailed("apagar o treino", e); return false; }
  });
  const editTraining = (id, d) => guarded(`tr:${id}`, async () => {
    const patch = {};
    if(d.date      !== undefined) patch.date      = d.date||null;
    if(d.time      !== undefined) patch.time      = d.time||null;
    if(d.location  !== undefined) patch.location  = d.location;
    if(d.notes     !== undefined) patch.notes     = d.notes;
    if(d.days      !== undefined) patch.days      = d.days;
    if(d.opponent  !== undefined) patch.opponent  = d.opponent||null;
    if(d.homeAway  !== undefined) patch.home_away = d.homeAway;
    if(d.squad     !== undefined) patch.squad     = d.squad;
    if(d.tactic    !== undefined) patch.tactic    = d.tactic||null;
    if(d.goalsFor  !== undefined) patch.goals_for = d.goalsFor;
    if(d.goalsAgainst !== undefined) patch.goals_against = d.goalsAgainst;
    if(d.scorers   !== undefined) patch.scorers   = d.scorers;
    if(d.keepers   !== undefined) patch.keepers   = d.keepers;
    try {
      const t = needRows(await api.patch(`trainings?id=eq.${id}`,patch,token))[0];
      setTrainings(p=>p.map(x=>x.id===id?aTraining(t):x));
      return true;
    } catch(e){ writeFailed("guardar o treino", e); throw e; } // o modal mostra o erro e fica aberto
  });
  // "Registar sessão" de um recorrente: copia só as respostas da ocorrência dessa data (occurrence_date)
  const logSessionOcc = async (recurring, date, fallback) => {
    let map = {};
    try {
      const rows = await api.get(`presences?training_id=eq.${recurring.id}&occurrence_date=eq.${date}&select=member_id,status`, token);
      (Array.isArray(rows) ? rows : []).forEach(r => { if (r && r.member_id != null && r.status) map[r.member_id] = r.status; });
    } catch(e) { writeFailed("ler as presenças dessa data", e); return; }
    return logSession(recurring, date, map);
  };
  const setPresence = (tid,mid,status) => guarded(`pres:${tid}:${mid}`, async () => {
    try {
      const tr = trainings.find(x => x.id === tid);
      const occ = tr && tr.type === "recorrente" ? nextOccurrence(tr.days, tr.time, new Date()) : "";
      const par = `presences?training_id=eq.${tid}&member_id=eq.${mid}`;
      if(!status){
        if (occ) { // recorrente: apaga a resposta desta ocorrência e a linha antiga sem data (senão voltava a aparecer)
          await api.del(`${par}&occurrence_date=eq.${occ}`,token);
          await api.del(`${par}&occurrence_date=is.null`,token);
          await confirmGone(`${par}&occurrence_date=eq.${occ}&select=training_id`);
          await confirmGone(`${par}&occurrence_date=is.null&select=training_id`);
        } else {
          await api.del(par,token);
          await confirmGone(`${par}&select=training_id`);
        }
        setPresences(p=>{const t={...(p[tid]||{})};delete t[mid];return{...p,[tid]:t};});
      } else {
        // já tem resposta: muda-se com PATCH (o upsert sem on_conflict resolve pelo id e bateria na UNIQUE do par = 409); sem resposta, ou se o PATCH não encontrar a linha (apagada noutro telemóvel), grava-se como antes
        let mudou = false;
        const jaTem = !!(presences[tid] && presences[tid][mid]);
        if (occ) { // recorrente: a resposta é desta ocorrência; uma linha antiga sem data é adotada (ganha a data)
          if (jaTem) {
            let rows = await api.patch(`${par}&occurrence_date=eq.${occ}`, { status }, token);
            mudou = Array.isArray(rows) && rows.length > 0;
            if (!mudou) { rows = await api.patch(`${par}&occurrence_date=is.null`, { status, occurrence_date:occ }, token); mudou = Array.isArray(rows) && rows.length > 0; }
          }
          if (!mudou) needRows(await api.upsert('presences?on_conflict=training_id,member_id,occurrence_date',{training_id:tid,member_id:mid,status,occurrence_date:occ},token));
        } else {
          if (jaTem) {
            const rows = await api.patch(par, { status }, token);
            mudou = Array.isArray(rows) && rows.length > 0;
          }
          if (!mudou) needRows(await api.upsert('presences',{training_id:tid,member_id:mid,status},token));
        }
        setPresences(p=>({...p,[tid]:{...(p[tid]||{}),[mid]:status}}));
      }
      return true;
    } catch(e){ writeFailed("guardar a presença", e); return false; }
  });
  const addMember = async d => {
    if (!isAdmin) { writeFailed("adicionar o membro", new Error("só os administradores podem adicionar membros")); return false; }
    try {
      const r = await fetch(`${SB_URL}/rest/v1/rpc/add_member_to_team`,{
        method:'POST',
        headers:{'apikey':SB_KEY,'Authorization':`Bearer ${token}`,'Content-Type':'application/json'},
        body:JSON.stringify({p_team_id:d.teamId,p_name:d.name,p_position:d.position,p_phone:d.phone||'',p_birthday:d.birthday||null,p_role:d.role||'player'})
      });
      let j = null;
      try { j = await r.json(); } catch(e) { j = null; }
      if (!r.ok) throw new Error((j && j.message) || `Erro ${r.status}`);
      const m = Array.isArray(j) ? j[0] : j;
      if (!m || !m.id) throw new Error("sem permissão, ou resposta vazia");
      setMembers(p=>[...p,{id:m.id,teamId:d.teamId,userId:m.user_id,role:m.role,name:m.name,initials:mk(m.name),position:m.position||d.position,phone:m.phone||d.phone||'',birthday:d.birthday||''}]);
      return true;
    } catch(e){ writeFailed("adicionar o membro", e); return false; }
  };
  const leaveTeam = async (tid) => {
    const m = members.find(m=>m.teamId===tid&&m.userId===myUserId);
    if (!m) return;
    try {
      await api.del(`team_members?id=eq.${m.id}`, token);
      await confirmGone(`team_members?id=eq.${m.id}&select=id`);
      setTeams(p=>p.filter(t=>t.id!==tid));
      setMembers(p=>p.filter(m=>m.teamId!==tid));
      // Mudar para outra equipa se disponível
      const remaining = teams.filter(t=>t.id!==tid);
      if (remaining.length > 0) await switchTeam(remaining[0].id);
    } catch(e) { writeFailed("sair da equipa", e); }
  };
  const ROLE_LABEL = { admin:"administrador", treinador:"treinador", diretor:"diretor", player:"jogador" };
  const adminCount = teamId => members.filter(x => x.teamId === teamId && x.role === "admin").length;
  const toggleRole = async (id, newRole) => {
    const m=members.find(m=>m.id===id); if(!m) throw new Error("Membro não encontrado");
    const nr = newRole || (m.role==='admin'?'player':'admin');
    // a equipa nunca fica sem administrador
    if (m.role === "admin" && nr !== "admin" && adminCount(m.teamId) <= 1) throw new Error("A equipa tem de ter pelo menos um administrador.");
    const res = await api.patch(`team_members?id=eq.${id}`,{role:nr},token);
    // UPDATE bloqueado por RLS devolve sucesso sem alterar nada: só é sucesso se voltou uma linha
    if (!Array.isArray(res) || !res.length) throw new Error("Não foi possível alterar o papel (sem permissão?)");
    setMembers(p=>p.map(x=>x.id===id?{...x,role:nr}:x));
    showToast(`${m.name} agora é ${nr === "player" ? roleWord((teams || []).find(t => t && t.id === m.teamId)?.sport, false, true) : (ROLE_LABEL[nr] || nr)}`, T.navy);
  };
  const removeMember = async id => {
    const m = members.find(x => x.id === id);
    if (m && m.role === "admin" && adminCount(m.teamId) <= 1) throw new Error("A equipa tem de ter pelo menos um administrador.");
    await api.del(`team_members?id=eq.${id}`, token);
    // DELETE bloqueado por RLS devolve sucesso sem apagar nada: confirmar que a linha já não existe
    const still = await api.get(`team_members?id=eq.${id}&select=id`, token);
    if (still.length) throw new Error("Não foi possível remover (sem permissão?)");
    setMembers(p => p.filter(x => x.id !== id));
    // o trigger da base de dados fechou os registos abertos do jogador e o member_id passou a nulo: reler (não bloqueia)
    if (m) api.get(`member_absences?team_id=eq.${m.teamId}&order=start_date.desc,created_at.desc`, token).then(r => setAbsences(r.map(aAbsence))).catch(e => { console.warn('absences reload failed:', e); showToast("Membro removido, mas não foi possível atualizar o histórico de ausências. Puxa para atualizar.", T.brand); });
    showToast(`${m ? m.name : "Membro"} removido da equipa`, T.navy);
    // as multas dele ficam (member_id nulo + nome guardado): reler as multas da equipa em ecrã para mostrar "Nome (removido)" sem recarregar a página (não bloqueia)
    if (m) (async () => {
      try {
        if (String(m.teamId) !== String(teamId)) return; // só a equipa que está em ecrã
        const r = await api.get(`fines?team_id=eq.${m.teamId}&order=created_at.desc`, token);
        setFines(r.map(aFine));
      } catch (e) { console.warn('fines reload failed:', e); showToast("Membro removido, mas não foi possível atualizar as multas. Atualiza a página.", T.brand); }
    })();
  };
  // ── Lesões e ausências ──
  // Todas as escritas passam pelas funções absence_open/close/update/delete (atómicas, só admin); nunca PATCH direto a team_members.
  // Cada handler devolve true só depois de a resposta confirmar a escrita; se falhar, toast vermelho e o ecrã fica como estava.
  const absLock = React.useRef(new Set());
  const guarded = async (key, fn) => {
    if (absLock.current.has(key)) return false; // toque repetido enquanto a primeira escrita não terminou
    absLock.current.add(key);
    try { return await fn(); } finally { absLock.current.delete(key); }
  };
  const setMemberUnavail = (memberId, a) => setMembers(p => p.map(x => x.id !== memberId ? x : (a
    ? { ...x, unavailable:true, unavailableEmoji:a.emoji, unavailableNote:a.note, unavailableSince:a.start }
    : { ...x, unavailable:false, unavailableEmoji:'🤕', unavailableNote:'', unavailableSince:'' })));
  const absRow = (res) => { if (!res || !res.id) throw new Error("sem permissão, ou resposta vazia"); return aAbsence(res); };
  const needNote = v => { if (!v || !String(v.note || "").trim()) throw new Error("a nota é obrigatória"); };
  const absPut = a => setAbsences(p => Array.isArray(p) ? (p.some(x => x.id === a.id) ? p.map(x => x.id === a.id ? a : x) : [a, ...p]) : p);
  const callOpen = async (memberId, v) => absRow(await rpcCall('absence_open', { p_member_id:memberId, p_kind:v.kind, p_emoji:v.emoji, p_note:v.note.trim(), p_start:v.start }, token));
  const callClose = async (a, end) => absRow(await rpcCall('absence_close', { p_absence_id:a.id, p_end:(end && end >= a.start) ? end : a.start }, token));
  const absOpen = (memberId, v) => guarded(`m:${memberId}`, async () => {
    const m = members.find(x => x.id === memberId);
    try {
      needNote(v);
      const a = await callOpen(memberId, v);
      absPut(a); setMemberUnavail(memberId, a);
      showToast(`${m ? m.name : roleWord(team?.sport)} marcado como indisponível`, T.navy);
      return true;
    } catch(e) { writeFailed("guardar a lesão/ausência", e); return false; }
  });
  const absClose = a => guarded(`a:${a.id}`, async () => {
    try {
      const r = await callClose(a, todayLocal());
      absPut(r); if (r.memberId) setMemberUnavail(r.memberId, null);
      showToast(`${a.memberName}: ${ABS_KINDS[a.kind].one} fechada`, T.navy);
      return true;
    } catch(e) { writeFailed("fechar o registo", e); return false; }
  });
  const absUpdate = (a, v) => guarded(`a:${a.id}`, async () => {
    try {
      needNote(v);
      const r = absRow(await rpcCall('absence_update', { p_absence_id:a.id, p_kind:v.kind, p_emoji:v.emoji, p_note:v.note.trim(), p_start:v.start, p_end:a.end ? (v.end || a.end) : null }, token));
      absPut(r); if (!r.end && r.memberId) setMemberUnavail(r.memberId, r);
      return true;
    } catch(e) { writeFailed("guardar o registo", e); return false; }
  });
  const absDelete = a => guarded(`a:${a.id}`, async () => {
    try {
      const res = await rpcCall('absence_delete', { p_absence_id:a.id }, token);
      if (res !== a.id) throw new Error("sem permissão, ou o registo já não existe");
      setAbsences(p => Array.isArray(p) ? p.filter(x => x.id !== a.id) : p);
      if (!a.end && a.memberId) setMemberUnavail(a.memberId, null);
      showToast("Registo apagado", T.navy);
      return true;
    } catch(e) { writeFailed("apagar o registo", e); return false; }
  });
  // registo já terminado: abre e fecha (2 chamadas); se o fecho falhar, apaga o registo acabado de abrir para não deixar o jogador indisponível
  const absAddPast = (memberId, v) => guarded(`m:${memberId}`, async () => {
    let opened = null;
    try {
      needNote(v);
      if (!v.end || v.end < v.start) throw new Error("a data de fim não pode ser anterior ao início");
      opened = await callOpen(memberId, v);
      const closed = await callClose(opened, v.end);
      absPut(closed); setMemberUnavail(memberId, null);
      showToast("Registo adicionado", T.navy);
      return true;
    } catch(e) {
      if (opened) {
        try {
          const res = await rpcCall('absence_delete', { p_absence_id:opened.id }, token);
          if (res !== opened.id) throw new Error("não confirmado");
        } catch(e2) {
          // não deu para desfazer: mostrar o registo aberto tal como está na base de dados
          absPut(opened); setMemberUnavail(memberId, opened);
          writeFailed("adicionar o registo (ficou em curso, fecha-o ou apaga-o à mão)", e);
          return false;
        }
      }
      writeFailed("adicionar o registo", e); return false;
    }
  });
  // jogador já indisponível sem registo (antes desta funcionalidade): obriga a escrever a nota; só então cria o registo (e fecha, se foi desligado)
  const absLegacy = (m, v, closeAfter) => guarded(`m:${m.id}`, async () => {
    let opened = null;
    try {
      needNote(v);
      opened = (absences || []).find(x => x.memberId === m.id && !x.end) || await callOpen(m.id, { ...v, start: m.unavailableSince || v.start });
      absPut(opened); setMemberUnavail(m.id, opened);
      if (closeAfter) {
        const closed = await callClose(opened, todayLocal());
        absPut(closed); setMemberUnavail(m.id, null);
        showToast(`${m.name}: ${ABS_KINDS[closed.kind].one} fechada`, T.navy);
      }
      return true;
    } catch(e) { writeFailed(closeAfter && opened ? "fechar o registo (a nota ficou guardada, tenta fechar outra vez)" : "guardar o registo", e); return false; }
  });
  const absHandlers = { open:absOpen, close:absClose, update:absUpdate, del:absDelete, addPast:absAddPast, legacy:absLegacy };
  // Guardar o perfil de um membro (RPC update_team_member_profile): depois da RPC lê-se o que ficou gravado
  // (get_team_profiles + team_members.position) e o ecrã mostra o que a base de dados tem; se diferir do enviado, toast vermelho.
  const editMember = (id, data) => guarded(`mem:${id}`, async () => {
    const m = members.find(m => m.id === id);
    try {
      if (!m) throw new Error("membro não encontrado");
      await rpcCall('update_team_member_profile', {
        p_member_id: m.userId,
        p_team_id: m.teamId,
        p_name: data.name || '',
        p_phone: data.phone || '',
        p_birthday: data.birthday || null,
        p_position: data.position || '',
        p_avatar_url: data.avatarUrl !== undefined ? (data.avatarUrl || null) : undefined
      }, token);
      const profs = await rpcCall('get_team_profiles', { p_team_id: m.teamId }, token);
      const prof = (Array.isArray(profs) ? profs : []).find(x => x.id === m.userId);
      const tmr = await api.get(`team_members?id=eq.${id}&select=position`, token);
      if (!prof || !Array.isArray(tmr) || !tmr.length) throw new Error("não foi possível confirmar o que ficou gravado");
      const saved = { name: prof.name || '', phone: prof.phone || '', birthday: prof.birthday || '', position: tmr[0].position || '', avatarUrl: prof.avatar_url || null };
      const free = isFreeSport((teams || []).find(t => t && t.id === m.teamId)?.sport);
      setMembers(p => p.map(x => x.id === id ? { ...x, ...saved, position: free ? saved.position : (saved.position || x.position), initials: mk(saved.name || x.name) } : x));
      if (m.userId === myUserId) setProfile(p => free ? ({ ...p, ...saved, position: p.position }) : ({ ...p, ...saved }));
      const same = (a, b) => String(a == null ? "" : a).trim() === String(b == null ? "" : b).trim();
      const diff = [["nome", data.name, saved.name], ["telefone", data.phone, saved.phone], ["aniversário", data.birthday, saved.birthday], ["posição", data.position, saved.position]].filter(([, sent, got]) => !same(sent, got)).map(([n]) => n);
      if (diff.length) throw new Error(`a base de dados não guardou: ${diff.join(", ")}`);
      return true;
    } catch(e) { writeFailed("guardar o perfil do membro", e); return false; }
  });
  const [teamError, setTeamError] = useState(null);

  const createTeam = async d => {
    setTeamError(null);
    let criada = false; // depois de criada, os erros seguem o caminho de sempre (aviso); antes, sobem ao modal
    try {
      const nome = normTeamName(d.name);
      const issue = teamNameIssue(nome); if (issue) throw new Error(issue);
      await checkTeamName(nome, null, token); // nome livre? (ignora maiúsculas e espaços a mais)
      const tid = crypto.randomUUID();
      const invCode = Math.random().toString(36).substring(2,5).toUpperCase()+'-'+Math.random().toString(36).substring(2,6).toUpperCase();

      // 1. Inserir equipa
      await api.post('teams',{ id:tid, name:nome, emoji:d.emoji, color:d.color, season:d.season||'2025/26', country:d.country||'Portugal', sport:d.sport||'Futebol 11', currency:d.currency||'EUR', city:normPlace(d.city), postal:normPlace(d.postal), ...(normTactic(d.tactic) ? { tactic:normTactic(d.tactic) } : {}), created_by:myUserId, invite_code:invCode },token);

      criada = true;
      // 2. Usar RPC security definer para bypass RLS (insere membro + multas padrão)
      const sr = await fetch(`${SB_URL}/rest/v1/rpc/setup_new_team`,{
        method:'POST',
        headers:{'apikey':SB_KEY,'Authorization':`Bearer ${token}`,'Content-Type':'application/json'},
        body:JSON.stringify({p_team_id:tid,p_user_id:myUserId})
      });
      if(!sr.ok){ const se=await sr.json(); throw new Error(se.message||se.hint||'Erro ao configurar equipa'); }

      // 4. Ler equipa
      const tr = await api.get(`teams?id=eq.${tid}`,token);
      const newTeam = aTeam(tr[0] || { id:tid, name:d.name, emoji:d.emoji, color:d.color, season:d.season, invite_code:invCode });
      setTeams(p=>[...p, newTeam]);
      await switchTeam(tid);
    } catch(e){
      if (!criada) throw new Error(teamErrPt(e)); // o modal mostra o erro e não fecha (em todos os ecrãs)
      const msg = errPt(e); setTeamError(msg); showToast(`⚠️ ${msg}`, T.brand);
    }
  };
  const editTeam = async (id, patch) => {
    if (patch && patch.name !== undefined) { // renomear: mesmas regras de criar (a própria equipa fica de fora da verificação)
      const nome = normTeamName(patch.name);
      const issue = teamNameIssue(nome); if (issue) throw new Error(issue);
      patch = { ...patch, name:nome };
      await checkTeamName(nome, id, token);
    }
    let res;
    try { res = await api.patch(`teams?id=eq.${id}`, patch, token); }
    catch(e) { if (patch && patch.name !== undefined && isTeamNameDup(e)) throw new Error(TEAM_NAME_TAKEN); throw e; }
    if (!Array.isArray(res) || !res.length) throw new Error("Não foi possível guardar (sem permissão?)");
    setTeams(p=>p.map(t=>t.id===id?{ ...t, ...aTeam(res[0]) }:t));
  };
  const deleteTeam = async (teamId) => {
    // erros daqui sobem ao modal de confirmação
    await api.del(`teams?id=eq.${teamId}`, token);
    // DELETE bloqueado por RLS devolve sucesso sem apagar nada: confirmar que a equipa já não existe
    const still = await api.get(`teams?id=eq.${teamId}&select=id`, token);
    if (still.length) throw new Error("Não foi possível apagar (sem permissão?)");
    try {
      const remaining = teams.filter(t => t.id !== teamId);
      setTeams(remaining);
      setSub(null);
      setTab("home");
      if (remaining.length > 0) {
        await switchTeam(remaining[0].id);
      } else {
        setTeamId(null);
        setMembers([]); setFines([]); setFineTypes([]);
        setExpenses([]); setTrainings([]); setPresences({}); setAbsences([]);
      }
    } catch(e) { console.error('deleteTeam error:', e); }
  };
  // ── Assumir perfil (rpc do Supabase; a funcionalidade nunca bloqueia a entrada nem a app) ──
  const [myClaims, setMyClaims] = useState(null);
  const [claimCounts, setClaimCounts] = useState({});
  const [adminTeamIds, setAdminTeamIds] = useState(null); // equipas em que sou admin (criador ou papel admin), para o botão Gerir também nas que não são a ativa
  const [claimsWarn, setClaimsWarn] = useState(false); // não foi possível ver em que equipas és admin (emblema dos pedidos)
  const teamsRef = React.useRef(teams); teamsRef.current = teams;
  const handledApprovedRef = React.useRef(new Set());
  const claimsTotal = Object.values(claimCounts).reduce((a, n) => a + (Number(n) || 0), 0);
  // novos membros por ver (aviso ao admin): mesmo emblema dos pedidos de perfil; pede-se ao abrir a app e ao voltar a ela (nunca ao mudar de separador)
  const [joinLists, setJoinLists] = useState({}); // avisos de novos membros por equipa (só das equipas onde sou admin)
  const adminIdsRef = React.useRef(new Set()); const joinFnMissing = React.useRef(false);
  const joinCounts = {}; Object.keys(joinLists).forEach(k => { joinCounts[k] = joinNoticesUnseen(joinLists[k]); });
  const joinTotal = Object.values(joinCounts).reduce((a, n) => a + n, 0);
  const badgeCounts = (() => { const o = { ...claimCounts }; Object.keys(joinCounts).forEach(k => { o[k] = (Number(o[k]) || 0) + joinCounts[k]; }); return o; })();
  const refreshJoinNotices = async () => {
    if (!token || !myUserId || RO.on || joinFnMissing.current) return;
    const ids = [...adminIdsRef.current].filter(id => teamsRef.current.some(t => t.id === id));
    const novas = {};
    await Promise.all(ids.map(async id => {
      try { novas[id] = await lerAvisosEntrada(id, token); }
      catch(e) { if (/could not find the function|PGRST202|42883|does not exist|\b404\b/i.test(String(e && e.message))) { joinFnMissing.current = true; novas[id] = []; } } // sem a função na base de dados: em silêncio e sem repetir; outros erros: mantém o que já havia
    }));
    setJoinLists(prev => ({ ...prev, ...novas }));
  };
  const claimsFlight = React.useRef(false); const claimsAgain = React.useRef(false);
  const refreshClaims = async () => {
    if (!token || !myUserId || RO.on) return;
    // um só pedido de cada vez; se chegar outro pedido de atualização a meio, repete-se uma vez no fim
    if (claimsFlight.current) { claimsAgain.current = true; return; }
    claimsFlight.current = true;
    const warns = [];
    try {
    try {
      const mine = await rpcCall('my_claims', {}, token);
      const list = Array.isArray(mine) ? mine : [];
      setMyClaims(list);
      // aprovado e a equipa ainda não está na conta: recarregar as equipas do jogador
      const fresh = list.find(c => c.status === "aprovado" && !teamsRef.current.some(t => t.id === c.team_id) && !handledApprovedRef.current.has(c.id));
      if (fresh) { handledApprovedRef.current.add(fresh.id); await initApp(token, myUserId); showToast(`O admin aprovou: és o perfil ${fresh.member_name || ""}`.trim(), T.navy); }
    } catch(e) { console.warn("my_claims failed:", e && e.message); warns.push("Não foi possível carregar os teus pedidos de perfil."); }
    try {
      const ids = new Set(teamsRef.current.filter(t => t.createdBy === myUserId).map(t => t.id));
      try { const rows = await api.get(`team_members?user_id=eq.${myUserId}&role=eq.admin&select=team_id`, token); (Array.isArray(rows) ? rows : []).forEach(r => ids.add(r.team_id)); } catch(e) { console.warn("admin teams read failed:", e && e.message); warns.push("Não foi possível ver as equipas onde és administrador. Os pedidos de perfil podem não aparecer."); }
      setAdminTeamIds(new Set(ids)); adminIdsRef.current = new Set(ids);
      const counts = {}; let countFailed = false;
      await Promise.all([...ids].filter(id => teamsRef.current.some(t => t.id === id)).map(async id => {
        try { const r = await rpcCall('list_team_claims', { p_team_id:id }, token); claimNamesRemember(r, "member_name", "member_avatar"); counts[id] = (Array.isArray(r) ? r : []).filter(c => c.status === "pendente" && (!c.question || !!c.answer)).length; } catch(e) { console.warn("list_team_claims failed:", e && e.message); countFailed = true; }
      }));
      if (countFailed) warns.push("Não foi possível contar os pedidos de perfil pendentes.");
      setClaimCounts(counts);
    } catch(e) { console.warn("claim counts failed:", e && e.message); warns.push("Não foi possível contar os pedidos de perfil pendentes."); }
    setClaimsWarn(warns.length ? [...new Set(warns)].join(" ") : false);
    } finally {
      claimsFlight.current = false;
      if (claimsAgain.current) { claimsAgain.current = false; refreshClaims(); }
    }
  };
  useEffect(() => {
    if (!appReady || !token || !myUserId || RO.on) return;
    refreshClaims().then(() => refreshJoinNotices());
    const onVis = () => { if (document.visibilityState === "visible") refreshClaims().then(() => refreshJoinNotices()); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [appReady, token, myUserId, teams.length]);
  useEffect(() => { if (tab === "geral" && appReady && token && myUserId && !RO.on) refreshClaims(); }, [tab]);
  const listClaimable = async code => {
    // falha sobe ao modal, que avisa e deixa entrar na equipa na mesma
    try { const r = await rpcCall('list_claimable_members', { p_code:String(code || "").trim().toUpperCase() }, token); return Array.isArray(r) ? r : []; }
    catch(e) { console.warn("list_claimable_members failed:", e && e.message); throw e; }
  };
  const requestClaim = async (code, memberId, note) => {
    await rpcCall('request_claim', { p_code:String(code || "").trim().toUpperCase(), p_member_id:memberId, p_note:note ? note : null }, token);
    await refreshClaims();
  };
  const editClaimNote = async (id, note) => { await rpcCall('update_claim_note', { p_claim_id:id, p_note:note ? note : null }, token); await refreshClaims(); showToast("Mensagem atualizada", T.navy); };
  const answerClaim = async (id, text) => { await rpcCall('answer_claim_question', { p_claim_id:id, p_answer:text }, token); await refreshClaims(); showToast(text ? "Resposta enviada" : "Resposta apagada", T.navy); };
  const myQuestionCount = Array.isArray(myClaims) ? myClaims.filter(c => c.status === "pendente" && c.question && !c.answer).length : 0;
  const cancelClaim = async id => { await rpcCall('cancel_claim', { p_claim_id:id }, token); await refreshClaims(); showToast("Pedido cancelado", T.navy); };
  // depois de aprovar/rejeitar (admin): recarregar os membros da equipa e os contadores
  const claimsChanged = async () => { await refresh(); await refreshClaims(); };

  // Entrar numa equipa: SÓ pela função join_team_with_code (security definer; valida o código de convite e insere o membro como 'player').
  // Já não há insert direto em team_members (a policy tm_join deixa de existir). Já ser membro não é erro (a função não duplica).
  const joinTeam = async (t, code) => {
    try {
      await rpcCall('join_team_with_code', { p_code:String(code || t.inviteCode || "").trim().toUpperCase() }, token);
    } catch(e) {
      const raw = String(e && e.message || "");
      if (/invalid code/i.test(raw)) { alert("Código não encontrado. Confirma com o admin."); return; }
      if (/not authenticated/i.test(raw)) { alert("A sessão expirou. Entra outra vez."); return; }
      if (!raw.includes('duplicate key')) {
        alert(`Erro ao entrar na equipa: ${errPt(e, "tenta novamente")}`);
        return;
      }
      // duplicate key = já és membro, continua
    }
    // Adicionar a equipa ao state se ainda não estiver
    setTeams(prev => prev.some(x => x.id === t.id) ? prev : [...prev, t]);
    // já é membro: ler a equipa completa (inclui o link da liga, que a procura por código não traz)
    try { const tr = await api.get(`teams?id=eq.${t.id}`, token); if (Array.isArray(tr) && tr[0]) setTeams(prev => prev.map(x => x.id === t.id ? { ...x, ...aTeam(tr[0]) } : x)); } catch(e) { console.warn('teams reload after join failed:', e && e.message); }
    await switchTeam(t.id);
  };
  const findTeamByCode = async code => {
    // devolve null só quando o código não existe; falhas de rede/servidor sobem ao modal ("Tentar novamente")
    const r = await fetch(`${SB_URL}/rest/v1/rpc/find_team_by_code`, {
      method: 'POST',
      headers: { 'apikey': SB_KEY, 'Authorization': `Bearer ${token||SB_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim().toUpperCase() })
    });
    if (!r.ok) throw new Error(`Não foi possível procurar a equipa (erro ${r.status}).`);
    let d = null;
    try { d = await r.json(); } catch(e) { d = null; }
    const t = Array.isArray(d) ? d[0] : d;
    return t?.id ? aTeam({...t, invite_code: t.invite_code, league_url: undefined}) : null; // o link da liga não é usado a partir desta procura (só quem já é membro o lê)
  };

  const [pendingInvite, setPendingInvite] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('invite') || null;
  });

  // Auto-open join modal if invite code in URL
  useEffect(() => {
    if (!appReady || !pendingInvite) return;
    // Verificar se já é membro de alguma equipa com este código
    const alreadyIn = teams.find(t => t.inviteCode?.toUpperCase() === pendingInvite.toUpperCase());
    if (alreadyIn) {
      // Já é membro — mudar direto para a equipa sem mostrar modal
      switchTeam(alreadyIn.id);
      setPendingInvite(null);
      window.history.replaceState({}, '', window.location.pathname);
    } else {
      setModal("join");
    }
  }, [appReady, pendingInvite, teams]);

  // Subscribe to push notifications and store subscription in Supabase.
  // Em vez de falhar em silêncio, guarda o motivo (pushIssue) para o aviso em Geral.
  const subscribeToPush = async (tok, uid) => {
    if (RO.on) return;
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("service worker sem ready"), { pushCode:"sw" })), 8000)),
      ]);
      let sub;
      try {
        const existing = await reg.pushManager.getSubscription();
        sub = existing || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC });
      } catch(e) { throw Object.assign(e, { pushCode: e && e.pushCode || "subscrever" }); }
      const subJson = sub.toJSON();
      // Guarda a subscrição (upsert por user_id + endpoint, a restrição UNIQUE da tabela); um 409 quer dizer que já existe
      let res;
      try {
        res = await fetch(`${SB_URL}/rest/v1/push_subscriptions?on_conflict=user_id,endpoint`, {
          method: "POST",
          headers: { "apikey": SB_KEY, "Authorization": `Bearer ${tok}`, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ user_id: uid, endpoint: subJson.endpoint, p256dh: subJson.keys?.p256dh, auth: subJson.keys?.auth }),
        });
      } catch(e) { throw Object.assign(e, { pushCode:"gravar" }); }
      if (!res.ok && res.status !== 409) throw Object.assign(new Error(`erro ${res.status}`), { pushCode:"gravar" });
      setPushIssue(null); // gravou, ou já existia (409): limpa qualquer aviso anterior
    } catch(e) {
      console.warn("Push subscribe failed:", e && e.message);
      setPushIssue({ code: (e && e.pushCode) || "subscrever", detail: e && e.pushCode === "gravar" && /^erro \d+$/.test(String(e.message)) ? e.message : "" });
    }
  };
  // Verifica o que é preciso para as notificações; `ask` pede a permissão (só depois de um toque do utilizador ou na 1.ª vez)
  const checkPush = async (tok, uid, ask) => {
    if (RO.on) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setPushIssue({ code: isIOSDevice() && !isStandaloneApp() ? "ios-instalar" : "sem-suporte" });
      return;
    }
    if (Notification.permission === "denied") { setPushIssue({ code:"bloqueado" }); return; }
    if (Notification.permission === "default") {
      if (!ask) return;
      const perm = await Notification.requestPermission();
      if (perm === "denied") { setPushIssue({ code:"bloqueado" }); return; }
      if (perm !== "granted") return;
    }
    await subscribeToPush(tok, uid);
  };

  // Request notification permission once after login
  useEffect(() => {
    if (!appReady || !token || !myUserId || RO.on) return;
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (supported && Notification.permission === "default") {
      setTimeout(() => { if (!RO.on) checkPush(token, myUserId, true); }, 2500);
    } else {
      checkPush(token, myUserId, false);
    }
  }, [appReady, token, myUserId]);

  // Toast notification helper
  const [toast, setToast] = useState(null);
  const showToast = (msg, color = T.navy) => {
    setToast({ msg, color });
    setTimeout(() => setToast(null), 3000);
  };

  // Wrap addFine to show toast
  // Send push to all subscribed members via Supabase Edge Function
  const sendPushToTeam = async (teamId, members, title, body) => {
    if (RO.on) return;
    const userIds = members.map(m => m.userId).filter(Boolean);
    if (!userIds.length) return;
    try {
      const res = await fetch(`${SB_URL}/functions/v1/send-team-push`, {
        method: "POST",
        headers: { "apikey": SB_KEY, "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ team_id: teamId, user_ids: userIds, title, body }),
      });
      if (!res.ok) {
        let det = ""; try { det = (await res.text()).slice(0, 80); } catch(e) {}
        throw new Error(`HTTP ${res.status}${det ? " " + det : ""}`);
      }
    } catch(e) { notePushFail(e && e.message); }
  };

  const addFineWithToast = async d => {
    await addFine(d);
    const m = members.find(x => String(x.id) === String(d.memberId));
    showToast(`🟥 Multa de ${fmtMoney(d.amount, teamCur(teams.find(t=>t.id===d.teamId)||team))} atribuída a ${m?.name || roleWord(team?.sport, false, true)}`, T.brand);
    // Send push to the fined member
    if (m?.userId) {
      sendPushToTeam(d.teamId, [m], "🟥 Recebeste uma multa!", `${fmtMoney(d.amount, teamCur(teams.find(t=>t.id===d.teamId)||team))} — ${d.reason || "Multa atribuída"}`).catch(()=>{});
    }
  };
  const addCardWithAlert = async d => {
    const c = await addCard(d);
    const m = members.find(x => String(x.id) === String(d.memberId));
    const name = m?.name || roleWord(team?.sport, false, true);
    showToast(`${d.kind==='amarelo'?"🟨":"🟥"} Cartão ${d.kind} lançado a ${name}`, d.kind==='amarelo'?"#B38F00":T.brand);
    if (c.kind !== 'amarelo') return;
    const y = cards.filter(x => x.teamId===d.teamId && String(x.memberId)===String(d.memberId) && x.kind==='amarelo' && !x.consumed).length + 1;
    if (y < 4) return;
    const managers = members.filter(x => x.teamId===d.teamId && ["admin","treinador","diretor"].includes(x.role));
    if (y === 4) {
      if (m?.userId) sendPushToTeam(d.teamId, [m], "🟨 Estás a 1 amarelo da suspensão", "Tens 4 amarelos. Ao 5.º falhas um jogo.").catch(()=>{});
      sendPushToTeam(d.teamId, managers, `🟨 ${name} está em risco`, "4 amarelos — ao 5.º falha um jogo.").catch(()=>{});
    } else {
      if (m?.userId) sendPushToTeam(d.teamId, [m], "🟥 Suspenso", "5 amarelos — tens de cumprir 1 jogo de castigo.").catch(()=>{});
      sendPushToTeam(d.teamId, managers, `🟥 ${name} atingiu 5 amarelos`, "Cumpre 1 jogo de castigo.").catch(()=>{});
    }
  };
  // Auto-login with magic link token
  useEffect(() => {
    if (!magicToken || token) return;
    fetch(`${SB_URL}/auth/v1/user`, {
      headers: { "apikey": SB_KEY, "Authorization": `Bearer ${magicToken.access}` }
    }).then(r => r.json()).then(u => {
      if (u.id) { const ss = sessFromAuth({ access_token: magicToken.access, refresh_token: magicToken.refresh, user: { id: u.id } }); if (ss) sessWrite(ss); setToken(magicToken.access); setMyUserId(u.id); window.history.replaceState(null, "", "/"); }
      else { console.warn("magic link inválido:", u && (u.msg || u.error_description || u.error)); setAuthError("O link de acesso expirou ou não é válido. Entra com o teu email e password."); try { window.history.replaceState(null, "", "/"); } catch(e) {} }
    }).catch(e => { console.warn("magic link falhou:", e && e.message); setAuthError(errPt(e)); });
  }, [magicToken]);

  // ── Sessão persistente: restaurar no arranque, renovar e sincronizar entre janelas ──
  // "none" | "restoring" (a entrar com a sessão guardada) | "offline" (sem ligação: a sessão fica guardada). O link de recuperação e o link de convite têm prioridade.
  const [sessState, setSessState] = useState(() => (recoveryToken || magicToken || !sessNewest()) ? "none" : "restoring");
  const [sessBusy, setSessBusy] = useState(false);
  const tokenRef = React.useRef(null); tokenRef.current = token;
  // Estado de manutenção: lido ao abrir, no ↺ e ao voltar ao primeiro plano, no máximo 1 vez por minuto; qualquer falha = verde
  const [appStatus, setAppStatus] = useState(null);
  const [rsvpFechado, setRsvpFechado] = useState(false); // «Ainda não sei»: o ecrã fecha até à próxima abertura da app
  const statusAt = React.useRef(0), statusSeq = React.useRef(0);
  const loadStatus = useCallback(async (force) => {
    const now = Date.now();
    if (!force && now - statusAt.current < STATUS_EVERY) return;
    statusAt.current = now;
    const my = ++statusSeq.current;
    let next = null;
    try { next = parseAppStatus(await readAppStatus(tokenRef.current)); } catch(e) { next = null; }
    if (my === statusSeq.current) setAppStatus(next);
  }, []);
  useEffect(() => {
    loadStatus();
    const vis = () => { if (document.visibilityState === "visible") loadStatus(); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  // "Gerir" numa equipa que não é a ativa: carrega os membros dessa equipa (sem mudar a equipa ativa) para a contagem, o papel de admin e o bloco "Dados da equipa" ficarem certos
  useEffect(() => {
    if (!token || roMode || !sub || sub.type !== "manage" || sub.data === teamId) return;
    const id = sub.data; const alvo = (teams || []).find(t => t.id === id);
    if (!alvo) return;
    let vivo = true;
    loadMembersOf(token, id, alvo.sport).then(lista => {
      if (vivo) setMembers(p => [...p.filter(m => m.teamId !== id), ...lista]);
    }).catch(e => { if (vivo) writeFailed("carregar os membros da equipa", e); });
    return () => { vivo = false; };
  }, [sub && sub.type, sub && sub.data, teamId, token, roMode]);
  // À meia-noite a ocorrência dos treinos recorrentes muda: recarrega os dados para as respostas passarem à nova ocorrência
  const diaRef = React.useRef(localDateStr(new Date()));
  useEffect(() => {
    const viraDia = () => { const k = localDateStr(new Date()); if (k !== diaRef.current) { diaRef.current = k; if (window.__multeamRefresh) window.__multeamRefresh(); } };
    const id = setInterval(viraDia, 30000);
    document.addEventListener("visibilitychange", viraDia);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", viraDia); };
  }, []);
  const uidRef = React.useRef(null); uidRef.current = myUserId;
  const logoutRef = React.useRef(null); logoutRef.current = handleLogout;
  const restoreSession = async (silent) => {
    if (!silent) setSessState("restoring"); setSessBusy(true);
    const r = await sessRenew(false);
    setSessBusy(false);
    if (r.status === "ok") {
      setToken(r.s.at); setMyUserId(r.s.uid);
      const okInit = await initApp(r.s.at, r.s.uid);
      if (okInit) { setSessState("none"); return; }
      setToken(null); setMyUserId(null); setAuthError(null); setSessState("offline"); // não conseguiu carregar a conta: a sessão fica guardada
    } else if (r.status === "transient") setSessState("offline");
    else { setSessState("none"); if (r.status === "invalid") setAuthError("A sessão terminou. Entra outra vez."); }
  };
  useEffect(() => { if (sessState === "restoring") restoreSession(); }, []);
  useEffect(() => { // sem ligação: volta a tentar sozinho quando a rede volta e de 20 em 20 s
    if (sessState !== "offline") return;
    const go = () => { if (!sessBusy) restoreSession(true); };
    window.addEventListener("online", go); const iv = setInterval(go, 20000);
    return () => { window.removeEventListener("online", go); clearInterval(iv); };
  }, [sessState, sessBusy]);
  useEffect(() => { // renovação antes de expirar (também ao voltar a ver a app e quando volta a rede)
    if (!token) return;
    let t = null, dead = false;
    const schedule = () => { const ss = sessNewest(); if (!ss) return; t = setTimeout(tick, Math.min(Math.max(2000, ss.exp - ss.m - Date.now()), 2147000000)); };
    const tick = async () => {
      const r = await sessRenew(false);
      if (dead) return;
      if (r.status === "ok") { if (r.s.at !== tokenRef.current) setToken(r.s.at); else schedule(); }
      else if (r.status === "transient") t = setTimeout(tick, 30000);
      else { logoutRef.current({ local:true }); setAuthError("A sessão terminou. Entra outra vez."); }
    };
    const wake = () => { const ss = sessNewest(); if (ss && ss.exp - Date.now() < ss.m) { clearTimeout(t); tick(); } };
    const vis = () => { if (document.visibilityState === "visible") wake(); };
    schedule();
    document.addEventListener("visibilitychange", vis); window.addEventListener("online", wake);
    return () => { dead = true; clearTimeout(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", wake); };
  }, [token]);
  useEffect(() => { // outra janela: terminou a sessão (sai daqui também), renovou o token (usa-o) ou entrou com outra conta (sai daqui)
    const on = e => {
      if (e.key !== SESSION_KEY) return;
      if (!e.newValue) { if (tokenRef.current) logoutRef.current({ local:true }); return; }
      try {
        const o = JSON.parse(e.newValue);
        if (!o || !o.at || !tokenRef.current) return;
        if (o.uid && uidRef.current && o.uid !== uidRef.current) { logoutRef.current({ local:true }); return; }
        if (o.at !== tokenRef.current) setToken(o.at);
      } catch(err) {}
    };
    window.addEventListener("storage", on); return () => window.removeEventListener("storage", on);
  }, []);

  if (recoveryToken) return <ResetPasswordScreen accessToken={recoveryToken} onDone={()=>{ window.history.replaceState(null,"","/"); window.location.reload(); }} />;
  if ((!token || !appReady) && sessState === "restoring") return <SessionSplash />;
  if (!token && sessState === "offline") return <SessionOffline busy={sessBusy} onRetry={()=>restoreSession()} onOther={()=>{ sessClear(); setSessState("none"); }} />;
  if (!token || !appReady) return <AuthScreen appStatus={appStatus} onLogin={handleLogin} onRegister={handleRegister} error={authError} loading={loading} />;
  if (loading) return <Spinner />;

  const roBanner = roMode ? (
    <div role="status" style={{ position:"sticky", top:0, zIndex:300, background:"#3D2B00", color:"#FFE9B0", display:"flex", alignItems:"center", flexWrap:"wrap", justifyContent:"space-between", gap:"6px 8px", padding:"6px 14px", fontSize:13, fontWeight:700 }}>
      <span>👁️ Modo leitura (super admin)</span>
      <span style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        <button onClick={()=>exitAdminView({ toTeams:true })} style={{ minHeight:44, padding:"0 16px", background:"#FFE9B0", color:"#3D2B00", border:"none", borderRadius:22, fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>← Voltar às equipas</button>
        <button onClick={exitAdminView} style={{ minHeight:44, padding:"0 16px", background:"#FFE9B0", color:"#3D2B00", border:"none", borderRadius:22, fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Sair</button>
      </span>
    </div>
  ) : null;
  if (roMode && adminErr) return (
    <div style={{ minHeight:"100vh", background:T.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"system-ui" }}>
      <p style={{ fontSize:40, margin:0 }}>⚠️</p>
      <p style={{ fontWeight:800, fontSize:18, margin:"8px 0 6px", textAlign:"center" }}>Não foi possível abrir a equipa</p>
      <div role="alert" style={{ background:"#FFE5E5", borderRadius:12, padding:"12px 16px", marginBottom:16, width:"100%", maxWidth:340, fontSize:14, color:"#8A0000", textAlign:"center", boxSizing:"border-box" }}>{adminErr.msg}</div>
      <button onClick={()=>loadAdmin(adminErr.id)} style={{ width:"100%", maxWidth:300, minHeight:48, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontWeight:800, cursor:"pointer", marginBottom:10, fontFamily:"inherit" }}>Tentar novamente</button>
      <button onClick={()=>exitAdminView({ toTeams:true })} style={{ width:"100%", maxWidth:300, minHeight:48, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontWeight:800, cursor:"pointer", marginBottom:10, fontFamily:"inherit" }}>← Voltar às equipas</button>
      <button onClick={exitAdminView} style={{ width:"100%", maxWidth:300, minHeight:48, borderRadius:14, border:`1.5px solid ${T.navy}`, background:"transparent", color:T.navy, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Sair</button>
    </div>
  );

  const nav = [{id:"home",emoji:"🏠",label:"Início"},{id:"fines",emoji:"🧾",label:"Multas"},{id:"cards",emoji:"🟨",label:"Cartões"},{id:"treinos",emoji:"🗓️",label:"Treino/Jogo"},{id:"caixa",emoji:"💰",label:"Caixa"},{id:"geral",emoji:"👤",label:"Geral"}];
  const atRiskCount = canManageTrainings ? members.filter(m => m.teamId===teamId && cardCount(cards, teamId, m.id).yellows >= 4).length : 0;
  const toastBox = toast ? <div style={{ position:"fixed", top:16, left:"50%", transform:"translateX(-50%)", zIndex:9999, background:toast.color, color:"#fff", borderRadius:20, padding:"10px 20px", fontSize:14, fontWeight:700, boxShadow:"0 4px 20px rgba(0,0,0,0.3)", whiteSpace:"nowrap", pointerEvents:"none" }}>{toast.msg}</div> : null;
  const loadWarnBox = (loadWarn.length > 0 && !roMode) ? (
    <div role="alert" data-load-warn style={{ margin:"8px 12px 0", background:"#FFF8E1", border:"2px solid #8A5A00", borderRadius:12, padding:"10px 12px", display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
      <p style={{ margin:0, flex:1, minWidth:180, fontSize:13, fontWeight:800, color:"#1a1a1f" }}>{loadWarn.some(x => x !== "perfis") && "Não foi possível carregar presenças, cartões ou ausências."}{loadWarn.some(x => x !== "perfis") && loadWarn.includes("perfis") && " "}{loadWarn.includes("perfis") && PROFILES_WARN}</p>
      <button onClick={()=>refresh()} style={{ minHeight:44, padding:"0 16px", borderRadius:12, border:"2px solid #1a1a1f", background:"#1a1a1f", color:"#fff", fontSize:14, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Tentar novamente</button>
    </div>
  ) : null;
  const wrap = ch => <MoneyCtx.Provider value={teamCur(team)}><div style={{ fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>{roBanner}{loadWarnBox}{ch}</div></MoneyCtx.Provider>;

  // Super admin sem equipa própria: ecrã principal só com Geral e o painel de super admin (ver "Abrir equipa")
  if (!team && profile?.isAppAdmin) return (
    <div style={{ background:T.bg, minHeight:"100vh", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      {toastBox}
      <div style={{ background:`linear-gradient(135deg, ${T.navy}, #0d1f36)`, color:"#fff", padding:"52px 16px 14px" }}>
        <p style={{ margin:0, fontSize:11, opacity:0.6, fontWeight:700, letterSpacing:1, textTransform:"uppercase" }}>Multeam</p>
        <h2 style={{ margin:0, fontSize:22, fontWeight:900, letterSpacing:-0.5 }}>Super admin</h2>
      </div>
      {tab==="geral" && <GeneralTab adminTeamIds={adminTeamIds} user={{ ...(profile||{}) }} myUserId={myUserId} teams={teams} members={members} token={token} onEditProfile={()=>setModal("profile")} onManageTeam={()=>{}} onCreateTeam={()=>setModal("team")} onJoinTeam={()=>setModal("join")} onLeaveTeam={leaveTeam} onLogout={handleLogout} isAppAdmin={profile?.isAppAdmin} onAdminOpen={()=>{ setAdminStart(null); setTab("appadmin"); }} pushIssue={pushIssue} onRetryPush={()=>checkPush(token, myUserId, true)} claimsWarn={claimsWarn} onRetryClaims={()=>refreshClaims()} />}
      {tab==="appadmin" && <AppAdminTab token={token} onBack={()=>setTab("geral")} onOpenTeam={openAdminTeam} initialSection={adminStart} initialTeams={adminStart==="teams" ? adminTeamsCache : null} onStatusSaved={()=>loadStatus(true)} />}
      {tab!=="geral" && tab!=="appadmin" && (
        <div style={{ textAlign:"center", padding:"60px 24px 120px", color:T.sub }}>
          <p style={{ fontSize:40, margin:"0 0 8px" }}>⚽</p>
          <p style={{ fontWeight:700, fontSize:16, margin:0, color:T.text }}>Sem equipa. Usa o painel de super admin.</p>
          <button onClick={()=>setTab("geral")} style={{ marginTop:16, minHeight:44, padding:"0 20px", borderRadius:14, border:`1.5px solid ${T.navy}`, background:"transparent", color:T.navy, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>Ir para Geral</button>
        </div>
      )}
      <div style={{ position:"fixed", bottom:0, left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:"var(--mt-w, 480px)", background:T.card, borderTop:`1px solid ${T.border}`, display:"flex", padding:"8px 0 24px", boxShadow:"0 -2px 20px rgba(0,0,0,0.06)" }}>
        {nav.map(item=>(
          <button key={item.id} onClick={()=>setTab(item.id)} style={{ flex:1, background:"none", border:"none", cursor:"pointer", display:"flex", flexDirection:"column", alignItems:"center", gap:2, padding:"4px 0", fontFamily:"inherit", ...(item.id==="treinos" ? { minWidth:0 } : {}) }}>
            <span style={{ fontSize:20 }}>{item.emoji}</span>
            {item.id==="treinos"
              ? <NavFitLabel weight={tab===item.id?800:500} color={tab===item.id?T.navy:T.sub}>{item.label}</NavFitLabel>
              : <span style={{ fontSize:10, fontWeight:tab===item.id?800:500, color:tab===item.id?T.navy:T.sub }}>{item.label}</span>}
          </button>
        ))}
      </div>
      {modal==="team" && <CreateTeamModal onAdd={createTeam} onClose={()=>setModal(null)} />}
      {modal==="join" && <JoinTeamModal teams={teams} user={profile} onFindByCode={findTeamByCode} onListClaimable={listClaimable} onRequestClaim={requestClaim} onJoin={async (t,c)=>{await joinTeam(t,c);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} initialCode={pendingInvite||""} onClose={()=>{setModal(null);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} />}
      {modal==="profile" && <EditProfileModal user={profile||{}} onSave={async u=>{
        try { needRows(await api.patch(`profiles?id=eq.${myUserId}`,{name:u.name,phone:u.phone||null,birthday:u.birthday||null,avatar_url:u.avatarUrl||null,position:u.position||null},token)); }
        catch(e){ writeFailed("guardar o perfil", e); return; }
        setProfile(p=>({...p,...u}));
      }} onClose={()=>setModal(null)} />}
    </div>
  );

  if (!team) return (
    <div style={{ minHeight:"100vh", background:T.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"system-ui" }}>
      <p style={{ fontSize:40 }}>⚽</p>
      <p style={{ fontWeight:800, fontSize:20, margin:"8px 0 6px" }}>Sem equipas ainda</p>
      <p style={{ color:T.sub, marginBottom:16 }}>Cria ou junta-te a uma equipa</p>
      <div style={{ width:"100%", maxWidth:340 }}><MyClaimsCard claims={myClaims} members={members} myUserId={myUserId} onEditNote={editClaimNote} onCancel={cancelClaim} onAnswer={answerClaim} /></div>
      {teamError && <div style={{ background:"#FFE5E5", borderRadius:12, padding:"12px 16px", marginBottom:16, width:"100%", maxWidth:340, fontSize:13, color:"#C00", wordBreak:"break-all" }}>{teamError}</div>}
      <button onClick={()=>setModal("team")} style={{ width:"100%", maxWidth:300, padding:15, borderRadius:14, border:"none", background:T.navy, color:"#fff", fontWeight:800, cursor:"pointer", marginBottom:10, fontFamily:"inherit" }}>➕ Criar equipa</button>
      <button onClick={()=>setModal("join")} style={{ width:"100%", maxWidth:300, padding:15, borderRadius:14, border:`1.5px solid ${T.navy}`, background:"transparent", color:T.navy, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>🔗 Entrar com código</button>
      {modal==="team" && <CreateTeamModal onAdd={createTeam} onClose={()=>setModal(null)} />}
      {modal==="join" && <JoinTeamModal teams={teams} user={profile} onFindByCode={findTeamByCode} onListClaimable={listClaimable} onRequestClaim={requestClaim} onJoin={async (t,c)=>{await joinTeam(t,c);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} initialCode={pendingInvite||""} onClose={()=>{setModal(null);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} />}
    </div>
  );

  if (tab==="treinos") return (
    <MoneyCtx.Provider value={teamCur(team)}><div style={{ fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      {roBanner}
      {loadWarnBox}
      {toastBox}
      <TreinosPage tacticAdmin={isAdmin} team={team} trainings={trainings} members={members} myUserId={roMode?null:myUserId} isAdmin={canManageTrainings} presences={presences} onSetPresence={roMode?null:setPresence} onAddType={addTraining} onDelete={delTraining} onEdit={editTraining} onLogSession={logSessionOcc} onBack={()=>setTab("home")} modal={treinosModal} setModal={setTreinosModal} teamAdmin={!roMode && !!team && (members.some(m=>m.teamId===team.id&&m.userId===myUserId&&m.role==="admin") || team.createdBy===myUserId)} onManageTeam={id=>{ setTab("geral"); setSub({type:"manage",data:id}); }} />
    </div></MoneyCtx.Provider>
  );
  if (sub?.type==="member") return wrap(<><MemberDetailScreen member={members.find(x=>x.id===sub.data.id)||sub.data} team={team} fines={fines} trainings={trainings} isAdmin={isAdmin} readOnly={roMode} absences={absences} absHandlers={isAdmin?absHandlers:null} onBack={()=>setSub(null)} onTogglePaid={togglePaid} onDeleteFine={delFine} />{toastBox}</>);
  if (sub?.type==="manage") {
    const mt=teams.find(t=>t.id===sub.data);
    return wrap(<MoneyCtx.Provider value={teamCur(mt)}><ManageTeamScreen team={mt} members={members} fineTypes={fineTypes} token={token} setFineTypes={setFineTypes} myUserId={myUserId} onBack={()=>setSub(null)} onAddMember={()=>setModal("member")} onToggleRole={toggleRole} onRemoveMember={removeMember} onEditMember={editMember} absences={absences} absHandlers={isAdmin?absHandlers:null} onRegenerateCode={()=>{}} onDeleteTeam={()=>deleteTeam(mt.id)} onEditTeam={editTeam} onClaimsChanged={claimsChanged} joinNotices={joinLists[mt.id]} onJoinNoticesChanged={refreshJoinNotices} />{toastBox}{modal==="member"&&<AddMemberModal team={mt} onAdd={addMember} onClose={()=>setModal(null)} />}</MoneyCtx.Provider>);
  }

  // «Vais ao treino?» em ecrã inteiro: só com a opção da equipa ligada, fora do modo leitura, para o treino/jogo mais próximo (≤ 48 h) sem resposta
  const meuMembro = !roMode && team ? members.find(m => m.teamId === team.id && m.userId === myUserId) : null;
  const rsvpEv = (team && team.forceRsvp === true && meuMembro && !meuMembro.unavailable && !rsvpFechado)
    ? (eventsWithin(trainings, team.id, new Date(), 48).find(ev => !(presences[ev.t.id] && presences[ev.t.id][meuMembro.id])) || null) : null;

  return (
    <MoneyCtx.Provider value={teamCur(team)}><div style={{ background:T.bg, minHeight:"100vh", fontFamily:"-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth:"var(--mt-w, 480px)", margin:"0 auto" }}>
      {roBanner}
      {loadWarnBox}
      {refreshing && <div style={{ position:"fixed", top:0, left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:"var(--mt-w, 480px)", zIndex:999, display:"flex", justifyContent:"center", paddingTop:8 }}><div style={{ background:T.navy, borderRadius:20, padding:"6px 16px", display:"flex", alignItems:"center", gap:8, fontSize:13, color:"#fff", fontWeight:700, boxShadow:"0 2px 12px rgba(0,0,0,0.2)" }}><span style={{ display:"inline-block", animation:"spin 0.8s linear infinite" }}>⟳</span> A atualizar...</div></div>}
      {toastBox}
      {rsvpEv && <RsvpGate ev={rsvpEv} team={team} onAnswer={(tid, st) => setPresence(tid, meuMembro.id, st)} onLater={() => setRsvpFechado(true)} />}
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
      <div style={{ background:`linear-gradient(135deg, ${team.color}, ${team.color}dd)`, color:"#fff", padding:"52px 16px 14px", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
        <div>
          <p style={{ margin:0, fontSize:11, opacity:0.6, fontWeight:700, letterSpacing:1, textTransform:"uppercase" }}>Multeam</p>
          <h2 style={{ margin:0, fontSize:22, fontWeight:900, letterSpacing:-0.5 }}>{team.name}</h2>
          {isAdmin && <AdminHeaderBadge teamColor={team.color} />}
        </div>
        <div style={{ display:"flex", gap:8, alignItems:"center" }}>
          <button onClick={()=>refresh({ notify:true })} aria-label="Atualizar" aria-busy={refreshing} disabled={refreshing} style={{ background:"rgba(255,255,255,0.15)", border:"none", color:"#fff", borderRadius:20, width:44, minWidth:44, flexShrink:0, height:44, fontSize:18, cursor:refreshing?"default":"pointer", opacity:refreshing?0.5:1, display:"flex", alignItems:"center", justifyContent:"center" }}>↺</button>
          <button onClick={()=>setModal("picker")} style={{ minHeight:44, background:"rgba(255,255,255,0.22)", border:"none", color:"#fff", borderRadius:20, padding:"8px 16px", fontSize:14, cursor:"pointer", fontWeight:700, fontFamily:"inherit" }}>{team.emoji} Trocar ▾</button>
        </div>
      </div>

      {tab==="home"  && <HomeTab appStatus={appStatus} motivarToken={roMode ? null : token} noticeUserId={(!roMode && myUserId && teams.some(t => t.createdBy===myUserId || members.some(m=>m.teamId===t.id&&m.userId===myUserId&&m.role==="admin"))) ? myUserId : null} team={team} fines={fines} members={members} expenses={expenses} trainings={trainings} isAdmin={isAdmin} onAddFine={()=>setModal("fine")} onSelectMember={m=>setSub({type:"member",data:m})} fineTypes={fineTypes} presences={presences} myMember={roMode ? null : members.find(m=>m.teamId===teamId&&m.userId===myUserId)} onSetPresence={roMode ? null : setPresence} />}
      {tab==="fines" && <FinesTab team={team} fines={fines} members={members} isAdmin={isAdmin} onAddFine={()=>setModal("fine")} onTogglePaid={togglePaid} onDeleteFine={delFine} onEditFine={f=>setEditingFine(f)} onSelectMember={m=>setSub({type:"member",data:m})} />}
      {tab==="cards" && <CardsTab team={team} cards={cards} members={members} canManage={canManageTrainings} readOnly={roMode} onAddCard={()=>setModal("card")} onEditCard={c=>setEditingCard(c)} onDeleteCard={delCard} onServeSuspension={serveSuspension} />}
      {tab==="caixa" && <TreasuryTab team={team} fines={fines} members={members} expenses={expenses} isAdmin={isAdmin} onAddExpense={()=>setModal("expense")} onEditExpense={isAdmin?editExpense:null} onDeleteExpense={isAdmin?deleteExpense:null} />}
      {tab==="geral" && <GeneralTab adminTeamIds={adminTeamIds} activeTeam={team} user={{ ...(profile||{}), position: members.find(m=>m.userId===myUserId&&m.teamId===teamId)?.position || (freeSport ? '' : profile?.position) || '' }} myUserId={myUserId} teams={roMode ? teams.filter(t=>t.id===teamId) : teams} members={members} token={token} onEditProfile={()=>setModal("profile")} onManageTeam={id=>setSub({type:"manage",data:id})} onCreateTeam={()=>setModal("team")} onJoinTeam={()=>setModal("join")} onLeaveTeam={leaveTeam} onLogout={handleLogout} isAppAdmin={roMode ? false : profile?.isAppAdmin} readOnly={roMode} onAdminOpen={()=>{ setAdminStart(null); setTab("appadmin"); }} myClaims={roMode ? null : myClaims} onEditClaimNote={editClaimNote} onCancelClaim={cancelClaim} onAnswerClaim={answerClaim} claimCounts={roMode ? {} : badgeCounts} pushIssue={roMode ? null : pushIssue} onRetryPush={()=>checkPush(token, myUserId, true)} claimsWarn={roMode ? false : claimsWarn} onRetryClaims={()=>refreshClaims()} />}
      {tab==="appadmin" && profile?.isAppAdmin && <AppAdminTab token={token} onBack={()=>setTab("geral")} onOpenTeam={openAdminTeam} initialSection={adminStart} initialTeams={adminStart==="teams" ? adminTeamsCache : null} onStatusSaved={()=>loadStatus(true)} />}

      <div style={{ position:"fixed", bottom:0, left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:"var(--mt-w, 480px)", background:T.card, borderTop:`1px solid ${T.border}`, display:"flex", padding:"8px 0 24px", boxShadow:"0 -2px 20px rgba(0,0,0,0.06)" }}>
        {nav.map(item=>(
          <button key={item.id} onClick={()=>setTab(item.id)} style={{ flex:1, background:"none", border:"none", cursor:"pointer", display:"flex", flexDirection:"column", alignItems:"center", gap:2, padding:"4px 0", fontFamily:"inherit", ...(item.id==="treinos" ? { minWidth:0 } : {}) }}>
            <span style={{ fontSize:20, position:"relative" }}>{item.emoji}{item.id==="cards" && atRiskCount>0 && <CountBadge n={atRiskCount} />}{item.id==="geral" && !roMode && (claimsTotal + joinTotal + myQuestionCount)>0 && <span data-badge="claims"><CountBadge n={claimsTotal + joinTotal + myQuestionCount} /></span>}</span>
            {item.id==="treinos"
              ? <NavFitLabel weight={tab===item.id?800:500} color={tab===item.id?team.color:T.sub}>{item.label}</NavFitLabel>
              : <span style={{ fontSize:10, fontWeight:tab===item.id?800:500, color:tab===item.id?team.color:T.sub }}>{item.label}</span>}
          </button>
        ))}
      </div>

      {modal==="picker"  && <TeamPickerModal teams={teams} members={members} myUserId={myUserId} currentTeamId={teamId} onSelect={switchTeam} onClose={()=>setModal(null)} onCreateTeam={()=>setModal("team")} readOnly={roMode} />}
      {modal==="fine"    && isAdmin && <AddFineModal team={team} myUserId={myUserId} token={token} onAdd={addFineWithToast} onClose={()=>setModal(null)} />}
      {modal==="card"    && canManageTrainings && <AddCardModal team={team} members={members} cards={cards} onAdd={addCardWithAlert} onClose={()=>setModal(null)} />}
      {editingCard && canManageTrainings && <EditCardModal card={editingCard} onSave={editCard} onClose={()=>setEditingCard(null)} />}
      {modal==="expense" && isAdmin && <AddExpenseModal team={team} onAdd={addExpense} onClose={()=>setModal(null)} />}
      {editingFine && isAdmin && <EditFineModal fine={editingFine} onSave={editFine} onClose={()=>setEditingFine(null)} />}
      {modal==="team"    && <CreateTeamModal onAdd={createTeam} onClose={()=>setModal(null)} />}
      {modal==="profile" && <EditProfileModal user={freeSport ? { ...(profile||{}), position: realPosition(members.find(m=>m.userId===myUserId&&m.teamId===teamId)?.position) } : (profile||{})} team={team} onSave={async u=>{
        // desporto livre ("Outro"): o texto da posição vai só para a equipa; profiles.position não se toca
        try { needRows(await api.patch(`profiles?id=eq.${myUserId}`,freeSport ? {name:u.name,phone:u.phone||null,birthday:u.birthday||null,avatar_url:u.avatarUrl||null} : {name:u.name,phone:u.phone||null,birthday:u.birthday||null,avatar_url:u.avatarUrl||null,position:u.position||null},token)); }
        catch(e){ writeFailed("guardar o perfil", e); return; }
        setProfile(p=>freeSport ? ({...p,...u,position:p.position}) : ({...p,...u}));
        await editMember(members.find(m=>m.userId===myUserId&&m.teamId===teamId)?.id,u);
      }} onClose={()=>setModal(null)} />}
      {modal==="join"    && <JoinTeamModal teams={teams} user={profile} onFindByCode={findTeamByCode} onListClaimable={listClaimable} onRequestClaim={requestClaim} onJoin={async (t,c)=>{await joinTeam(t,c);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} initialCode={pendingInvite||""} onClose={()=>{setModal(null);setPendingInvite(null);window.history.replaceState({},document.title,window.location.pathname);}} />}
    </div></MoneyCtx.Provider>
  );
}
