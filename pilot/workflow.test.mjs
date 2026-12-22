import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("Supabase migration enforces portal roles, revisions and immutable month-end snapshots", async () => {
  const db = new PGlite();
  const manager = "00000000-0000-4000-8000-000000000001";
  const finance = "00000000-0000-4000-8000-000000000002";
  const viewer = "00000000-0000-4000-8000-000000000003";
  const admin = "00000000-0000-4000-8000-000000000004";
  const session = async id => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec("set role authenticated");
  };
  const change = (report, revision, action, sales, cost, expense, reason) =>
    db.query("select * from public.pilot_change_report($1,$2,$3,$4,$5,$6,$7)", [report, revision, action, sales ?? null, cost ?? null, expense ?? null, reason ?? null]);
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text unique, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to authenticated;
    `);
    await db.exec(await readFile(new URL("./supabase/migrations/001_trial.sql", import.meta.url), "utf8"));
    for (const [uid, label] of [[manager, "manager"], [finance, "finance"], [viewer, "viewer"], [admin, "admin"]]) {
      await db.query("insert into auth.users values ($1,$2,now())", [uid, label + "@example.test"]);
    }
    await db.query("insert into public.pilot_members values ($1,'管理员','admin',null)", [admin]);
    await session(admin);
    await db.query("select public.pilot_assign_member('manager@example.test','店长','manager','flagship')");
    await db.query("select public.pilot_assign_member('finance@example.test','财务','finance',null)");
    await db.query("select public.pilot_assign_member('viewer@example.test','查看者','viewer',null)");

    await db.exec("set role anon");
    await assert.rejects(db.query("select * from public.pilot_reports"), /permission denied/);
    await session(manager);
    assert.deepEqual((await db.query("select store_code from public.pilot_reports")).rows, [{ store_code: "flagship" }]);
    assert.equal((await db.query("select * from public.pilot_events where report_id=2")).rows.length, 0);
    await assert.rejects(change(2, 1, "save", 500, 100, 50), /无法访问/);
    await assert.rejects(db.exec("update public.pilot_reports set sales=500"), /permission denied/);
    await change(1, 1, "save", 200000000, 150000000, 25000000);
    await assert.rejects(change(1, 1, "save", 500, 100, 50), /先保存/);
    await change(1, 2, "submit", 200000000, 150000000, 25000000);
    await assert.rejects(change(1, 3, "approve"), /当前角色/);

    await session(finance);
    await change(1, 3, "approve");
    await assert.rejects(change(1, 4, "correct"), /原因/);
    await change(1, 4, "correct", null, null, null, "调整经营费用");
    assert.equal(Number((await db.query("select profit from public.pilot_snapshots where report_id=1 and revision=4")).rows[0].profit), 25000000);

    await session(viewer);
    assert.equal((await db.query("select * from public.pilot_reports")).rows.length, 2);
    await assert.rejects(change(1, 5, "submit", 500, 100, 50), /没有月报操作权限/);
    await assert.rejects(db.query("select public.pilot_assign_member('viewer@example.test','查看者','finance',null)"), /业务管理员/);
  } finally {
    await db.close();
  }
});
