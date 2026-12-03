const fs = require('node:fs');
const { isDeepStrictEqual } = require('node:util');

const identityTypes = ['aws_cognito_user_pool', 'aws_cognito_user_pool_client', 'aws_cognito_user_pool_domain', 'aws_cognito_resource_server'];
const identityScopes = new Map([
  ['owner-identity', 'preview_owners'],
  ['merchant-identity', 'preview_merchants'],
].map(([scope, name]) => [scope, new Map(identityTypes.map(type => [`${type}.${name}[0]`, type]))]));
const merchantResources = new Map([
  ['aws_security_group.merchant_registration', 'aws_security_group'],
  ['aws_security_group.merchant_proof_endpoint', 'aws_security_group'],
  ['aws_vpc_security_group_egress_rule.merchant_to_database', 'aws_vpc_security_group_egress_rule'],
  ['aws_vpc_security_group_ingress_rule.database_from_merchant', 'aws_vpc_security_group_ingress_rule'],
  ['aws_vpc_security_group_egress_rule.merchant_to_proof_endpoint', 'aws_vpc_security_group_egress_rule'],
  ['aws_vpc_security_group_ingress_rule.proof_endpoint_from_merchant', 'aws_vpc_security_group_ingress_rule'],
  ['aws_iam_role.merchant_registration', 'aws_iam_role'],
  ['aws_vpc_endpoint.merchant_proof', 'aws_vpc_endpoint'],
  ['aws_cloudwatch_log_group.merchant_registration', 'aws_cloudwatch_log_group'],
  ['aws_iam_role_policy.merchant_registration_vpc', 'aws_iam_role_policy'],
  ['aws_iam_role_policy.merchant_registration_access', 'aws_iam_role_policy'],
  ['aws_lambda_function.merchant_registration', 'aws_lambda_function'],
  ['aws_lambda_alias.merchant_registration', 'aws_lambda_alias'],
  ['aws_iam_role.merchant_vercel', 'aws_iam_role'],
  ['aws_iam_role_policy.merchant_invoke', 'aws_iam_role_policy'],
].map(([address, type]) => [address + '["preview"]', type]));

const bootstrapResources = new Set([
  'aws_security_group.db_bootstrap[0]', 'aws_security_group.secrets_endpoint[0]',
  'aws_vpc_security_group_egress_rule.bootstrap_to_database[0]',
  'aws_vpc_security_group_ingress_rule.database_from_bootstrap[0]',
  'aws_vpc_security_group_egress_rule.bootstrap_to_secrets_endpoint[0]',
  'aws_vpc_security_group_ingress_rule.secrets_endpoint_from_bootstrap[0]',
  'aws_vpc_endpoint.secretsmanager[0]', 'aws_iam_role.db_bootstrap[0]',
  'aws_cloudwatch_log_group.db_bootstrap[0]', 'aws_iam_role_policy.db_bootstrap_logs[0]',
  'aws_iam_role_policy.db_bootstrap_vpc[0]', 'aws_iam_role_policy.db_bootstrap_secret[0]',
  'aws_lambda_function.db_bootstrap[0]', 'aws_lambda_invocation.db_bootstrap[0]',
]);
const bootstrapFunction = 'aws_lambda_function.db_bootstrap[0]';
const bootstrapInvocation = 'aws_lambda_invocation.db_bootstrap[0]';
const merchantFunction = 'aws_lambda_function.merchant_registration["preview"]';
const kredalWebhookFunction = 'aws_lambda_function.kredal_webhook[0]';
const checkoutWebhookFlag = 'MERCHANT_TEST_CHECKOUT_WEBHOOK';
const merchantAlias = 'aws_lambda_alias.merchant_registration["preview"]';
const issuerVariable = 'ZAYVI_MERCHANT_PROVIDER_ISSUER';
const issuerPattern = /^https:\/\/cognito-idp\.eu-west-2\.amazonaws\.com\/eu-west-2_[A-Za-z0-9]+$/;
const versionFields = new Set(['version', 'last_modified', 'qualified_arn', 'qualified_invoke_arn', 'source_code_size']);

