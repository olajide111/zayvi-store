const {test}=require('node:test');
const assert=require('node:assert/strict');
const {run,inspect,options}=require('./owner-preview-preflight.cjs');
const input={poolId:'eu-west-2_Preview',clientId:'client123',origin:'https://preview.zayvi.store'};
const issuer='https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_Preview';
const fixture=()=>({pool:{Id:input.poolId,Arn:`arn:aws:cognito-idp:eu-west-2:001961766018:userpool/${input.poolId}`,UserPoolTags:{Environment:'preview'},Domain:'zayvi-preview',AdminCreateUserConfig:{AllowAdminCreateUserOnly:true}},client:{UserPoolId:input.poolId,ClientId:input.clientId,HasClientSecret:false,AllowedOAuthFlowsUserPoolClient:true,AllowedOAuthFlows:['code'],CallbackURLs:[`${input.origin}/api/owner/auth/callback`],AllowedOAuthScopes:['openid','zayvi/store.access'],EnableTokenRevocation:true,PreventUserExistenceErrors:'ENABLED',AccessTokenValidity:60,IdTokenValidity:60,TokenValidityUnits:{AccessToken:'minutes',IdToken:'minutes'},SupportedIdentityProviders:['COGNITO']},mfa:{MfaConfiguration:'ON',SoftwareTokenMfaConfiguration:{Enabled:true}},discovery:{issuer,authorization_endpoint:'https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/authorize',token_endpoint:'https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/token',userinfo_endpoint:'https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/userInfo',jwks_uri:`${issuer}/.well-known/jwks.json`}});
const report=f=>inspect(input,f.pool,f.client,f.mfa,f.discovery,{VpcConfig:{SubnetIds:['private']}});
test('matching metadata is not an activation grant and does not claim live assurance',()=>{const r=report(fixture());assert.equal(r.configurationMatched,true,JSON.stringify(r.checks.filter(c=>!c.passed)));assert.equal(r.activationReady,false);assert.equal(r.databaseLambdaInVpc,true);assert(r.pending.length);});
test('client token units and one-hour verifier limit are checked exactly',()=>{for(const [units,value,expected] of [['seconds',3600,true],['minutes',60,true],['hours',1,true],['hours',2,false],['days',1,false],['minutes',61,false],['invalid',1,false]]){const f=fixture();f.client.TokenValidityUnits.AccessToken=units;f.client.AccessTokenValidity=value;assert.equal(report(f).checks.find(c=>c.id==='token_lifetime').passed,expected,units+value);}const f=fixture();delete f.client.TokenValidityUnits;f.client.AccessTokenValidity=1;f.client.IdTokenValidity=1;assert.equal(report(f).configurationMatched,true);});
test('wrong account, secret clients, weak MFA, mixed flows and callbacks are blocked',()=>{
 for(const change of [f=>f.pool.Arn='arn:aws:cognito-idp:eu-west-2:999999999999:userpool/x',f=>f.client.ClientSecret='never-print-this',f=>f.mfa.MfaConfiguration='OPTIONAL',f=>f.client.AllowedOAuthFlows.push('implicit'),f=>f.client.CallbackURLs.push('https://www.zayvi.store/api/owner/auth/callback'),f=>f.client.EnableTokenRevocation=false,f=>f.client.SupportedIdentityProviders=['Google'],f=>f.pool.AdminCreateUserConfig.AllowAdminCreateUserOnly=false,f=>f.pool.UserPoolTags.Environment='production']){const f=fixture();change(f);const r=report(f);assert.equal(r.configurationMatched,false);assert(!JSON.stringify(r).includes('never-print-this'));}
});
test('OIDC issuer changes, foreign domains and unavailable discovery fail the current adapter contract',()=>{for(const change of [f=>f.discovery.issuer='https://issuer-cognito-idp.eu-west-2.amazonaws.com/eu-west-2_Preview',f=>f.discovery.token_endpoint='https://foreign.example/token',f=>f.discovery=null,f=>f.pool.Domain='https://foreign.example']){const f=fixture();change(f);assert.equal(report(f).configurationMatched,false);}});
test('options reject production origins, malformed IDs and incomplete selections',()=>{for(const args of [['--pool-id','us-east-1_X'],['--client-id','x'],['--pool-id',input.poolId,'--client-id','x'],['--origin',input.origin],['--unknown','x'],['--pool-id',input.poolId,'--pool-id',input.poolId],['--pool-id',input.poolId,'--client-id','x','--origin','https://www.zayvi.store'],['--pool-id',input.poolId,'--client-id','x','--origin','https://preview.zayvi.store/path']])assert.throws(()=>options(args));});
test('wrong AWS account stops before Cognito or public HTTP reads',async()=>{const calls=[];await assert.rejects(run([],{read:async(...args)=>{calls.push(args);return {Account:'999999999999'};},discover:async()=>assert.fail('network')}),/Expected Preview/);assert.equal(calls.length,1);assert.deepEqual(calls[0],['sts','get-caller-identity']);});
test('inventory does not guess a pool or fetch any client secrets',async()=>{const calls=[];const r=await run([],{read:async(service,op)=>{calls.push(op);if(service==='sts')return {Account:'001961766018'};return {UserPools:[{Id:input.poolId,Name:'Preview',ClientSecret:'hidden'}]};}});assert.equal(r.inventory,'pools');assert.deepEqual(calls,['get-caller-identity','list-user-pools']);assert(!JSON.stringify(r).includes('hidden'));});
test('pool selection only lists clients without selecting or changing one',async()=>{const calls=[];const r=await run(['--pool-id',input.poolId],{read:async(service,op)=>{calls.push(op);return service==='sts'?{Account:'001961766018'}:{UserPoolClients:[{ClientId:'client123',ClientName:'Preview',ClientSecret:'hidden'}]};}});assert.equal(r.inventory,'clients');assert.deepEqual(calls,['get-caller-identity','list-user-pool-clients']);assert(!JSON.stringify(r).includes('hidden'));});
test('full inspection uses only metadata reads and pins public discovery to London',async()=>{const f=fixture(),calls=[];let discovered;const r=await run(['--pool-id',input.poolId,'--client-id',input.clientId,'--origin',input.origin],{read:async(service,op,args)=>{calls.push([service,op,args]);return ({'get-caller-identity':{Account:'001961766018'},'describe-user-pool':{UserPool:f.pool},'describe-user-pool-client':{UserPoolClient:f.client},'get-user-pool-mfa-config':f.mfa,'get-function-configuration':{VpcConfig:{SubnetIds:['private']}}})[op];},discover:async url=>{discovered=url;return f.discovery;}});assert.equal(r.configurationMatched,true);assert.equal(discovered,`${issuer}/.well-known/openid-configuration`);assert(calls.every(([,op])=>/^(get|describe)-/.test(op)));assert(calls.find(([,op])=>op==='get-function-configuration')[2].includes('{VpcConfig:{SubnetIds:VpcConfig.SubnetIds}}'));});

