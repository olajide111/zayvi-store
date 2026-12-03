const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHmac } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const { execFileSync } = require('node:child_process');
const { archive } = require('./package-lambda.cjs');
const { review } = require('./review-preview-plan.cjs');

const change = (type, actions, address = type + '.test') => ({ mode: 'managed', address, type, change: { actions, before: { secret: 'must-not-appear' }, after: {} } });
const plan = (...resource_changes) => ({ resource_changes });

test('archive has stable ordering/metadata and passes an independent ZIP reader', () => {
  const files = [{name:'index.js',bytes:Buffer.from('exports.handler = async () => {};')},{name:'migrations/0028_example.sql',bytes:Buffer.from('SELECT 1;\n')}];
  const bytes = archive(files);
  assert.deepEqual(bytes, archive([...files].reverse()));
  const root = mkdtempSync(path.join(tmpdir(), 'zayvi-archive-test-'));
  try {
    const file=path.join(root,'test.zip');writeFileSync(file,bytes);
    execFileSync('unzip',['-t',file]);
    assert.equal(execFileSync('unzip',['-p',file,'migrations/0028_example.sql']).toString(),'SELECT 1;\n');
  } finally {rmSync(root,{recursive:true,force:true});}
  assert.throws(()=>archive([{name:'../escape',bytes:Buffer.from('x')}]),/Unsafe/);
});

test('scope review accepts alarms and code updates, excludes read-only/no-op items', () => {
  const report=review(plan(change('aws_cloudwatch_metric_alarm',['create']),change('aws_lambda_function',['update']),change('aws_db_instance',['no-op'])));
  assert.equal(report.blocked.length,0);assert.equal(report.changes.length,2);
  assert.ok(!JSON.stringify(report).includes('must-not-appear'));
});

test('scope review blocks protected resource updates, deletion and unrelated IAM', () => {
  for (const type of ['aws_db_instance','aws_s3_bucket','aws_cloudfront_distribution','aws_vpc','aws_subnet','aws_security_group','aws_iam_role_policy']) {
    assert.ok(review(plan(change(type,['update']))).blocked.length,type);
  }
  assert.ok(review(plan(change('aws_lambda_function',['delete','create']))).blocked.length);
});