function hasUnknownValue(value) {
  if (value === true) return true;
  return !!value && typeof value === 'object' && Object.values(value).some(hasUnknownValue);
}

function omitFields(values, fields) {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([key]) => !fields.has(key)));
}

function environmentWithIssuerRemoved(values) {
  const environment = values?.environment;
  if (!Array.isArray(environment) || environment.length !== 1 || !environment[0]?.variables) return null;
  const { [issuerVariable]: issuer, ...variables } = environment[0].variables;
  return { issuer, environment: [{ ...environment[0], variables }] };
}

function reviewMerchantLambdaUpdate(plan, changes, blocked, scope) {
  const lambda = changes.find(item => item.address === merchantFunction && item.type === 'aws_lambda_function');
  const alias = changes.find(item => item.address === merchantAlias && item.type === 'aws_lambda_alias');
  if (changes.length !== 2 || !lambda || !alias ||
      lambda.change.actions.join('/') !== 'update' || alias.change.actions.join('/') !== 'update') {
    blocked.push('Expected only in-place updates to the dedicated merchant Lambda and its live alias.');
    return;
  }

  const { before, after, after_unknown: lambdaUnknown } = lambda.change;
  const lambdaFields = new Set(versionFields);
  const updateIssuer = scope === 'merchant-issuer';
  let expectedChange;
  if (updateIssuer) {
    const issuer = plan.planned_values?.outputs?.preview_merchant_identity?.value?.issuer;
    const previous = environmentWithIssuerRemoved(before);
    const next = environmentWithIssuerRemoved(after);
    lambdaFields.add('environment');
    expectedChange = typeof issuer === 'string' && issuerPattern.test(issuer) &&
      previous && next && previous.issuer !== issuer && next.issuer === issuer &&
      typeof previous.issuer === 'string' && issuerPattern.test(previous.issuer) &&
      isDeepStrictEqual(previous.environment, next.environment);
  } else {
    lambdaFields.add('source_code_hash');
    expectedChange = /^[A-Za-z0-9+/]{43}=$/.test(after?.source_code_hash ?? '') &&
      typeof before?.source_code_hash === 'string' && before.source_code_hash !== after.source_code_hash;
  }

  if (!expectedChange ||
      before?.function_name !== 'zayvi-preview-merchant-registration' || after?.publish !== true ||
      typeof after.source_code_hash !== 'string' || !after.source_code_hash ||
      !isDeepStrictEqual(omitFields(before, lambdaFields), omitFields(after, lambdaFields)) ||
      hasUnknownValue(omitFields(lambdaUnknown, versionFields))) {
    blocked.push(updateIssuer
      ? 'The merchant Lambda update must change only its issuer to the dedicated Preview merchant pool.'
      : 'The merchant Lambda update must change only the code archive hash.');
  }

  const aliasFields = new Set(['function_version']);
  const oldAlias = alias.change.before;
  const newAlias = alias.change.after;
  if (oldAlias?.name !== 'live' || oldAlias?.function_name !== 'zayvi-preview-merchant-registration' ||
      !/^\d+$/.test(oldAlias?.function_version ?? '') ||
      !isDeepStrictEqual(omitFields(oldAlias, aliasFields), omitFields(newAlias, aliasFields)) ||
      hasUnknownValue(omitFields(alias.change.after_unknown, aliasFields)) ||
      lambdaUnknown?.version !== true || alias.change.after_unknown?.function_version !== true) {
    blocked.push('The live alias must advance from its current version to the newly published merchant Lambda version.');
  }
}


