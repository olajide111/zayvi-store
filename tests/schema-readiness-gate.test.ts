import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('infra/lambda/index.js','utf8');
const start=source.indexOf('async function checkSchemaMigrations(');
const end=source.indexOf('\nfunction requiredSchemaMigrationsForRoute',start);
const fn=source.slice(start,end);
test('unknown migration requirements fail closed and release the client',async()=>{
 let released=false;
 const context:any={getPool:()=>({connect:async()=>({release(){released=true;}})}),schemaMigrationDefinitions:[{name:'known'}],probeSchemaMigration:async()=>true};
 vm.createContext(context);vm.runInContext(fn+'\nthis.check=checkSchemaMigrations;',context);
 const result=await context.check(['known','unknown']);
 assert.equal(result.ready,false);assert.deepEqual([...result.pending],['unknown']);assert.equal(released,true);
});
test('missing known schema blocks the route',async()=>{
 const context:any={getPool:()=>({connect:async()=>({release(){}})}),schemaMigrationDefinitions:[{name:'known'}],probeSchemaMigration:async()=>false};
 vm.createContext(context);vm.runInContext(fn+'\nthis.check=checkSchemaMigrations;',context);
 assert.equal((await context.check(['known'])).ready,false);
});

test('Square Sandbox checks the real payment attempts table before accepting a request', async () => {
  const registryStart = source.indexOf('const schemaMigrationDefinitions = [');
  const routeEnd = source.indexOf('\n}', end) + 2;
  let relation: string | null = 'commerce_payment_attempts';
  let probes = 0;
  let releases = 0;
  const client = {
    async query(sql: string, args: string[]) {
      assert.equal(sql, 'SELECT to_regclass($1) AS relation');
      assert.deepEqual([...args], ['public.commerce_payment_attempts']);
      probes++;
      return { rows: [{ relation }] };
    },
    release() { releases++; },
  };
  const context = vm.createContext({
    deliveryMigration: 'delivery',
    contentMigration: 'content',
    marketsMigration: 'markets',
    socialLinksMigration: 'social',
    getPool: () => ({ connect: async () => client }),
  });
  const check = vm.runInContext(
    source.slice(registryStart, routeEnd) +
    '\n(path) => checkSchemaMigrations(requiredSchemaMigrationsForRoute(path));',
    context,
  );
  assert.equal((await check('/payment-attempts/square/sandbox-register')).ready, true);
  relation = null;
  const missing = await check('/payment-attempts/square/sandbox-reconcile');
  assert.equal(missing.ready, false);
  assert.deepEqual([...missing.pending], ['0006_order_idempotency_payments.sql']);
  assert.equal(probes, 2);
  assert.equal(releases, 2);
});

test('Printful allocation actions check the order storage migration', async () => {
  const registryStart = source.indexOf('const schemaMigrationDefinitions = [');
  const routeEnd = source.indexOf('\n}', end) + 2;
  let ordersExist = true;
  const client = {
    async query(sql: string, [relation]: string[]) {
      if (sql === 'SELECT to_regclass($1) AS relation') {
        return { rows: [{ relation: relation !== 'public.commerce_orders' || ordersExist ? relation : null }] };
      }
      return { rows: [{ present: true }] };
    },
    release() {},
  };
  const context = vm.createContext({
    deliveryMigration: '0025_order_delivery_address.sql',
    contentMigration: 'content',
    marketsMigration: 'markets',
    socialLinksMigration: 'social',
    getPool: () => ({ connect: async () => client }),
  });
  const check = vm.runInContext(
    source.slice(registryStart, routeEnd) +
    '\n(path) => checkSchemaMigrations(requiredSchemaMigrationsForRoute(path));',
    context,
  );
  const path = '/orders/c4151fbf-7843-4eea-aaaf-a9ee3acfe23a/fulfilment-plan/allocations/3e0dce29-79d1-496a-aed7-55e39ae14c80/printful/reserve';
  assert.equal((await check(path)).ready, true);
  ordersExist = false;
  const missing = await check(path);
  assert.equal(missing.ready, false);
  assert.deepEqual([...missing.pending], ['0005_orders_customers.sql']);
});