test('commerce code scope permits only the existing Preview API package change', () => {
  const lambda = change('aws_lambda_function', ['update'], 'aws_lambda_function.api');
  const before = {
    function_name: 'zayvi-preview-api',
    filename: './zayvi-api-bootstrap.zip',
    source_code_hash: Buffer.alloc(32, 1).toString('base64'),
    publish: false,
    environment: [{ variables: { DB_AUTH_MODE: 'iam' } }],
  };
  const after = { ...before, source_code_hash: Buffer.alloc(32, 2).toString('base64') };
  Object.assign(lambda.change, { before, after, after_unknown: { last_modified: true } });
  const allowed = plan(lambda);
  assert.deepEqual(review(allowed, 'commerce-code').blocked, []);

  for (const mutate of [
    candidate => { candidate.resource_changes.push(change('aws_lambda_function', ['update'])); },
    candidate => { candidate.resource_changes[0].change.actions = ['delete', 'create']; },
    candidate => { candidate.resource_changes[0].change.after.environment = []; },
    candidate => { candidate.resource_changes[0].change.after_unknown.source_code_hash = true; },
    candidate => { candidate.resource_changes[0].change.after.function_name = 'zayvi-production-api'; },
    candidate => { candidate.resource_changes[0].change.after.source_code_hash = before.source_code_hash; },
    candidate => { candidate.complete = false; },
  ]) {
    const invalid = structuredClone(allowed);
    mutate(invalid);
    assert.ok(review(invalid, 'commerce-code').blocked.length);
  }

  const fixture = planFixture('001961766018', { args: ['--commerce-code'], plan: allowed });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(fixture.trace.includes('terraform plan'));
    assert.ok(!fixture.trace.includes('terraform apply'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('only migration invocation replacement is exempted, and it requires review', () => {
  const report=review(plan(change('aws_lambda_invocation',['delete','create'],'aws_lambda_invocation.db_bootstrap[0]')));
  assert.equal(report.blocked.length,0);assert.equal(report.notes.length,1);
  assert.ok(review(plan(change('aws_lambda_invocation',['delete'],'aws_lambda_invocation.db_bootstrap[0]'))).blocked.length);
  assert.ok(review(plan(change('aws_lambda_invocation',['delete','create'],'aws_lambda_invocation.other'))).blocked.length);
  assert.throws(()=>review({}),/Expected/);
});

test('no-change plans are readable and incomplete plans cannot pass', () => {
  assert.equal(review({format_version:'1.2',planned_values:{}}).changes.length,0);
  assert.ok(review({...plan(),complete:false}).blocked.length);
  assert.ok(review({...plan(),errored:true}).blocked.length);
});

// Exercise the deployment shell flow with fake local CLIs, never AWS.
const { chmodSync, mkdirSync, copyFileSync, readFileSync, symlinkSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
function planFixture(account,options={}) {
  const root=mkdtempSync(path.join(tmpdir(),'zayvi-plan-flow-'));
  mkdirSync(path.join(root,'bin'));mkdirSync(path.join(root,'infra/terraform'),{recursive:true});mkdirSync(path.join(root,'infra/scripts'));
  copyFileSync(path.join(__dirname,'review-preview-plan.cjs'),path.join(root,'infra/scripts/review-preview-plan.cjs'));
  const commands={
    git: `#!/bin/sh\ncase "$*" in\n'rev-parse --show-toplevel') echo "$FIXTURE_ROOT";;\n'rev-parse HEAD') echo reviewed-commit;;\nstatus*) ;;\nesac\n`,
    aws: `#!/bin/sh\necho "aws $*" >> "$FIXTURE_TRACE"\ncase "$1 $2" in\n'sts get-caller-identity') echo "$FIXTURE_ACCOUNT";;\n'lambda get-function-configuration') echo arn:aws:secretsmanager:eu-west-2:001961766018:secret:zayvi/preview/webhook-abc123;;\n'cloudwatch describe-alarms') echo arn:aws:sns:eu-west-2:001961766018:zayvi-preview-alerts;;\n'secretsmanager describe-secret') echo existing-arn;;\nesac\n`,
    npm: `#!/bin/sh\necho "npm $*" >> "$FIXTURE_TRACE"\n`,
    terraform: `#!/bin/sh\necho "terraform $* alarm-topic=$TF_VAR_operational_alarm_topic_arn" >> "$FIXTURE_TRACE"\ncase "$1" in\nworkspace) echo default;;\nstate) printf '%s\\n' aws_lambda_function.api aws_db_instance.postgres aws_apigatewayv2_stage.default 'aws_lambda_function.db_bootstrap[0]';;\nplan) exit 2;;\nshow) printf '%s\\n' \"$FIXTURE_PLAN\";;\nesac\n`,
  };
  for(const [name,body] of Object.entries(commands)){const file=path.join(root,'bin',name);writeFileSync(file,body);chmodSync(file,0o700);}
  symlinkSync(process.execPath,path.join(root,'bin/node'));
  const trace=path.join(root,'trace');
  const result=spawnSync(process.env.ZAYVI_TEST_BASH||'bash',[path.join(__dirname,'preview-plan.sh'),...(options.args||[])],{encoding:'utf8',env:{...process.env,PATH:path.join(root,'bin')+':'+process.env.PATH,FIXTURE_ROOT:root,FIXTURE_TRACE:trace,FIXTURE_ACCOUNT:account,FIXTURE_PLAN:JSON.stringify(options.plan||{resource_changes:[{mode:'managed',type:'aws_cloudwatch_metric_alarm',address:'aws_cloudwatch_metric_alarm.test',change:{actions:['create'],after:{secret:'hidden-test-value'}}}]}),TF_VAR_kredal_preview_webhook_secret_arn:'',TF_VAR_operational_alarm_topic_arn:''}});
  return {root,result,trace:require('node:fs').existsSync(trace)?readFileSync(trace,'utf8'):''};
}

test('wrong AWS account stops before any Terraform invocation',()=>{
  const fixture=planFixture('999999999999');
  try{assert.notEqual(fixture.result.status,0);assert.ok(!fixture.trace.includes('terraform'));}
  finally{rmSync(fixture.root,{recursive:true,force:true});}
});

test('plan helper preserves active inputs, handles plan exit 2, never applies or fetches secret values',()=>{
  const fixture=planFixture('001961766018');
  try{
    assert.equal(fixture.result.status,0,fixture.result.stderr);
    assert.ok(fixture.trace.includes('-var=enable_db_bootstrap=true'));
    assert.ok(fixture.trace.includes('-var=kredal_preview_webhook_secret_arn=arn:aws:secretsmanager:eu-west-2:001961766018:secret:'));
    assert.ok(fixture.trace.includes('cloudwatch describe-alarms'));
    assert.ok(fixture.trace.includes('alarm-topic=arn:aws:sns:eu-west-2:001961766018:zayvi-preview-alerts'));
    assert.ok(!fixture.trace.includes('-target'));assert.ok(!fixture.trace.includes('terraform apply'));
    assert.ok(!fixture.trace.includes('get-secret-value'));
    assert.ok(!fixture.result.stdout.includes('hidden-test-value'));
    assert.ok(fixture.result.stdout.includes(`terraform -chdir="${fixture.root}/infra/terraform" show`));
    assert.ok(fixture.result.stdout.includes(`terraform -chdir="${fixture.root}/infra/terraform" apply`));
  }finally{rmSync(fixture.root,{recursive:true,force:true});}
});

test('commerce entry preserves responses/exceptions and marks only handled 5xx without payloads',async()=>{
  const vm=require('node:vm');let response={statusCode:503,body:'private-test-payload'};const logs=[];
  const exports={};
  vm.runInNewContext(readFileSync(path.join(__dirname,'../lambda/handler.js'),'utf8'),{
    exports,require:()=>({handler:async()=>{if(response instanceof Error)throw response;return response;}}),console:{error:message=>logs.push(message)},
  });
  assert.equal(await exports.handler({}),response);
  assert.equal(logs.length,1);assert.ok(logs[0].includes('commerce_server_error'));assert.ok(!logs[0].includes('private-test-payload'));
  for(const statusCode of [200,400,401,404]){response={statusCode};assert.equal(await exports.handler({}),response);}
  assert.equal(logs.length,1);
  response=new Error('runtime failure');await assert.rejects(()=>exports.handler({}),/runtime failure/);
});


test('owner identity activation is isolated from ordinary Preview plans',()=>{
 const types=['aws_cognito_user_pool','aws_cognito_user_pool_client','aws_cognito_user_pool_domain','aws_cognito_resource_server'];
 const resources=types.map(type=>change(type,['create'],type+'.preview_owners[0]'));
 assert.equal(review(plan(...resources),'owner-identity').blocked.length,0);
 assert(review(plan(...resources)).blocked.length);
 for(const bad of [plan(...resources.slice(1)),plan(...resources,change('aws_lambda_function',['update'])),plan(...resources.map((r,i)=>i? r:change(types[0],['delete','create'],types[0]+'.preview_owners[0]'))),plan(...resources,change('aws_db_instance',['update']))])assert(review(bad,'owner-identity').blocked.length);
 assert(review({...plan(...resources),complete:false},'owner-identity').blocked.length);
});


test('owner plan shell selects its strict scope and generic scope rejects identity resources',()=>{
 const resources=['aws_cognito_user_pool','aws_cognito_user_pool_client','aws_cognito_user_pool_domain','aws_cognito_resource_server'].map(type=>change(type,['create'],type+'.preview_owners[0]'));
 for(const [args,status] of [[['--owner-identity'],0],[[],2]]){
  const fixture=planFixture('001961766018',{args,plan:plan(...resources)});
  try{assert.equal(fixture.result.status,status,fixture.result.stderr);assert(!fixture.trace.includes('terraform apply'));assert(!fixture.result.stderr.includes('unbound variable'));}
  finally{rmSync(fixture.root,{recursive:true,force:true});}
 }
});

test('merchant scope accepts complete dedicated creation and rejects unrelated changes or replacement', () => {
  const source = readFileSync(path.join(__dirname, '../terraform/merchant-registration.tf'), 'utf8');
  const resources = Array.from(source.matchAll(/^resource "([^"]+)" "([^"]+)"/gm), ([, type, name]) =>
    change(type, ['create'], type + '.' + name + '["preview"]'));
  assert.equal(resources.length, 15);
  assert.equal(review(plan(...resources), 'merchant-registration').blocked.length, 0);
  assert.ok(review(plan(...resources), 'general').blocked.length);
  assert.ok(review(plan(...resources.slice(1)), 'merchant-registration').blocked.length);
  assert.ok(review(plan(...resources, change('aws_cognito_user_pool', ['update'])), 'merchant-registration').blocked.length);
  const replacement = { ...resources[0], change: { actions: ['delete', 'create'] } };
  assert.ok(review(plan(replacement, ...resources.slice(1)), 'merchant-registration').blocked.length);

  const retained = resources.slice(0, 10).map(resource => ({
    ...resource, change: { ...resource.change, actions: ['no-op'] },
  }));
  const recovery = plan(...retained, ...resources.slice(10));
  assert.deepEqual(review(recovery, 'merchant-registration').blocked, []);
  assert.equal(review(recovery, 'merchant-registration').changes.length, 5);
  assert.ok(review(plan(...retained.slice(1), ...resources.slice(10)), 'merchant-registration').blocked.length);
  const drifted = { ...retained[0], change: { ...retained[0].change, actions: ['update'] } };
  assert.ok(review(plan(drifted, ...retained.slice(1), ...resources.slice(10)), 'merchant-registration').blocked.length);
  assert.ok(review({ ...recovery, complete: false }, 'merchant-registration').blocked.length);

  const endpoint = source.match(/resource "aws_vpc_endpoint" "merchant_proof" \{([\s\S]*?)\n\}/)?.[1];
  assert.match(endpoint, /Principal\s*=\s*"\*"/);
  assert.match(endpoint, /ArnEquals\s*=\s*\{\s*"aws:PrincipalArn"\s*=\s*aws_iam_role\.merchant_registration\[each\.key\]\.arn\s*\}/);
  assert.match(endpoint, /Action\s*=\s*"secretsmanager:GetSecretValue"/);
  assert.match(endpoint, /Resource\s*=\s*each\.value\.proof_secret_arn/);

  const fixture = planFixture('001961766018', { args: ['--merchant-registration'], plan: plan(...resources) });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.trace.includes('terraform apply'));
    assert.ok(!fixture.trace.includes('get-secret-value'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('merchant database bootstrap requires an exact opt-in invocation without unrelated changes', () => {
  const invocation = change('aws_lambda_invocation', ['delete', 'create'], 'aws_lambda_invocation.db_bootstrap[0]');
  invocation.change.after.input = '{"action":"merchant-registration-bootstrap"}';
  const updates = [change('aws_lambda_function', ['update'], 'aws_lambda_function.db_bootstrap[0]'), invocation];
  assert.equal(review(plan(...updates), 'merchant-db-bootstrap').blocked.length, 0);
  assert.ok(review(plan(...updates)).blocked.length);
  assert.ok(review(plan(updates[0]), 'merchant-db-bootstrap').blocked.length);
  assert.ok(review(plan(...updates, change('aws_db_instance', ['update'])), 'merchant-db-bootstrap').blocked.length);

  const fixture = planFixture('001961766018', { args: ['--merchant-db-bootstrap'], plan: plan(...updates) });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.trace.includes('terraform apply'));
    assert.ok(!fixture.trace.includes('get-secret-value'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('merchant identity plan only creates the four dedicated Cognito resources', () => {
  const types = ['aws_cognito_user_pool', 'aws_cognito_user_pool_client', 'aws_cognito_user_pool_domain', 'aws_cognito_resource_server'];
  const resources = types.map(type => change(type, ['create'], type + '.preview_merchants[0]'));
  assert.equal(review(plan(...resources), 'merchant-identity').blocked.length, 0);
  assert.ok(review(plan(...resources), 'owner-identity').blocked.length);
  assert.ok(review(plan(...resources)).blocked.length);
  assert.ok(review(plan(...resources.slice(1)), 'merchant-identity').blocked.length);
  const ownerChange = change(types[0], ['update'], types[0] + '.preview_owners[0]');
  assert.ok(review(plan(...resources, ownerChange), 'merchant-identity').blocked.length);
  const fixture = planFixture('001961766018', { args: ['--merchant-identity'], plan: plan(...resources) });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.trace.includes('terraform apply'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('merchant Lambda plan scopes isolate issuer or code changes and promote the live alias', () => {
  const issuerVariable = 'ZAYVI_MERCHANT_PROVIDER_ISSUER';
  const hostname = 'https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_';
  const issuer = hostname + 'Merchants';
  const functionName = 'zayvi-preview-merchant-registration';
  const lambda = change('aws_lambda_function', ['update'], 'aws_lambda_function.merchant_registration["preview"]');
  const alias = change('aws_lambda_alias', ['update'], 'aws_lambda_alias.merchant_registration["preview"]');
  lambda.change.before = {
    function_name: functionName, publish: true, source_code_hash: 'same-package', version: '6',
    environment: [{ variables: { [issuerVariable]: hostname + 'Owners', DB_HOST: 'private-test-value' } }],
  };
  lambda.change.after = {
    function_name: functionName, publish: true, source_code_hash: 'same-package',
    environment: [{ variables: { [issuerVariable]: issuer, DB_HOST: 'private-test-value' } }],
  };
  lambda.change.after_unknown = { version: true, last_modified: true, environment: [{ variables: {} }] };
  alias.change.before = { name: 'live', function_name: functionName, function_version: '6', routing_config: [] };
  alias.change.after = { name: 'live', function_name: functionName, routing_config: [] };
  alias.change.after_unknown = { function_version: true };

  const valid = {
    ...plan(lambda, alias),
    planned_values: { outputs: { preview_merchant_identity: { value: { issuer } } } },
  };
  const result = review(valid, 'merchant-issuer');
  assert.deepEqual(result.blocked, []);
  assert.ok(!JSON.stringify(result).includes('private-test-value'));
  assert.ok(review(valid).blocked.length);

  for (const mutate of [
    candidate => candidate.resource_changes.pop(),
    candidate => candidate.resource_changes.push(change('aws_db_instance', ['update'])),
    candidate => { candidate.resource_changes[0].change.actions = ['delete', 'create']; },
    candidate => { candidate.resource_changes[0].change.after.source_code_hash = 'different-package'; },
    candidate => { candidate.resource_changes[0].change.after.environment[0].variables.DB_HOST = 'other-host'; },
    candidate => { candidate.resource_changes[0].change.after_unknown.role = true; },
    candidate => { candidate.resource_changes[0].change.after.environment[0].variables[issuerVariable] = hostname + 'Other'; },
    candidate => { candidate.resource_changes[1].change.after_unknown.function_version = false; },
    candidate => { candidate.resource_changes[1].change.after.routing_config = [{ additional_version_weights: { 5: 0.1 } }]; },
    candidate => { delete candidate.planned_values.outputs.preview_merchant_identity; },
  ]) {
    const invalid = structuredClone(valid);
    mutate(invalid);
    assert.ok(review(invalid, 'merchant-issuer').blocked.length);
  }

  const fixture = planFixture('001961766018', { args: ['--merchant-issuer'], plan: valid });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.result.stdout.includes('private-test-value'));
    assert.ok(!fixture.trace.includes('terraform apply'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }

  const code = structuredClone(valid);
  const [codeLambda] = code.resource_changes;
  codeLambda.change.after.environment = structuredClone(codeLambda.change.before.environment);
  codeLambda.change.after.source_code_hash = Buffer.alloc(32, 42).toString('base64');
  assert.deepEqual(review(code, 'merchant-code').blocked, []);
  assert.ok(review(code, 'merchant-issuer').blocked.length);
  assert.ok(review(code).blocked.length);
  assert.ok(review(valid, 'merchant-code').blocked.length);

  for (const mutate of [
    candidate => { candidate.resource_changes[0].change.after.source_code_hash = codeLambda.change.before.source_code_hash; },
    candidate => { candidate.resource_changes[0].change.after.environment[0].variables[issuerVariable] = issuer; },
    candidate => { candidate.resource_changes[0].change.after.role = 'other-role'; },
    candidate => { candidate.resource_changes[1].change.after_unknown.function_version = false; },
    candidate => candidate.resource_changes.push(change('aws_db_instance', ['update'])),
  ]) {
    const invalid = structuredClone(code);
    mutate(invalid);
    assert.ok(review(invalid, 'merchant-code').blocked.length);
  }

  const bootstrap = change('aws_lambda_function', ['update'], 'aws_lambda_function.db_bootstrap[0]');
  const runner = 'zayvi-preview-db-bootstrap';
  const oldDigest = Buffer.alloc(32, 1).toString('base64');
  const newDigest = Buffer.alloc(32, 2).toString('base64');
  bootstrap.change.before = { function_name: runner, source_code_hash: oldDigest, role: 'same-role' };
  bootstrap.change.after = { ...bootstrap.change.before, source_code_hash: newDigest };
  const invocation = change('aws_lambda_invocation', ['delete', 'create'], 'aws_lambda_invocation.db_bootstrap[0]');
  invocation.change.before = {
    function_name: runner, input: '{"action":"merchant-registration-bootstrap"}',
    triggers: { package_sha256: oldDigest, database_id: 'same-db', merchant_bootstrap: 'true' },
  };
  invocation.change.after = {
    ...invocation.change.before, triggers: { ...invocation.change.before.triggers, package_sha256: newDigest },
  };
  const release = plan(...code.resource_changes, bootstrap, invocation);
  assert.deepEqual(review(release, 'merchant-runtime-release').blocked, []);
  for (const mutate of [
    changes => changes.pop(),
    changes => changes.push(change('aws_cognito_user_pool', ['update'])),
    changes => { changes[2].change.after.role = 'different-role'; },
    changes => { changes[3].change.after.triggers.database_id = 'another-db'; },
    changes => { changes[3].change.after.triggers.package_sha256 = oldDigest; },
    changes => { changes[3].change.after.input = '{"action":"bootstrap"}'; },
  ]) {
    const invalid = structuredClone(release);
    mutate(invalid.resource_changes);
    assert.ok(review(invalid, 'merchant-runtime-release').blocked.length);
  }
  const releasePlan = planFixture('001961766018', { args: ['--merchant-runtime-release'], plan: release });
  try {
    assert.equal(releasePlan.result.status, 0, releasePlan.result.stdout + releasePlan.result.stderr);
    assert.ok(releasePlan.trace.includes('-var=enable_merchant_db_bootstrap=true'));
    assert.ok(releasePlan.trace.includes('-var=enable_preview_merchant_managed_login=true'));
    assert.ok(!releasePlan.trace.includes('terraform apply'));
    assert.ok(!releasePlan.trace.includes('get-secret-value'));
  } finally {
    rmSync(releasePlan.root, { recursive: true, force: true });
  }

  const webhook = change('aws_lambda_function', ['update'], 'aws_lambda_function.kredal_webhook[0]');
  const webhookVariables = { COMMERCE_LAMBDA_NAME: 'zayvi-preview-api', KREDAL_WEBHOOK_SECRET_ARN: 'existing-arn' };
  webhook.change.before = {
    function_name: 'zayvi-preview-kredal-webhook', source_code_hash: oldDigest,
    environment: [{ variables: webhookVariables }], role: 'same-role',
  };
  webhook.change.after = {
    ...webhook.change.before, source_code_hash: newDigest,
    environment: [{ variables: { ...webhookVariables, MERCHANT_TEST_CHECKOUT_WEBHOOK: 'true' } }],
  };
  const checkoutRelease = plan(...release.resource_changes, webhook);
  assert.deepEqual(review(checkoutRelease, 'merchant-checkout-release').blocked, []);
  for (const mutate of [
    change => { change.after.role = 'different-role'; },
    change => { change.after.environment[0].variables.KREDAL_WEBHOOK_SECRET_ARN = 'different-arn'; },
    change => { change.after.environment[0].variables.COMMERCE_LAMBDA_NAME = 'other-lambda'; },
    change => { change.after.environment[0].variables.MERCHANT_TEST_CHECKOUT_WEBHOOK = 'false'; },
  ]) {
    const invalid = structuredClone(checkoutRelease);
    mutate(invalid.resource_changes.at(-1).change);
    assert.ok(review(invalid, 'merchant-checkout-release').blocked.length);
  }
  const recovery = plan(
    { ...lambda, change: { actions: ['no-op'], after: { function_name: functionName, version: '7', source_code_hash: newDigest } } },
    { ...alias, change: { actions: ['no-op'], after: { name: 'live', function_name: functionName, function_version: '7' } } },
    bootstrap,
    { ...invocation, change: { actions: ['create'], before: null, after: {
      ...invocation.change.after, triggers: { ...invocation.change.after.triggers, database_id: 'db-ZJTBUY6XS6HUOBXVNKDGAUNOJQ' },
    } } },
    webhook,
  );
  assert.deepEqual(review(recovery, 'merchant-checkout-recovery').blocked, []);
  for (const mutate of [
    changes => { changes[0].change.actions = ['update']; },
    changes => { changes[1].change.after.function_version = '6'; },
    changes => { changes[3].change.after.triggers.database_id = 'other-db'; },
    changes => { changes[3].change.after.qualifier = '6'; },
    changes => { changes[3].change.actions = ['delete', 'create']; },
  ]) {
    const invalid = structuredClone(recovery);
    mutate(invalid.resource_changes);
    assert.ok(review(invalid, 'merchant-checkout-recovery').blocked.length);
  }
  const checkoutPlan = planFixture('001961766018', { args: ['--merchant-checkout-release'], plan: checkoutRelease });
  try {
    assert.equal(checkoutPlan.result.status, 0, checkoutPlan.result.stdout + checkoutPlan.result.stderr);
    assert.ok(checkoutPlan.trace.includes('-var=enable_preview_merchant_checkout_webhook=true'));
    assert.ok(!checkoutPlan.trace.includes('terraform apply'));
  } finally {
    rmSync(checkoutPlan.root, { recursive: true, force: true });
  }

  const codePlan = planFixture('001961766018', { args: ['--merchant-code'], plan: code });
  try {
    assert.equal(codePlan.result.status, 0, codePlan.result.stdout + codePlan.result.stderr);
    assert.ok(!codePlan.trace.includes('terraform apply'));
  } finally {
    rmSync(codePlan.root, { recursive: true, force: true });
  }

});

test('merchant callback plan allows only an in-place update of the dedicated client callbacks', () => {
  const origin = 'https://preview.zayvi.store';
  const signup = origin + '/api/owner/registration/callback';
  const previous = origin + '/api/owner/auth/callback';
  const signIn = origin + '/api/merchant/auth/callback';
  const address = 'aws_cognito_user_pool_client.preview_merchants[0]';
  const client = change('aws_cognito_user_pool_client', ['update'], address);
  const fields = {
    name: 'zayvi-preview-merchant-web',
    id: 'merchant123',
    user_pool_id: 'eu-west-2_Merchants',
    default_redirect_uri: signup,
    enable_token_revocation: true,
  };
  client.change.before = { ...fields, callback_urls: [previous, signup] };
  client.change.after = { ...fields, callback_urls: [signIn, signup] };
  client.change.after_unknown = { callback_urls: [false, false] };
  const valid = {
    ...plan(client),
    planned_values: { outputs: { preview_merchant_identity: {
      value: { client_id: fields.id, user_pool_id: fields.user_pool_id },
    } } },
  };
  assert.deepEqual(review(valid, 'merchant-callbacks').blocked, []);
  assert.ok(review(valid).blocked.length);
  assert.ok(review(valid, 'merchant-identity').blocked.length);
  const signupOnly = structuredClone(valid);
  signupOnly.resource_changes[0].change.before.callback_urls = [signup];
  assert.deepEqual(review(signupOnly, 'merchant-callbacks').blocked, []);

  for (const mutate of [
    candidate => { candidate.resource_changes[0].address = 'aws_cognito_user_pool_client.preview_owners[0]'; },
    candidate => { candidate.resource_changes[0].change.actions = ['delete', 'create']; },
    candidate => { candidate.resource_changes[0].change.after.callback_urls.push(previous); },
    candidate => { candidate.resource_changes[0].change.after.callback_urls = [signup]; },
    candidate => { candidate.resource_changes[0].change.after.callback_urls = [signup, signup]; },
    candidate => { candidate.resource_changes[0].change.after.enable_token_revocation = false; },
    candidate => { candidate.resource_changes[0].change.after_unknown.callback_urls = [false, true]; },
    candidate => { candidate.planned_values.outputs.preview_merchant_identity.value.client_id = 'foreign'; },
    candidate => candidate.resource_changes.push(change('aws_lambda_function', ['update'])),
  ]) {
    const invalid = structuredClone(valid);
    mutate(invalid);
    assert.ok(review(invalid, 'merchant-callbacks').blocked.length);
  }

  const fixture = planFixture('001961766018', { args: ['--merchant-callbacks'], plan: valid });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.trace.includes('terraform apply'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('merchant managed login permits only the Essentials tier and managed login version changes', () => {
  const poolId = 'eu-west-2_Merchants';
  const domainPrefix = 'zayvi-preview-merchants-001961766018';
  const pool = change('aws_cognito_user_pool', ['update'], 'aws_cognito_user_pool.preview_merchants[0]');
  const domain = change('aws_cognito_user_pool_domain', ['update'], 'aws_cognito_user_pool_domain.preview_merchants[0]');
  pool.change.before = { id: poolId, name: 'zayvi-preview-merchants', user_pool_tier: 'LITE', mfa_configuration: 'ON' };
  pool.change.after = { ...pool.change.before, user_pool_tier: 'ESSENTIALS' };
  domain.change.before = { user_pool_id: poolId, domain: domainPrefix, managed_login_version: 1 };
  domain.change.after = { ...domain.change.before, managed_login_version: 2 };
  const valid = {
    ...plan(pool, domain),
    planned_values: { outputs: { preview_merchant_identity: { value: {
      user_pool_id: poolId, domain_prefix: domainPrefix, origin: 'https://preview.zayvi.store',
    } } } },
  };
  assert.deepEqual(review(valid, 'merchant-managed-login').blocked, []);
  assert.ok(review(valid).blocked.length);
  const recovery = structuredClone(valid);
  recovery.resource_changes[0].change.actions = ['no-op'];
  recovery.resource_changes[0].change.before.user_pool_tier = 'ESSENTIALS';
  assert.deepEqual(review(recovery, 'merchant-managed-login').blocked, []);

  for (const mutate of [
    candidate => { candidate.resource_changes.pop(); },
    candidate => { candidate.resource_changes[0].change.after.user_pool_tier = 'PLUS'; },
    candidate => { candidate.resource_changes[0].change.after.mfa_configuration = 'OFF'; },
    candidate => { candidate.resource_changes[0].change.after_unknown = { mfa_configuration: true }; },
    candidate => { candidate.resource_changes[0].previous_address = 'aws_cognito_user_pool.preview_owners[0]'; },
    candidate => { candidate.resource_changes[1].change.actions = ['delete', 'create']; },
    candidate => { candidate.resource_changes[1].change.after.domain = 'different-domain'; },
    candidate => { candidate.resource_changes[1].change.before.user_pool_id = 'eu-west-2_OtherPool'; },
    candidate => candidate.resource_changes.push(change('aws_lambda_function', ['update'])),
  ]) {
    const invalid = structuredClone(valid);
    mutate(invalid);
    assert.ok(review(invalid, 'merchant-managed-login').blocked.length);
  }

  const fixture = planFixture('001961766018', { args: ['--merchant-managed-login'], plan: valid });
  try {
    assert.equal(fixture.result.status, 0, fixture.result.stdout + fixture.result.stderr);
    assert.ok(!fixture.trace.includes('terraform apply'));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('branded sign-in scope adds only the fixed domain on the existing merchant pool', () => {
  const pool = change('aws_cognito_user_pool', ['no-op'], 'aws_cognito_user_pool.preview_merchants[0]');
  pool.change.after = { id: 'eu-west-2_Merchants', name: 'zayvi-preview-merchants' };
  const domain = change('aws_cognito_user_pool_domain', ['create'], 'aws_cognito_user_pool_domain.preview_merchants_branded[0]');
  domain.change.after = {
    domain: 'login-preview.zayvi.store',
    user_pool_id: pool.change.after.id,
    certificate_arn: 'arn:aws:acm:us-east-1:001961766018:certificate/11111111-1111-1111-1111-111111111111',
    managed_login_version: 2,
  };
  assert.deepEqual(review(plan(pool, domain), 'merchant-branded-login').blocked, []);
  assert.ok(review(plan(pool, domain, change('aws_lambda_function', ['update'])), 'merchant-branded-login').blocked.length);
  for (const changes of [{ domain: 'login.zayvi.store' }, { user_pool_id: 'eu-west-2_Owner' }, { managed_login_version: 1 }]) {
    const other = structuredClone(domain);
    Object.assign(other.change.after, changes);
    assert.ok(review(plan(pool, other), 'merchant-branded-login').blocked.length);
  }
});

test('Kredal ingress forwards only signed merchant paid events and fails when Preview cannot confirm', async () => {
  const secret = 'test-signing-secret';
  const exports = {};
  const timestamp = Math.floor(Date.now() / 1000);
  const event = { id: 'evt_ola', type: 'payment.paid', livemode: false, sequence: 1,
    data: { reference: 'zayvi-test-26b03858-7d0d-42bf-840f-7c30e14d9f97', id: 'rq_ola', connection_id: 'kc_ola' } };
  const source = readFileSync(path.join(__dirname, '../kredal-webhook/index.js'), 'utf8');
  let relayed = 0, legacy = 0, relayResponse = { status: 200, received: true };
  const request = (payload) => {
    const body = JSON.stringify(payload, null, 2);
    const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
    return { rawPath: '/api/payments/kredal/webhook', routeKey: 'POST /api/payments/kredal/webhook',
      requestContext: { http: { method: 'POST' } }, headers: { 'x-kredal-signature': `t=${timestamp},v1=${signature}` }, body };
  };
  const relayToken = 'unique-webhook-test-token';
  const env = { MERCHANT_TEST_CHECKOUT_WEBHOOK: 'true', ZAYVI_PREVIEW_RELAY_SECRET_ARN: 'relay-secret' };
  runInNewContext(source, {
    exports, Buffer, AbortSignal, process: { env }, console: { info() {}, warn() {}, error() {} },
    require(id) {
      if (id === './kredal-signature.cjs') return require('../../lib/kredal-signature.cjs');
      if (id === '@aws-sdk/client-secrets-manager') return {
        GetSecretValueCommand: class { constructor({ SecretId }) { this.id = SecretId; } },
        SecretsManagerClient: class { async send(command) {
          return { SecretString: command.id === 'relay-secret' ? relayToken : secret };
        } },
      };
      if (id === '@aws-sdk/client-lambda') return {
        InvokeCommand: class {},
        LambdaClient: class { async send() {
          legacy++;
          return { Payload: Buffer.from(JSON.stringify({ statusCode: 200, body: '{"applied":true}' })) };
        } },
      };
      throw new Error('Unexpected dependency');
    },
    async fetch(url, options) {
      assert.equal(url, 'https://preview.zayvi.store/api/payments/kredal/merchant-test');
      assert.equal(options.redirect, 'error');
      assert.equal(options.body, request(event).body);
      assert.equal(options.headers['x-vercel-protection-bypass'], relayToken);
      assert.equal(options.headers['x-kredal-signature'], request(event).headers['x-kredal-signature']);
      relayed++;
      return { status: relayResponse.status, async json() { return relayResponse; } };
    },
  });
  assert.equal((await exports.handler(request(event))).statusCode, 200);
  assert.equal(relayed, 1);
  assert.equal(legacy, 0);
  assert.equal((await exports.handler({ ...request(event), body: '{}' })).statusCode, 401);
  assert.equal((await exports.handler(request({ ...event, livemode: true }))).statusCode, 400);
  assert.equal(relayed, 1);
  assert.equal((await exports.handler(request({ ...event, data: { ...event.data, reference: 'legacy-order' } }))).statusCode, 200);
  assert.equal(legacy, 1);
  relayResponse = { status: 200 };
  assert.equal((await exports.handler(request(event))).statusCode, 502);
  env.MERCHANT_TEST_CHECKOUT_WEBHOOK = 'false';
  assert.equal((await exports.handler(request(event))).statusCode, 200);
  assert.equal(legacy, 2);
});

test('checkout relay scope permits only the webhook code and its exact new secret read grant', () => {
  const arn = 'arn:aws:secretsmanager:eu-west-2:001961766018:secret:zayvi/preview/kredal-vercel-relay-AbCd12';
  const role = 'zayvi-preview-kredal-webhook';
  const webhook = change('aws_lambda_function', ['update'], 'aws_lambda_function.kredal_webhook[0]');
  const vars = { MERCHANT_TEST_CHECKOUT_WEBHOOK: 'true', KREDAL_WEBHOOK_SECRET_ARN: 'existing-signing-secret' };
  webhook.change.before = { function_name: role, source_code_hash: 'previous', environment: [{ variables: vars }] };
  webhook.change.after = { ...webhook.change.before, source_code_hash: Buffer.alloc(32, 3).toString('base64'),
    environment: [{ variables: { ...vars, ZAYVI_PREVIEW_RELAY_SECRET_ARN: arn } }] };
  const permission = change('aws_iam_role_policy', ['create'], 'aws_iam_role_policy.kredal_preview_relay_secret[0]');
  permission.change.before = null;
  permission.change.after = { role, name: 'zayvi-preview-kredal-relay-secret', policy: JSON.stringify({
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Action: 'secretsmanager:GetSecretValue', Resource: arn }],
  }) };
  const valid = plan(webhook, permission);
  assert.deepEqual(review(valid, 'merchant-checkout-relay').blocked, []);
  for (const mutate of [
    items => { items[0].change.after.environment[0].variables.KREDAL_WEBHOOK_SECRET_ARN = 'replacement'; },
    items => { items[1].change.after.policy = items[1].change.after.policy.replace(arn, '*'); },
    items => { items[1].change.after.role = 'other-role'; },
    items => { items.push(change('aws_lambda_function', ['update'])); },
  ]) {
    const invalid = structuredClone(valid);
    mutate(invalid.resource_changes);
    assert.ok(review(invalid, 'merchant-checkout-relay').blocked.length);
  }
});

test('Kredal reconciliation preserves refunds across stale statuses from either record', () => {
  const { isKredalRefundRegression, mapKredalPaymentState } = require('../lambda/kredal-payment-state');
  const mappedStatus = payment_state => mapKredalPaymentState({ payment_state }).orderPaymentStatus;
  for (const stale of ['created', 'pending', 'succeeded', 'failed', 'expired', 'cancelled']) {
    assert.ok(isKredalRefundRegression('partially_refunded', 'captured', mappedStatus(stale)), stale);
    assert.ok(isKredalRefundRegression('paid', 'refunded', mappedStatus(stale)), stale);
  }
  assert.ok(isKredalRefundRegression('partially_refunded', 'refunded', mappedStatus('partially_refunded')));
  assert.equal(isKredalRefundRegression('partially_refunded', 'partially_refunded', mappedStatus('refunded')), false);
  assert.equal(isKredalRefundRegression('refunded', 'refunded', mappedStatus('refunded')), false);
  assert.equal(isKredalRefundRegression('pending', 'pending', mappedStatus('succeeded')), false);
});

test('Square sandbox ledger records one payment and rejects mismatched orders', async () => {
  const { PGlite } = require('@electric-sql/pglite');
  const { recordSquareSandboxPayment } = require('../lambda/square-sandbox-ledger');
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE commerce_orders (
        id text PRIMARY KEY, tenant_id text, order_number text, order_status text,
        payment_status text, total numeric(20,4), source text, market_code text,
        currency_code text, updated_at timestamptz
      );
      CREATE TABLE commerce_payment_attempts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id text, order_id text,
        provider text, idempotency_key text, provider_reference text, status text,
        amount numeric(20,4), currency_code text, provider_payload jsonb,
        created_at timestamptz DEFAULT now(),
        UNIQUE (tenant_id, provider, idempotency_key),
        UNIQUE (tenant_id, provider, provider_reference)
      );
      INSERT INTO commerce_orders VALUES
        ('a', 'zayvi', 'GB-ORDER-1', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP'),
        ('b', 'zayvi', 'GB-ORDER-2', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP'),
        ('c', 'zayvi', 'LIVE-ORDER', 'draft', 'unpaid', 61.95, 'storefront', 'GB', 'GBP'),
        ('d', 'other', 'OTHER-ORDER', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP');
    `);
    const input = { orderNumber: 'GB-ORDER-1', squareOrderId: 'square-order', paymentId: 'square-pay', amountMinor: 6195 };
    const record = changes => db.transaction(tx => recordSquareSandboxPayment(tx, 'zayvi', { ...input, ...changes }));
    await assert.rejects(record({ amountMinor: 6194 }), { statusCode: 409 });
    await assert.rejects(record({ orderNumber: 'LIVE-ORDER' }), { statusCode: 409 });
    await assert.rejects(record({ orderNumber: 'OTHER-ORDER' }), { statusCode: 409 });
    assert.deepEqual(await record({}), { recorded: true });
    assert.deepEqual(await record({}), { recorded: true });
    await assert.rejects(record({ orderNumber: 'GB-ORDER-2' }), { statusCode: 409 });
    await assert.rejects(record({ paymentId: 'different-payment' }), { statusCode: 409 });
    const attempts = await db.query("SELECT order_id, provider_reference, status, amount::text FROM commerce_payment_attempts");
    assert.deepEqual(attempts.rows, [{ order_id: 'a', provider_reference: 'square-pay', status: 'captured', amount: '61.9500' }]);
    const orders = await db.query("SELECT id, order_status, payment_status FROM commerce_orders ORDER BY id");
    assert.deepEqual(orders.rows.map(row => [row.order_status, row.payment_status]), [
      ['confirmed', 'paid'], ['draft', 'unpaid'], ['draft', 'unpaid'], ['draft', 'unpaid'],
    ]);
  } finally {
    await db.close();
  }
});