function reviewMerchantCallbacks(plan, changes, blocked) {
  const [client] = changes;
  if (changes.length !== 1 || client.address !== 'aws_cognito_user_pool_client.preview_merchants[0]' ||
      client.type !== 'aws_cognito_user_pool_client' || client.change.actions.join('/') !== 'update') {
    blocked.push('Expected only an in-place update to the dedicated Preview merchant Cognito client.');
    return;
  }

  const origin = 'https://preview.zayvi.store';
  const signup = origin + '/api/owner/registration/callback';
  const signIn = origin + '/api/merchant/auth/callback';
  const legacy = origin + '/api/owner/auth/callback';
  const { before, after, after_unknown: unknown } = client.change;
  const identity = plan.planned_values?.outputs?.preview_merchant_identity?.value;
  const callbackFields = new Set(['callback_urls']);
  const sameCallbacks = (actual, expected) => Array.isArray(actual) &&
    actual.length === expected.length && expected.every(url => actual.includes(url));

  if (before?.name !== 'zayvi-preview-merchant-web' ||
      !/^eu-west-2_[A-Za-z0-9]+$/.test(before?.user_pool_id ?? '') ||
      !/^[a-z0-9]+$/.test(before?.id ?? '') ||
      identity?.user_pool_id !== before.user_pool_id || identity?.client_id !== before.id ||
      before.default_redirect_uri !== signup ||
      (!sameCallbacks(before.callback_urls, [signup, legacy]) && !sameCallbacks(before.callback_urls, [signup])) ||
      !sameCallbacks(after?.callback_urls, [signup, signIn]) ||
      !isDeepStrictEqual(omitFields(before, callbackFields), omitFields(after, callbackFields)) ||
      hasUnknownValue(unknown)) {
    blocked.push('The client update must set only the exact Preview merchant signup and sign-in callback URLs.');
  }
}

function reviewMerchantManagedLogin(plan, resources, changes, blocked) {
  const poolType = 'aws_cognito_user_pool';
  const domainType = 'aws_cognito_user_pool_domain';
  const addresses = new Map([
    [poolType, `${poolType}.preview_merchants[0]`],
    [domainType, `${domainType}.preview_merchants[0]`],
  ]);
  if (!changes.length || changes.some(item =>
    item.address !== addresses.get(item.type) || item.change.actions.join('/') !== 'update')) {
    blocked.push('Expected only in-place updates to the existing Preview merchant pool and domain.');
    return;
  }

  const identity = plan.planned_values?.outputs?.preview_merchant_identity?.value;
  const pool = resources.find(item => item.address === addresses.get(poolType));
  const domain = resources.find(item => item.address === addresses.get(domainType));
  const poolId = pool?.change.before?.id;
  const domainPrefix = domain?.change.before?.domain;
  if (!/^eu-west-2_[A-Za-z0-9]+$/.test(poolId ?? '') ||
      pool.change.before.name !== 'zayvi-preview-merchants' ||
      !domainPrefix || domain.change.before.user_pool_id !== poolId ||
      identity?.user_pool_id !== poolId || identity?.domain_prefix !== domainPrefix ||
      identity?.origin !== 'https://preview.zayvi.store') {
    blocked.push('The planned pool and domain must match the existing Preview merchant identity.');
    return;
  }

  for (const [item, type, field, oldValue, newValue] of [
    [pool, poolType, 'user_pool_tier', 'LITE', 'ESSENTIALS'],
    [domain, domainType, 'managed_login_version', 1, 2],
  ]) {
    const { actions, before, after, after_unknown: unknown, importing } = item.change;
    const action = actions.join('/');
    const allowedFields = new Set([field]);
    if (item.mode !== 'managed' || item.type !== type || item.previous_address || importing ||
        after?.[field] !== newValue || hasUnknownValue(unknown) ||
        !isDeepStrictEqual(omitFields(before, allowedFields), omitFields(after, allowedFields)) ||
        !((action === 'update' && before[field] === oldValue) ||
          (action === 'no-op' && before[field] === newValue))) {
      blocked.push(`${item.address}: permit only ${field} moving from ${oldValue} to ${newValue} or already at ${newValue}.`);
    }
  }
}

function merchantBootstrap(item) {
  if (item.address !== bootstrapInvocation) return false;
  try { return JSON.parse(item.change.after?.input).action === 'merchant-registration-bootstrap'; }
  catch { return false; }
}

