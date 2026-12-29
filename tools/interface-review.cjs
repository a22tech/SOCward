// Smoke-test the embedded UI of a disposable release binary on the CI runner.
// Use the real session, settings, dashboard and assets. Only the lab readings are fixtures.
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright-core');
const root = fs.mkdtempSync(require('node:os').tmpdir() + '/socward-ui-');
const origin = 'http://127.0.0.1:18780';
const config = root + '/config.yaml';
fs.mkdirSync('ui-checks', {recursive:true});
fs.writeFileSync(config, 'server:\n  listen: "127.0.0.1:18780"\n  auth: password\nstorage:\n  path: '+root+'/rackward.db\n');
const now = Math.floor(Date.now()/1000), iso = t => new Date(t*1000).toISOString();
const gib = 2 ** 30;
const host = {At:iso(now), Cluster:'Proxmox',Node:'hv-01',Status:'online',CPU:.24,Mem:15*gib,MaxMem:19*gib,MaxCPU:8};
const data = {version:'3.1.2', enabled:true,hosts:[host],last:now,snapshotDays:14,idleMinutes:60,
  guests:['Wazuh','Suricata IDS','Media server','SOCward'].map((Name,i)=>({...host,Name,VMID:201+i,Status:'running',Type:i===3?'lxc':'qemu',CPU:[.18,.07,.01,.03][i],Mem:i===0?Math.round(1.76*gib):gib,MaxMem:2*gib})),
  wazuh:{at:now,agents:['Workstation','Sensor'].map((name,i)=>({id:'00'+(i+1),name,status:'active',lastKeepAlive:iso(now-12-i*10)}))},
  lastTraffic:now-5,
  index:{At:now,Alerts:1,Findings:2148,LastEvent:now-32,Vulns:{Workstation:{critical:0,high:3},Sensor:{critical:1,high:4}}},
  network:[{Name:'Gateway',Host:'gateway.example',At:now,Ports:[{Name:'wan',In:42.8,Out:6.1,Speed:1000,Up:true}]}],
  ids:{At:now,Running:true,RulesLoaded:48216,RulesFailed:0,Packets:2445781,Drops:124,LogBytes:44023435,Incidents:[1,2,3].map(i=>({Time:iso(now-i*600),Flow:String(i),Signature:i===3?'Suspicious certificate pattern':'Large ICMP payload',SID:i===3?'2026888':'1000040',Severity:2,Src:'192.0.2.10',Dst:'192.0.2.1',Category:'Sample',Proto:i===3?'TCP':'ICMP'}))},
  feed:['Firewall configuration modified','Suricata IDS started','New device discovered'].map((Text,i)=>({At:now-600*(i+1),Text})),
  pve:{At:now,HostNode:host.Node,HostTemp:54,HostLoad:[1.8,1.5,1.2]},
  series:Object.fromEntries(['hostcpu','hostram','hosttemp'].map((name,k)=>[name+'/Proxmox/hv-01',Array.from({length:145},(_,i)=>({At:now-(144-i)*600,Value:i===144?[24,79,54][k]:i===53?84.6:[26,75,49][k]+Math.sin(i*2.7)*3+Math.sin(i/4)*4}))]))
};
for (const [k,v] of Object.entries({'rx/Gateway/wan':42.8,'tx/Gateway/wan':6.1,pps:315,'drop-rate':.04})){
  data.series[k]=Array.from({length:73},(_,i)=>({At:now-(72-i)*600,Value:i===72?v:v*(1+.35*Math.sin(i/3)+.2*Math.cos(i*1.6))}));
}
async function review(){
  const proc=spawn('./lab-out/rackward',['serve','-config',config],{stdio:['ignore','ignore','pipe']});
  let browser,page;
  try {
    for(let i=0;i<60;i++){
      if(proc.exitCode!==null) throw Error('Disposable server failed to start, exit '+proc.exitCode);
      if(await fetch(origin+'/healthz').then(r=>r.ok).catch(()=>false)) break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    browser=await chromium.launch({channel:'chrome',headless:true});
    const ctx=await browser.newContext({colorScheme:'dark', viewport:{width:1908,height:912}});
    const pw=randomUUID();
    const response=await ctx.request.post(origin+'/api/setup',{headers:{Origin:origin},data:{username:'reviewer',password:pw,confirm:pw}});
    assert.equal(response.status(),200);
    // The test installation has no DNS credentials. A local request reaches
    // the independent configuration check. Remote HTTP is rejected earlier.
    const actionHeaders={Origin:origin,'X-Lab-Action':'dns'};
    const disabled=await ctx.request.post(origin+'/api/soc/dns',{headers:actionHeaders,data:{}});
    assert.equal(disabled.status(),403);
    assert.match(await disabled.text(),/DNS actions disabled/);
    const remote=await ctx.request.post(origin+'/api/soc/dns',{headers:{...actionHeaders,'X-Forwarded-For':'203.0.113.8'},data:{}});
    assert.equal(remote.status(),403);
    assert.match(await remote.text(),/local connection/);
    page=await ctx.newPage();
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',err=>{errors.push(err.message);console.error(err.message.slice(0,200))});
    await page.route('**/api/soc*',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname!=='/api/soc')return route.continue();
      await route.fulfill({json:data});
    });
    const capture=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      const box=await page.evaluate(()=>{
        const root=document.querySelector('.content'),m=document.querySelector('.page-body'),a=document.querySelector('.sidebar [aria-current=page]');
        return {width:innerWidth,overflow:root?.scrollWidth-root?.clientWidth,content:m?.offsetWidth,
          active:a?.textContent?.trim(),outline:a&&getComputedStyle(a).borderTopColor,
          background:m&&getComputedStyle(m).backgroundImage.slice(0,30),shell:getComputedStyle(document.querySelector('.shell')).backgroundImage.slice(0,30)};
      });
      console.log(name,box);
      await page.screenshot({path:'ui-checks/'+name+'.png',animations:'disabled'});
      return box;
    };
    await page.goto(origin+'/#/home',{waitUntil:'domcontentloaded'});
    await page.getByText('Daily briefing',{exact:true}).first().waitFor();
    await page.locator('.sw-plot svg').first().waitFor();
    const first=await capture('dashboard');
    const chart=page.getByRole('slider',{name:'Temperature history'}).first();
    await page.getByRole('button',{name:'Show Temperature peak'}).first().click();
    assert.match(await chart.getAttribute('aria-valuetext'),/84\.6 °C/);
    await chart.press('ArrowRight');
    assert.doesNotMatch(await chart.getAttribute('aria-valuetext'),/84\.6 °C/);
    await chart.press('Escape');
    await page.getByRole('button',{name:'Edit',exact:true}).first().click();
    await page.locator('.board-tools').waitFor();
    await page.locator('.content').evaluate(el=>el.scrollTop=0);
    await capture('edit');
    await page.getByRole('button',{name:'Done',exact:true}).first().click();
    for(const name of ['soc','settings','security','health','home']){
      await page.goto(origin+'/#/'+name,{waitUntil:'domcontentloaded'});
      await page.locator('main.page-body').waitFor();
      await page.waitForTimeout(500);
      const view=await capture(name);
      if (name==='soc') {
        assert.equal(await page.locator('.sw-overview > *').count(),12);
        assert.match(await page.locator('.sw-overview a[href="#/health/space"]').innerText(),/No sample/);
      }
      assert.equal(view.overflow,0,name+' overflow');
    }
    const panels=()=>page.locator('[data-board]').evaluateAll(nodes=>nodes.map(el=>el.dataset.board));
    const before=await panels();
    assert.ok(before.length>5);
    await page.getByRole('button',{name:'Wallboard',exact:true}).click();
    await page.locator('.wall-screen').waitFor();
    await page.waitForTimeout(500);
    async function checkFit(){
      await page.waitForFunction(()=> {
        const f=document.querySelector('.wall-screen .wall-frame')?.getBoundingClientRect();
        return f && [...document.querySelectorAll('[data-board]')].every(el=>{
          const b=el.getBoundingClientRect();
          return b.left>=f.left-1&&b.right<=f.right+1&&b.top>=f.top-1&&b.bottom<=f.bottom+1;
        });
      });
      assert.deepEqual(await panels(),before);
    }
    await checkFit();
    await capture('wallboard');
    await page.setViewportSize({width:1280,height:720});
    await checkFit();
    await capture('wallboard-small');
    await page.getByRole('button',{name:'Exit wallboard'}).click();
    await page.locator('.wall-screen').waitFor({state:'detached'});
    assert.deepEqual(await panels(),before);
    await page.evaluate(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true}));
    await page.getByRole('button',{name:'Wallboard',exact:true}).click();
    await page.getByText('Fitted to window',{exact:false}).waitFor();
    await checkFit();
    await page.keyboard.press('Escape');
    await page.locator('.wall-screen').waitFor({state:'detached'});
    await page.evaluate(()=>delete document.fullscreenEnabled);
    await page.setViewportSize({width:1908,height:912});
    async function visit(path,name,section){
      await page.goto(origin+'/#/'+path);
      await page.locator('.section-tabs a[aria-current=page]').waitFor();
      await page.waitForTimeout(350);
      const view=await capture(name);
      assert.equal(view.overflow,0,'overflow on '+path);
      assert.equal(view.active,section);
      assert.equal(await page.locator('.section-tabs a[aria-current=page]').count(),1);
    }
    await visit('network','network','Network');
    for(const [name,tab] of [['wifi','Wi-Fi'],['vlans','VLANs'],['ports','Switch ports'],['internet','Internet'],['topology','Topology']]){
      await visit('network?tab='+encodeURIComponent(tab),name,'Network');
    }
    await visit('ipam','ipam','Network');
    await visit('ipam/vlans','matrix','Network');
    await visit('health/capacity','capacity','Health');
    await page.locator('.lab27-plan').first().waitFor();
    for(const path of ['backups','power','updates','health/checks','health/space','health/guests'])await visit(path,path.split('/').pop(),'Health');
    await visit('security?tab=Agents','agents','Security');
    await page.getByText('Wazuh agents',{exact:true}).first().waitFor();
    await visit('security?tab=Changes','changes','Security');
    await visit('security?tab=Investigation%20lab','lab','Security');
    await visit('security?tab=Policy%20matrix','policy','Security');
    assert.equal(await page.locator('.side-nav a:is([href="#/ipam"],[href="#/backups"],[href="#/power"],[href="#/updates"],[href="#/exposure"])').count(),0);
    // Simulate the configured router only in this browser. No router is contacted.
    const changes=[];
    await page.route('**/api/soc/dns',async route=>{
      const req=route.request();
      changes.push([req.method(),req.headers()['x-lab-action'],req.postDataJSON()]);
      await route.fulfill({json:{Result:'simulated'}});
    });
    data.dnsAudit=[
      {At:iso(now-100),User:'anna',Domain:'mail.example.org',Operation:'block',Result:'busy'},
      {At:iso(now-30),User:'reviewer',Domain:'news.example.org',Operation:'unblock',Result:'removed_ready'},
      {At:iso(now-300),User:'reviewer',Domain:'cdn.example.org',Operation:'block',Result:'added'},
    ];
    data.dnsEnabled=true;
    data.dnsLocal=true;
    await page.goto(origin+'/#/security?tab=DNS%20controls');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('summary').filter({hasText:'OpenWrt DNS controls'}).first().click();
    // Reserved example domains are only valid in the training simulation.
    const input=page.getByLabel('DNS domain',{exact:true});
    await input.fill('training.example.org');
    assert.equal(await page.getByLabel('Confirm DNS domain',{exact:true}).count(),0);
    const domain='dns-ui-fixture.socward-lab.org';
    await input.fill(domain);
    for(const operation of ['block','unblock']){
      await page.getByLabel('DNS action',{exact:true}).selectOption(operation);
      const submit=page.getByRole('button',{name:'Confirm '+operation,exact:true});
      const confirm=page.getByLabel('Confirm DNS domain',{exact:true});
      await confirm.fill('other.example.org');
      assert.ok(await submit.isDisabled());
      await confirm.fill(domain);
      await submit.click();
      await page.getByText(domain+' · DNS '+operation+' · simulated.',{exact:false}).first().waitFor();
    }
    assert.deepEqual(changes,['block','unblock'].map(Operation=>['POST','dns',{Domain:domain,Operation,Confirm:domain}]));
    const viewChanges=page.getByRole('link',{name:/View DNS changes/});
    const history=page.getByRole('table',{name:'Recent DNS changes'});
    const back=page.getByRole('link',{name:/Back to DNS controls/});
    const firstDomain=()=>history.locator('tbody strong').first().textContent();
    await viewChanges.click();
    await back.waitFor();
    assert.match(page.url(),/view=history/);
    assert.ok(!await input.isVisible());
    assert.equal(await firstDomain(),'news.example.org');
    assert.equal(await history.locator('tbody tr').count(),3);
    const sortBy=async column=>history.getByRole('button',{name:column,exact:true}).click();
    await sortBy('Time');
    assert.equal(await firstDomain(),'cdn.example.org');
    await sortBy('User');
    assert.equal(await firstDomain(),'mail.example.org');
    await sortBy('Domain');
    assert.equal(await firstDomain(),'cdn.example.org');
    await sortBy('Domain');
    assert.equal(await firstDomain(),'news.example.org');
    await sortBy('Status');
    assert.equal(await firstDomain(),'mail.example.org');
    assert.equal(await history.locator('th[aria-sort]').count(),1);
    await sortBy('Time');
    const starts=await history.locator('tbody strong').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().left));
    assert.equal(new Set(starts).size,1);
    await capture('dns-history');
    await back.click();
    await input.waitFor();
    assert.equal(await input.inputValue(),domain);
    await viewChanges.click();
    await back.waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await back.waitFor();
    await page.setViewportSize({width:390,height:844});
    assert.equal((await capture('dns-history-phone')).overflow,0);
    await page.setViewportSize({width:1440,height:900});
    await page.goto(origin+'/#/security?tab=Investigate');
    await page.locator('.ioc-open').first().click();
    const modal=page.getByRole('dialog',{name:'Alert investigation'});
    await modal.locator('summary').filter({hasText:'OpenWrt DNS controls'}).click();
    await modal.getByLabel('DNS domain',{exact:true}).fill(domain);
    await modal.getByLabel('Confirm DNS domain').fill(domain);
    await modal.getByRole('button',{name:'Confirm block'}).click();
    await modal.getByRole('link',{name:/View DNS changes/}).click();
    await back.waitFor();
    await history.waitFor();
    assert.equal(await modal.count(),0);
    assert.equal(changes.length,3);
    await back.click();
    await page.setViewportSize({width:1908,height:912});
    data.dnsLocal=false;
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('summary').filter({hasText:'OpenWrt DNS controls'}).first().click();
    await page.getByText('Read-only on this connection.',{exact:false}).waitFor();
    await page.getByLabel('DNS domain',{exact:true}).fill(domain);
    assert.equal(await page.getByLabel('Confirm DNS domain',{exact:true}).count(),0);
    data.dnsEnabled=false;
    await page.goto(origin+'/#/map');
    await page.locator('.content .app').waitFor();
    assert.equal(await page.locator('.workspace-bar').count(),0);
    await capture('map');
    await page.goto(origin+'/#/home');
    await page.locator('.sw-plot svg').first().waitFor();
    await page.setViewportSize({width:390,height:844});
    const phone=await capture('phone');
    for(const section of ['network','health','security']){
      await page.goto(origin+'/#/'+section);
      const tabs=page.locator('.section-tabs[aria-label="'+section+' pages"]');
      await tabs.getByText('Overview',{exact:true}).waitFor();
      await page.waitForTimeout(300);
      assert.equal((await capture(section+'-phone')).overflow,0,section+' phone overflow');
      await tabs.locator('a').nth(1).click();
      await page.waitForFunction(()=>document.querySelector('.section-tabs a[aria-current=page]')?.innerText!=='Overview' && !!document.querySelector('.section-tabs a[aria-current=page]'));
    }
    await page.goto(origin+'/#/home');
    await page.locator('.sw-plot svg').first().waitFor();
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({colorScheme:'light'});
    // Chrome dispatches the matchMedia change after emulateMedia resolves.
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
    const light=await capture('light');
    assert.equal(light.shell,'none');
    await page.evaluate(()=>localStorage.setItem('rackward.theme','dark'));
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('.sw-plot svg').first().waitFor();
    const dark=await capture('dark');
    assert.match(first.shell,/radial-gradient/);
    assert.equal(first.background,'none');
    assert.match(first.outline,/179, 165, 255/);
    assert.equal(first.shell,dark.shell);
    assert.equal(first.outline,dark.outline);
    assert.equal(first.overflow,0);
    assert.equal(phone.overflow,0);
    await require('./showcase.cjs')(page,data,origin);
    assert.equal(errors.length,0);
  } catch(e) {
    if(page) {
      console.error('Headings',await page.locator('h1,h2,h3').allTextContents());
      await page.screenshot({path:'ui-checks/error.png'});
    }
    throw e;
  } finally {await browser?.close();proc.kill();}
}
review().catch(e=>{console.error(e);process.exitCode=1});
