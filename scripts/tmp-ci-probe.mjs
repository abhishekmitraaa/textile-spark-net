import { createRequire } from "node:module";
const req = createRequire(process.argv[2] + "/package.json");
const { chromium } = req("@playwright/test"); const { createClient } = req("@supabase/supabase-js");
const U=process.env.VITE_SUPABASE_URL,K=process.env.VITE_SUPABASE_ANON_KEY, ref=new URL(U).hostname.split(".")[0];
const t0=Date.now(), at=()=>((Date.now()-t0)/1000).toFixed(1).padStart(5);
const b=await chromium.launch();
const seq=(process.argv[3]).split(",");
for (const step of seq){
  const db=createClient(U,K,{auth:{persistSession:false}}); const s0=Date.now();
  const {data,error}=await db.auth.signInWithPassword({email:"demo-vendor@cosora.dev",password:process.env.DEMO_VENDOR_PASSWORD});
  if(error){console.log(at(),"SIGNIN",error.status,error.message);continue}
  const sign=Date.now()-s0, ctx=await b.newContext();
  await ctx.addInitScript(([k,v])=>localStorage.setItem(k,v),[`sb-${ref}-auth-token`,JSON.stringify(data.session)]);
  const p=await ctx.newPage(), m=new Map(); let n=0; const bad=[];
  const name=r=>{const u=new URL(r.url());return r.method()+" "+u.host.split(".")[0]+u.pathname.slice(0,70)};
  p.on("request",r=>{n++;m.set(r,Date.now())});
  const done=(r,x)=>{const d=Date.now()-m.get(r);m.delete(r);if(d>1500||x)bad.push(`${d}ms ${name(r)} ${x||""}`)};
  p.on("requestfinished",async r=>{const s=(await r.response())?.status();done(r,s>=400?s:"")}); p.on("requestfailed",r=>done(r,r.failure()?.errorText));
  for(const route of step.split("+")){const a=Date.now(); await p.goto("http://localhost:8080"+route);
    let idle="idle"; await p.waitForLoadState("networkidle",{timeout:20000}).catch(()=>idle="NOT IDLE");
    console.log(at(),`signin ${sign}ms`,route,`${Date.now()-a}ms`,idle,n,"requests");
    if(idle!=="idle")for(const [r,t] of m)console.log("      PENDING",Date.now()-t,name(r)); 
    for(const x of bad.splice(0))console.log("      ",x)}
  await ctx.close();
}
await b.close();