function reviewMerchantRuntimeRelease(plan, changes, blocked, recovery = false) {
  const bootstrap = changes.find(item => item.address === bootstrapFunction && item.type === 'aws_lambda_function');
  const invocation = changes.find(item => item.address === bootstrapInvocation && item.type === 'aws_lambda_invocation');
  if (changes.length !== (recovery ? 2 : 4) || changes.some(item => item.mode !== 'managed' || item.previous_address || item.change.importing) ||
      !bootstrap || !invocation || bootstrap.change.actions.join('/') !== 'update' ||
      invocation.change.actions.join('/') !== (recovery ? 'create' : 'delete/create')) {
    blocked.push('Expected exactly the existing database runner, its invocation, the merchant Lambda and its live alias.');
    return;
  }

  if (!recovery) reviewMerchantLambdaUpdate(plan, changes.filter(item => item !== bootstrap && item !== invocation), blocked, 'merchant-code');
  const { before, after, after_unknown: unknown } = bootstrap.change;
  const archiveFields = new Set([...versionFields, 'source_code_hash']);
  const runnerName = 'zayvi-preview-db-bootstrap';
  const digest = after?.source_code_hash;
  if (before?.function_name !== runnerName || !/^[A-Za-z0-9+/]{43}=$/.test(digest ?? '') ||
      before.source_code_hash === digest ||
      !isDeepStrictEqual(omitFields(before, archiveFields), omitFields(after, archiveFields)) ||
      hasUnknownValue(omitFields(unknown, versionFields))) {
    blocked.push('The existing Preview database runner may change only its code archive hash.');
  }
  const oldInvocation = invocation.change.before;
  const newInvocation = invocation.change.after;
  const oldTriggers = oldInvocation?.triggers;
  const newTriggers = newInvocation?.triggers;
  const previousMatches = recovery
    ? oldInvocation === null && newTriggers?.database_id === 'db-ZJTBUY6XS6HUOBXVNKDGAUNOJQ'
    : oldInvocation?.function_name === runnerName &&
      oldInvocation?.input === newInvocation?.input && oldInvocation?.qualifier === newInvocation?.qualifier &&
      oldTriggers?.merchant_bootstrap === 'true' && Boolean(oldTriggers.database_id) &&
      oldTriggers.database_id === newTriggers?.database_id && oldTriggers.package_sha256 === before?.source_code_hash;
  if (!merchantBootstrap(invocation) || !previousMatches || newInvocation?.function_name !== runnerName ||
      newTriggers?.merchant_bootstrap !== 'true' || newTriggers?.package_sha256 !== digest ||
      (recovery && ((newInvocation.qualifier ?? '$LATEST') !== '$LATEST' ||
        (newInvocation.lifecycle_scope ?? 'CREATE_ONLY') !== 'CREATE_ONLY')) ||
      hasUnknownValue(omitFields(invocation.change.after_unknown, new Set(['id', 'result', 'terraform_key'])))) {
    blocked.push('The merchant migration invocation must keep its action and database and use the reviewed new runner archive.');
  }
}

