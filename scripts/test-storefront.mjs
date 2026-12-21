import {build} from 'esbuild';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const temporary=await mkdtemp(join(process.cwd(),'.zayvi-storefront-tests-'));
try{
  await build({entryPoints:['tests/marketplace.test.ts','tests/theme-icons.test.tsx','tests/sales-value-chart.test.tsx','tests/hammy-shopping.test.tsx','tests/hammy-seamless-shopping.test.tsx','tests/hammy-cart-feedback.test.tsx','tests/hammy-pilot.test.tsx','tests/default-store-baseline.test.tsx','tests/merchant-onboarding.test.tsx','tests/hammy-catalogue-route.test.tsx','tests/merchant-collection-route.test.tsx','tests/theme-catalogue-render.test.tsx','tests/theme-real-data-acceptance.test.tsx','tests/original-storefront.test.tsx','tests/hammy-photo-workspace.test.tsx','tests/original-theme.test.tsx','tests/product-gallery.test.tsx','tests/store-dashboard-tabs.test.tsx','tests/showroom-bag-a11y.test.tsx','tests/discovery-ranking-page.test.tsx','tests/source-connections-page.test.tsx','tests/admin-dialog.test.tsx','tests/pricing.test.tsx','tests/printful-variant-mapping.test.tsx','tests/printful-supplier.test.tsx','tests/printful-allocation-panel.test.tsx','tests/hammy-launch-catalogue.test.tsx','tests/hammy-product-videos.test.tsx','tests/admin-billing-page.test.tsx','tests/cost-profit-view.test.tsx','tests/forecast-trends-page.test.tsx'],
    bundle:true,platform:'node',format:'cjs',packages:'external',jsx:'automatic',outdir:temporary,outExtension:{'.js':'.cjs'},logLevel:'warning',
    plugins:[{name:'merchant-collection-request-fixture',setup(build){
      build.onResolve({filter:/^\.\.\/merchant-session$/},args=>{
        if(args.importer.endsWith('/onboarding/page.tsx')) {
          return {path:join(process.cwd(),'tests/fixtures/merchant-onboarding-request.ts')};
        }
      });
      build.onResolve({filter:/^(next\/headers|\.\.\/\.\.\/merchant-session|\.\.\/catalogue\/stock-actions)$/},args=>{
        if(args.importer.endsWith('/MerchantStorefrontPreview.tsx')) {
          return {path:join(process.cwd(),'tests/fixtures/merchant-collection-request.ts')};
        }
      });
      build.onResolve({filter:/^\.\.\/\.\.\/\.\.\/\.\.\/merchant-session$/},args=>{
        if(args.importer.endsWith('/themes/[themeId]/catalogue/page.tsx')) {
          return {path:join(process.cwd(),'tests/fixtures/merchant-collection-request.ts')};
        }
      });
      build.onResolve({filter:/^\.\.\/\.\.\/\.\.\/merchant-session$/},args=>{
        if(args.importer.endsWith('/catalogue/hammy/page.tsx')) {
          return {path:join(process.cwd(),'tests/fixtures/hammy-catalogue-request.ts')};
        }
      });
    }},{name:'css-module-test-names',setup(build){
      // SSR behavioural assertions need class keys, not stylesheet processing.
      build.onLoad({filter:/\.module\.css$/},()=>({contents:'export default new Proxy({}, { get:(_target,key)=>String(key) });',loader:'js'}));
    }}]});
  const files=(await readdir(temporary)).filter(file=>file.endsWith('.cjs')).map(file=>join(temporary,file));
  // Existing Hammy tests exercise the demo catalogue; the launch catalogue (the default) has its own test file run without that switch.
  const launchFiles=files.filter(file=>file.includes('hammy-launch-catalogue')),demoFiles=files.filter(file=>!launchFiles.includes(file));
  const result=spawnSync(process.execPath,['--test',...demoFiles],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_HAMMY_CATALOGUE:'demo'}});
  if(result.error)throw result.error;process.exitCode=result.status??1;
  if(launchFiles.length){const launch=spawnSync(process.execPath,['--test',...launchFiles],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_HAMMY_CATALOGUE:''}});if(launch.error)throw launch.error;if(launch.status)process.exitCode=launch.status;}
}finally{await rm(temporary,{recursive:true,force:true});}