test('omitted validity uses Cognito defaults, but explicit invalid values do not',()=>{const f=fixture();delete f.client.AccessTokenValidity;delete f.client.IdTokenValidity;assert.equal(report(f).configurationMatched,true);for(const value of [0,-1,1.5,'1',null]){f.client.AccessTokenValidity=value;assert.equal(report(f).checks.find(c=>c.id==='token_lifetime').passed,false);}});
test('unknown secret presence fails closed and boolean presence is never returned as a secret',()=>{const f=fixture();delete f.client.HasClientSecret;assert.equal(report(f).configurationMatched,false);f.client.HasClientSecret=true;assert.equal(report(f).configurationMatched,false);});

test('CLI stops on a foreign account and redacts AWS error output',()=>{
 const {mkdtempSync,writeFileSync,chmodSync,rmSync,readFileSync}=require('node:fs');
 const {tmpdir}=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
 const root=mkdtempSync(path.join(tmpdir(),'zayvi-owner-cli-'));
 try{
  const trace=path.join(root,'trace'),binary=path.join(root,'aws');
  writeFileSync(binary,`#!${process.execPath}\nconst fs=require('node:fs');fs.appendFileSync(process.env.OWNER_CHECK_TRACE,process.argv.slice(2).join(' ')+'\\n');if(process.env.OWNER_CHECK_MODE==='foreign'){console.log(JSON.stringify({Account:'999999999999'}));}else{console.error('hidden-provider-diagnostic-and-secret');process.exit(1);}\n`);chmodSync(binary,0o700);
  for(const mode of ['foreign','failure']){
   writeFileSync(trace,'');const r=spawnSync(process.execPath,[path.join(__dirname,'owner-preview-preflight.cjs')],{encoding:'utf8',env:{...process.env,PATH:root+':'+process.env.PATH,OWNER_CHECK_TRACE:trace,OWNER_CHECK_MODE:mode}});
   assert.equal(r.status,1);assert(!r.stderr.includes('hidden-provider-diagnostic-and-secret'));assert(!r.stdout.includes('hidden-provider-diagnostic-and-secret'));assert(!readFileSync(trace,'utf8').includes('cognito-idp'));
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('merchant preflight checks signup, verified email, exact callbacks and logout, and the live Lambda alias', async () => {
  const args = ['--merchant','--pool-id',input.poolId,'--client-id',input.clientId,'--origin',input.origin];
  assert.throws(()=>options(['--merchant']));
  assert.throws(()=>options([...args.slice(0,-1),'https://other.example']));
  const f = fixture();
  const lambda = { State:'Active', LastUpdateStatus:'Successful', Runtime:'nodejs22.x', Version:'11', MerchantIssuer:issuer, VpcConfig:{SubnetIds:['private']} };
  f.pool.UserPoolTier = 'ESSENTIALS';
  const managedLogin = {
    domain: { UserPoolId:input.poolId, ManagedLoginVersion:2, Status:'ACTIVE' },
    branding: { hasStyle:true },
  };
  const merchantReport = () => inspect({...input,merchant:true},f.pool,f.client,f.mfa,f.discovery,lambda,managedLogin);
  assert.deepEqual(merchantReport().checks.filter(item=>!item.passed).map(item=>item.id),['preview_callback','preview_logout','self_signup','verified_email']);
  const signupCallback = input.origin+'/api/owner/registration/callback';
  const merchantSignInCallback = input.origin+'/api/merchant/auth/callback';
  f.client.CallbackURLs = [signupCallback];
  assert.equal(merchantReport().checks.find(item=>item.id==='preview_callback').passed,false);
  f.client.CallbackURLs = [signupCallback, merchantSignInCallback];
  f.pool.AdminCreateUserConfig.AllowAdminCreateUserOnly=false;
  f.pool.AutoVerifiedAttributes=['email'];
  f.client.AllowedOAuthScopes.push('email');
  const merchantLogout = input.origin+'/platform/app';
  for (const logoutUrls of [undefined, [], merchantLogout, [input.origin+'/platform/app/'], ['https://zayvi.store/platform/app'], [merchantLogout, input.origin]]) {
    f.client.LogoutURLs = logoutUrls;
    const report = merchantReport();
    assert.equal(report.checks.find(item=>item.id==='preview_logout').passed,false);
    assert.equal(report.configurationMatched,false);
  }
  f.client.LogoutURLs = [merchantLogout];
  assert.equal(merchantReport().configurationMatched,true);
  assert.equal(merchantReport().activationReady,false);

  const actual = await run(args,{
    discover:async()=>f.discovery,
    read:async(_service,operation,parameters)=>{
      if(operation==='describe-user-pool-client'){
        assert(parameters.at(-1).includes('LogoutURLs:UserPoolClient.LogoutURLs'));
      }
      if(operation==='get-function-configuration'){
        assert.deepEqual(parameters.slice(0,4),['--function-name','zayvi-preview-merchant-registration','--qualifier','live']);
        assert(parameters.at(-1).includes('MerchantIssuer:Environment.Variables.ZAYVI_MERCHANT_PROVIDER_ISSUER'));
        assert.equal((parameters.at(-1).match(/Environment/g) ?? []).length,1);
        return lambda;
      }
      if(operation==='describe-user-pool-domain'){
        assert.equal(parameters[1],f.pool.Domain);
        return managedLogin.domain;
      }
      if(operation==='describe-managed-login-branding-by-client'){
        assert.deepEqual(parameters.slice(0,4),['--user-pool-id',input.poolId,'--client-id',input.clientId]);
        return managedLogin.branding;
      }
      return ({'get-caller-identity':{Account:'001961766018'},'describe-user-pool':{UserPool:f.pool},
        'describe-user-pool-client':{UserPoolClient:f.client},'get-user-pool-mfa-config':f.mfa})[operation];
    },
  });
  assert.equal(actual.configurationMatched,true);
  f.pool.UserPoolTier = 'LITE';
  assert.equal(merchantReport().checks.find(item=>item.id==='merchant_pool_tier').passed,false);
  f.pool.UserPoolTier = 'ESSENTIALS';
  managedLogin.domain.ManagedLoginVersion = 1;
  assert.equal(merchantReport().checks.find(item=>item.id==='merchant_managed_login').passed,false);
  managedLogin.domain.ManagedLoginVersion = 2;
  managedLogin.domain.UserPoolId = 'eu-west-2_Wrong';
  assert.equal(merchantReport().checks.find(item=>item.id==='merchant_managed_login').passed,false);
  managedLogin.domain.UserPoolId = input.poolId;
  managedLogin.branding = undefined;
  assert.equal(merchantReport().checks.find(item=>item.id==='merchant_login_branding').passed,false);
  managedLogin.branding = { hasStyle:true };
  f.discovery.userinfo_endpoint='https://other.example/oauth2/userInfo';
  assert.equal(merchantReport().checks.find(item=>item.id==='userinfo_endpoint').passed,false);
  lambda.MerchantIssuer = issuer + 'Wrong';
  assert.equal(merchantReport().checks.find(item=>item.id==='merchant_lambda_issuer').passed,false);
  lambda.Version='$LATEST';
  assert.equal(merchantReport().checks.find(item=>item.id==='private_merchant_lambda').passed,false);
  f.client.CallbackURLs.push('https://other.example/api/owner/registration/callback');
  assert.equal(merchantReport().checks.find(item=>item.id==='preview_callback').passed,false);
});
