import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

for (const base of ["https://ultimoturno.app/api", "http://127.0.0.1:4000"]) {
  test(`Mault worker routes ${base} without external requests or credential output`, () => {
    const worker = new URL("./mault-sync-worker.mjs", import.meta.url).href;
    const code = `import assert from 'node:assert/strict';
      globalThis.fetch=async (url,options)=>{
        const target=new URL(url);
        assert.equal(options.redirect,'error');assert.equal(options.method,'POST');
        assert.equal(options.headers['X-UltimoTurno-Access-Key'],'mault-worker-fixture');
        if(target.hostname==='127.0.0.1') assert.equal(target.pathname,'/integrations/mault/run');
        else {assert.equal(target.pathname,'/api/dispatch');assert.equal(target.searchParams.get('path'),'/integrations/mault/run');}
        return Response.json({imported:1,staged:2,more:false});
      };process.argv.push('--once');await import(${JSON.stringify(worker)});`;
    const output=execFileSync(process.execPath,["--input-type=module","-e",code],{encoding:"utf8",timeout:10000,
      env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,ULTIMOTURNO_API_URL:base,ULTIMOTURNO_ACCESS_KEY:"mault-worker-fixture"}});
    assert.deepEqual(JSON.parse(output),{imported:1,staged:2,morePages:false});
    assert.ok(!output.includes("mault-worker-fixture"));
  });
}
test("Vercel routes direct Mault requests to the existing API dispatcher",()=>{
  const config=JSON.parse(readFileSync(new URL("../vercel.json",import.meta.url),"utf8"));
  const rule=config.rewrites.find(r=>r.source==="/api/integrations/mault/:path*");
  assert.equal(rule?.destination,"/api/dispatch?path=/integrations/mault/:path*");
});