function reviewMerchantCheckoutRelease(plan, changes, blocked, recovery) {
  const webhook = changes.find(item => item.address === kredalWebhookFunction);
  if (!webhook || webhook.type !== 'aws_lambda_function' || webhook.mode !== 'managed' ||
      webhook.previous_address || webhook.change.importing || webhook.change.actions.join('/') !== 'update') {
    blocked.push('Expected an in-place update to the existing Preview Kredal webhook.');
    return;
  }

  if (recovery) {
    const live = plan.resource_changes?.find(item => item.address === merchantAlias);
    const merchant = plan.resource_changes?.find(item => item.address === merchantFunction);
    const version = live?.change.after?.function_version;
    if (live?.change.actions.join('/') !== 'no-op' || merchant?.change.actions.join('/') !== 'no-op' ||
        live.change.after?.name !== 'live' || !/^\d+$/.test(version ?? '') ||
        live.change.after?.function_name !== 'zayvi-preview-merchant-registration' ||
        merchant.change.after?.function_name !== 'zayvi-preview-merchant-registration' ||
        merchant.change.after?.version !== version || !/^[A-Za-z0-9+/]{43}=$/.test(merchant.change.after?.source_code_hash ?? '')) {
      blocked.push('Recovery requires the existing Preview merchant Lambda and live alias to already match the reviewed version.');
    }
  }
  reviewMerchantRuntimeRelease(plan, changes.filter(item => item !== webhook), blocked, recovery);
  const { before, after, after_unknown: unknown } = webhook.change;
  const beforeEnv = before?.environment;
  const afterEnv = after?.environment;
  const fields = new Set([...versionFields, 'environment', 'source_code_hash']);
  const oldFlags = beforeEnv?.[0]?.variables;
  const newFlags = afterEnv?.[0]?.variables;
  if (before?.function_name !== 'zayvi-preview-kredal-webhook' ||
      !/^[A-Za-z0-9+/]{43}=$/.test(after?.source_code_hash ?? '') ||
      before.source_code_hash === after.source_code_hash || beforeEnv?.length !== 1 || afterEnv?.length !== 1 ||
      !oldFlags?.KREDAL_WEBHOOK_SECRET_ARN || oldFlags.COMMERCE_LAMBDA_NAME !== 'zayvi-preview-api' ||
      ![undefined, 'false'].includes(oldFlags[checkoutWebhookFlag]) || newFlags?.[checkoutWebhookFlag] !== 'true' ||
      !isDeepStrictEqual(omitFields(oldFlags, new Set([checkoutWebhookFlag])), omitFields(newFlags, new Set([checkoutWebhookFlag]))) ||
      !isDeepStrictEqual(omitFields(beforeEnv[0], new Set(['variables'])), omitFields(afterEnv[0], new Set(['variables']))) ||
      !isDeepStrictEqual(omitFields(before, fields), omitFields(after, fields)) ||
      hasUnknownValue(omitFields(unknown, versionFields))) {
    blocked.push('The Preview Kredal webhook may change only its code archive and enable merchant test confirmation.');
  }
}

function reviewMerchantCheckoutRelay(changes, blocked) {
  const webhook = changes.find(item => item.address === kredalWebhookFunction);
  const rolePolicy = changes.find(item => item.address === 'aws_iam_role_policy.kredal_preview_relay_secret[0]');
  if (changes.length !== 2 || !webhook || !rolePolicy ||
      changes.some(item => item.mode !== 'managed' || item.previous_address || item.change.importing) ||
      webhook.type !== 'aws_lambda_function' || webhook.change.actions.join('/') !== 'update' ||
      rolePolicy.type !== 'aws_iam_role_policy' || rolePolicy.change.actions.join('/') !== 'create') {
    blocked.push('Expected the existing Preview webhook update and one dedicated secret-read policy.');
    return;
  }
  const { before, after, after_unknown: unknown } = webhook.change;
  const oldVariables = before?.environment?.[0]?.variables;
  const variables = after?.environment?.[0]?.variables;
  const relayKey = 'ZAYVI_PREVIEW_RELAY_SECRET_ARN';
  const arn = variables?.[relayKey];
  const permittedFields = new Set([...versionFields, 'environment', 'source_code_hash']);
  if (before?.function_name !== 'zayvi-preview-kredal-webhook' ||
      !/^[A-Za-z0-9+/]{43}=$/.test(after?.source_code_hash ?? '') || before.source_code_hash === after.source_code_hash ||
      !/^arn:aws:secretsmanager:eu-west-2:001961766018:secret:zayvi\/preview\/kredal-vercel-relay-[A-Za-z0-9]{6}$/.test(arn ?? '') ||
      before?.environment?.length !== 1 || after?.environment?.length !== 1 ||
      oldVariables?.[relayKey] !== undefined || oldVariables?.[checkoutWebhookFlag] !== 'true' ||
      !isDeepStrictEqual(before.environment, [{ ...after.environment[0], variables: omitFields(variables, new Set([relayKey])) }]) ||
      !isDeepStrictEqual(omitFields(before, permittedFields), omitFields(after, permittedFields)) ||
      hasUnknownValue(omitFields(unknown, versionFields))) {
    blocked.push('The Preview webhook may change only its code and add the dedicated relay secret ARN.');
  }

  const policy = rolePolicy.change.after;
  let document;
  try { document = JSON.parse(policy?.policy); } catch { document = null; }
  if (policy?.role !== 'zayvi-preview-kredal-webhook' || policy?.name !== 'zayvi-preview-kredal-relay-secret' ||
      !isDeepStrictEqual(document, {
        Version: '2012-10-17',
        Statement: [{ Effect: 'Allow', Action: 'secretsmanager:GetSecretValue', Resource: arn }],
      }) || hasUnknownValue(omitFields(rolePolicy.change.after_unknown, new Set(['id', 'name_prefix'])))) {
    blocked.push('The webhook role may only receive read access to the dedicated Preview relay secret.');
  }
}

