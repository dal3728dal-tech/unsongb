#!/usr/bin/env node
/* DB 마이그레이션 자동 반영 — 절곡B 방식 그대로 (Management API) */
'use strict';

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!TOKEN) { console.log('DB 반영: 건너뜀 (SUPABASE_ACCESS_TOKEN 없음)'); process.exit(0); }

const fs = require('fs');
const path = require('path');

const REF = 'vxiehnzccxntctyjyzuf';
const BASELINE = '20261119000000';
const DIR = path.join(__dirname, '..', 'supabase', 'migrations');

const ver = f => f.slice(0, 14);
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";

async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql })
  });
  const t = await r.text();
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + t.slice(0, 600));
  try { return JSON.parse(t); } catch { return t; }
}

(async () => {
  if (!fs.existsSync(DIR)) { console.log('DB 반영: migrations 폴더 없음'); return; }
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
  const bad = files.filter(f => !/^\d{14}_[\w-]+\.sql$/.test(f));
  if (bad.length) { console.error('마이그레이션 파일 이름은 "14자리숫자_이름.sql"이어야 합니다: ' + bad.join(', ')); process.exit(1); }
  if (!files.length) { console.log('DB 반영: 파일 없음'); return; }

  await q("create schema if not exists us_ops; create table if not exists us_ops.migrations(version text primary key, name text not null, applied_at timestamptz not null default now(), auto boolean not null default true); revoke all on schema us_ops from anon, authenticated;");

  let done = await q('select version from us_ops.migrations');
  if (!Array.isArray(done)) done = [];
  if (!done.length) {
    const base = files.filter(f => ver(f) < BASELINE);
    if (base.length) await q('insert into us_ops.migrations(version, name, auto) values ' + base.map(f => '(' + lit(ver(f)) + ',' + lit(f) + ',false)').join(',') + ' on conflict do nothing');
    console.log('DB 반영: 처음 — 손으로 넣은 ' + base.length + '개를 기록만 함');
    done = base.map(f => ({ version: ver(f) }));
  }
  const have = new Set(done.map(r => r.version));
  const todo = files.filter(f => !have.has(ver(f)));
  if (!todo.length) { console.log('DB 반영: 새 마이그레이션 없음'); return; }
  for (const f of todo) {
    const sql = fs.readFileSync(path.join(DIR, f), 'utf8');
    process.stdout.write('DB 반영: ' + f + ' … ');
    await q(sql);
    await q('insert into us_ops.migrations(version, name) values (' + lit(ver(f)) + ',' + lit(f) + ')');
    console.log('완료');
  }
})().catch(e => { console.error('\nDB 반영 실패 — 배포를 멈춥니다: ' + e.message); process.exit(1); });