function reviewSquareWebhook(resources, changes, blocked) {
  const webhook = changes.find(item => item.address === kredalWebhookFunction);
  const route = changes.find(item => item.address === 'aws_apigatewayv2_route.square_webhook[0]');
  const permission = changes.find(item => item.address === 'aws_lambda_permission.square_webhook[0]');
  const find = address => resources.find(item => item.address === address)?.change?.after;
  const api = find('aws_apigatewayv2_api.http');
  const integration = find('aws_apigatewayv2_integration.kredal_webhook[0]');
  if (changes.length !== 3 || !webhook || !route || !permission ||
      changes.some(item => item.mode !== 'managed' || item.previous_address || item.change.importing) ||
      webhook.change.actions.join('/') !== 'update' ||
      route.change.actions.join('/') !== 'create' || permission.change.actions.join('/') !== 'create') {
    blocked.push('Expected only the Preview webhook Lambda code update and the Square route and invoke permission.');
    return;
  }

  const codeFields = new Set([...versionFields, 'source_code_hash']);
  const { before, after, after_unknown: unknown } = webhook.change;
  if (before?.function_name !== 'zayvi-preview-kredal-webhook' || !before.environment?.[0]?.variables?.ZAYVI_PREVIEW_RELAY_SECRET_ARN ||
      !/^[A-Za-z0-9+/]{43}=$/.test(after?.source_code_hash ?? '') || before.source_code_hash === after.source_code_hash ||
      !isDeepStrictEqual(omitFields(before, codeFields), omitFields(after, codeFields)) ||
      hasUnknownValue(omitFields(unknown, versionFields))) {
    blocked.push('The existing Preview webhook may change only its code archive and must already have a relay credential.');
  }

  const path = '/api/payments/square/webhook';
  const routeAfter = route.change.after;
  const permissionAfter = permission.change.after;
  if (!api?.id || !api.execution_arn || !integration?.id ||
      integration.api_id !== api.id || routeAfter?.api_id !== api.id ||
      routeAfter?.route_key !== 'POST ' + path || routeAfter?.authorization_type !== 'NONE' ||
      routeAfter?.target !== 'integrations/' + integration.id ||
      permissionAfter?.function_name !== before?.function_name ||
      permissionAfter?.principal !== 'apigateway.amazonaws.com' || permissionAfter?.action !== 'lambda:InvokeFunction' ||
      permissionAfter?.source_arn !== api.execution_arn + '/$default/POST' + path ||
      hasUnknownValue(omitFields(route.change.after_unknown, new Set(['id']))) ||
      hasUnknownValue(omitFields(permission.change.after_unknown, new Set(['id', 'statement_id_prefix'])))) {
    blocked.push('The Square POST route and invoke permission must point only to the existing Preview webhook integration.');
  }
}

function review(plan,scope='general') {
  const identityResources = identityScopes.get(scope);
  if(!identityResources && !['general','commerce-code','square-webhook','merchant-registration','merchant-db-bootstrap','merchant-runtime-release','merchant-checkout-release','merchant-checkout-recovery','merchant-checkout-relay','merchant-issuer','merchant-code','merchant-callbacks','merchant-managed-login','merchant-branded-login'].includes(scope))throw new Error('Unknown plan scope');
  if (!plan || (!Array.isArray(plan.resource_changes) && !(plan.format_version && plan.planned_values))) throw new Error('Expected Terraform plan JSON with resource_changes');
  const resources = plan.resource_changes || [];
  const changes = resources.filter(item => item.mode !== 'data' && item.change.actions.some(action => !['no-op', 'read'].includes(action)));
  const blocked = [], notes = [];
  if (plan.errored || plan.complete === false) blocked.push('Incomplete or errored plan; do not use a targeted or deferred plan for this deployment.');
  const summary = changes.map(item => ({ address: item.address, actions: item.change.actions }));
  if (scope === 'square-webhook') {
    reviewSquareWebhook(resources, changes, blocked);
    return { changes: summary, blocked, notes };
  }
  if (scope === 'commerce-code') {
    const [lambda] = changes;
    if (changes.length !== 1 || lambda.mode !== 'managed' || lambda.address !== 'aws_lambda_function.api' ||
        lambda.type !== 'aws_lambda_function' || lambda.change.actions.join('/') !== 'update' ||
        lambda.previous_address || lambda.change.importing) {
      blocked.push('Expected only an in-place code update to the Preview commerce Lambda.');
      return { changes: summary, blocked, notes };
    }

    const { before, after, after_unknown: unknown } = lambda.change;
    const codeFields = new Set([...versionFields, 'source_code_hash']);
    if (before?.function_name !== 'zayvi-preview-api' || before.publish !== false ||
        !/^[A-Za-z0-9+/]{43}=$/.test(after?.source_code_hash ?? '') ||
        typeof before.source_code_hash !== 'string' || before.source_code_hash === after.source_code_hash ||
        !isDeepStrictEqual(omitFields(before, codeFields), omitFields(after, codeFields)) ||
        hasUnknownValue(omitFields(unknown, versionFields))) {
      blocked.push('The Preview commerce Lambda update must change only the code archive hash.');
    }
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-callbacks') {
    reviewMerchantCallbacks(plan, changes, blocked);
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-branded-login') {
    const [domain] = changes;
    const after = domain?.change.after;
    const merchantPool = resources.find(item => item.address === 'aws_cognito_user_pool.preview_merchants[0]')?.change.after;
    if (changes.length !== 1 || domain?.address !== 'aws_cognito_user_pool_domain.preview_merchants_branded[0]' ||
        domain.change.actions.join('/') !== 'create' || after?.domain !== 'login-preview.zayvi.store' ||
        after?.managed_login_version !== 2 || merchantPool?.name !== 'zayvi-preview-merchants' ||
        !merchantPool.id || after?.user_pool_id !== merchantPool.id ||
        !/^arn:aws:acm:us-east-1:001961766018:certificate\/[0-9a-f-]{36}$/.test(after?.certificate_arn ?? '') ||
        domain.previous_address || domain.change.importing) {
      blocked.push('Expected only a new branded domain for the existing Preview merchant pool with an issued Preview account certificate.');
    }
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-managed-login') {
    reviewMerchantManagedLogin(plan, resources, changes, blocked);
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-checkout-relay') {
    reviewMerchantCheckoutRelay(changes, blocked);
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-checkout-release' || scope === 'merchant-checkout-recovery') {
    reviewMerchantCheckoutRelease(plan, changes, blocked, scope === 'merchant-checkout-recovery');
    notes.push('Verify the checkout database migration and merchant Lambda before testing the Preview webhook.');
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-runtime-release') {
    reviewMerchantRuntimeRelease(plan, changes, blocked);
    notes.push('Verify the database migration result and the merchant live alias before enabling web routes.');
    return { changes: summary, blocked, notes };
  }
  if (scope === 'merchant-issuer' || scope === 'merchant-code') {
    reviewMerchantLambdaUpdate(plan, changes, blocked, scope);
    return { changes: summary, blocked, notes };
  }
  for (const item of changes) {
    const actions = item.change.actions;
    if (scope === 'merchant-db-bootstrap') {
      const permitted = item.address === bootstrapInvocation
        ? merchantBootstrap(item) && (actions.join('/') === 'create' || actions.join('/') === 'delete/create')
        : actions.join('/') === 'create' || (item.address === 'aws_lambda_function.db_bootstrap[0]' && actions.join('/') === 'update');
      if (!bootstrapResources.has(item.address) || !permitted) {
        blocked.push(`${item.address}: changes outside the temporary merchant database runner are not permitted`);
      }
      continue;
    }
    if (merchantBootstrap(item)) blocked.push(`${item.address}: use the separate merchant-db-bootstrap scope review`);
    if (scope === 'merchant-registration') {
      if (merchantResources.get(item.address) !== item.type || actions.length !== 1 || actions[0] !== 'create') {
        blocked.push(`${item.address}: merchant registration permits only creation of missing dedicated Preview resources`);
      }
      continue;
    }
    if (merchantResources.has(item.address)) blocked.push(`${item.address}: use the separate merchant-registration scope review`);
    if(identityResources){
      if(identityResources.get(item.address)!==item.type||actions.length!==1||actions[0]!=='create')blocked.push(`${item.address}: identity activation permits only the four new Preview Cognito resources`);
    }else if(item.type.startsWith('aws_cognito_'))blocked.push(`${item.address}: use the separate owner or merchant identity scope review`);
    const migration = item.address === 'aws_lambda_invocation.db_bootstrap[0]' && actions.includes('create');
    if (actions.includes('delete') && !migration) blocked.push(`${item.address}: deletion or replacement`);
    if (/^aws_(db_instance|db_subnet_group|vpc|subnet|route_table|security_group|vpc_security_group_|vpc_endpoint|s3_|cloudfront_)/.test(item.type)) blocked.push(`${item.address}: protected database, network or media resource changed`);
    if (/^aws_iam_/.test(item.type)) blocked.push(`${item.address}: IAM change requires separate scope review`);
    if (item.type === 'aws_cloudwatch_metric_alarm') {
      const before = item.change.before || {}, after = item.change.after || {};
      for (const key of ['alarm_actions', 'ok_actions']) {
        if (Array.isArray(before[key]) && before[key].length && (!Array.isArray(after[key]) || !after[key].length)) blocked.push(`${item.address}: existing ${key} notifications would be removed or are unknown`);
      }
      if (before.actions_enabled !== false && after.actions_enabled === false) blocked.push(`${item.address}: alarm actions would be disabled`);
    }
    if (migration) notes.push('The checksum-protected database bootstrap will run; review its package and migration ledger before apply.');
  }
  if(identityResources&&(changes.length!==4||[...identityResources.keys()].some(address=>!changes.some(item=>item.address===address))))blocked.push('Expected exactly four Preview Cognito resources; inspect any missing or extra changes.');
  if (scope === 'merchant-registration') {
    const planned = new Map(resources.filter(item => item.mode === 'managed').map(item => [item.address, item]));
    for (const [address, type] of merchantResources) {
      const item = planned.get(address);
      const action = item?.change.actions.join('/');
      if (item?.type !== type || !['create', 'no-op'].includes(action) || item?.previous_address || item?.change.importing) {
        blocked.push(`${address}: expected a dedicated resource to be created or already present without changes`);
      }
    }
  }
  if (scope === 'merchant-db-bootstrap' && !changes.some(merchantBootstrap)) {
    blocked.push('Expected the explicit merchant database bootstrap invocation.');
  }
  return { changes: summary, blocked: [...new Set(blocked)], notes: [...new Set(notes)] };
}
module.exports = { review };
if (require.main === module) {
  try {
    const option = process.argv[2];
    const scope = ['--commerce-code', '--square-webhook', '--owner-identity', '--merchant-identity', '--merchant-registration', '--merchant-db-bootstrap', '--merchant-runtime-release', '--merchant-checkout-release', '--merchant-checkout-recovery', '--merchant-checkout-relay', '--merchant-issuer', '--merchant-code', '--merchant-callbacks', '--merchant-managed-login', '--merchant-branded-login'].includes(option) ? option.slice(2) : 'general';
    const result = review(JSON.parse(fs.readFileSync(process.argv[scope === 'general' ? 2 : 3] || 0, 'utf8')), scope);
    for (const change of result.changes) console.log(`${change.actions.join('/')} ${change.address}`);
    for (const note of result.notes) console.log('NOTE: ' + note);
    for (const reason of result.blocked) console.log('BLOCKED: ' + reason);
    console.log(result.blocked.length ? 'Do not apply this plan. Resolve the blocked changes first.' : 'Scope check passed. Review the full saved plan before applying; this is not an approval.');
    process.exitCode = result.blocked.length ? 2 : 0;
  } catch {
    console.error('Cannot review plan JSON. No plan values were printed.');
    process.exitCode = 1;
  }
}
