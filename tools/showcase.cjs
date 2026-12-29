// Screenshots come from the packaged UI. All endpoints below supply fictional data.
async function showcase(page, data, origin) {
  const now=data.last, iso=age=>new Date((now-age)*1000).toISOString(), gib=2**30;
  const nodes=[
    ['gw','OpenWrt','router','OpenWrt',1,3,80,40],
    ['core','CORE-01','switch','Cisco',2,48,520,40],
    ['ap','Atlas AP','ap','Cisco',3,1,65,305],
    ['host','hv-01','server','Proxmox',4,2,350,305],
    ['pc','Studio PC','client','',5,1,710,305],
    ['nas','Orion NAS','nas','Synology',6,2,710,530],
    ['phone','Guest phone','client','',10,0,65,530]
  ].map(([id,name,kind,vendor,ip,ports,x,y])=>({id,name,kind,vendor,mgmt_ip:'192.0.2.'+ip,ports,position:{x,y},status:'up',present:true,
    source:'Orion Lab',sources:['Orion Lab'],first_seen:iso(86400),last_seen:iso(20),...(id==='host'?{guests:{total:4,running:4}}:{})}));
  const end=(device_id,name)=>({device_id,interface:name,label:name,speed_mbps:1000});
  const links=[['gw','eth1',1],['ap','eth0',7],['host','eno1',13],['pc','eth0',21],['nas','LAN1',41]]
    .map(([id,port,n])=>({id:'cable-'+n,a:end('core','Gi1/0/'+n),b:end(id,port),source:'lldp',status:'up',confidence:1,speed_mbps:1000,first_seen:iso(86400),last_seen:iso(20)}));
  const wireless=[{ap_id:'ap',ap_name:'Atlas AP',device_id:'phone',device_name:'Guest phone',band:'5',signal_dbm:-53,quality:'excellent',source:'Orion Lab',read_at:iso(15)}];
  await page.route('**/api/topology*',r=>r.fulfill({json:{nodes,links,wireless,wifi_more:0,last_cycle:iso(20),wifi_groups:[]}}));
  await page.route('**/api/devices',r=>r.fulfill({json:{devices:nodes}}));
  for (const dev of nodes.slice(0,2)) {
    const sw=dev.id==='core', rows=sw?2:1;
    const ports=Array.from({length:dev.ports},(_,i)=>{
      const name=sw?'Gi1/0/'+(i+1):'eth'+i;
      return {name,display:name,kind:'ethernet',physical:true,port_index:i+1,slot:i+1,oper_up:links.some(e=>[e.a,e.b].some(p=>p.device_id===dev.id&&p.interface===name)),source:dev.source,speed_mbps:1000,links:[]};
    });
    const slots=ports.map(({name},i)=>({slot:i+1,index:i+1,number:i+1,row:i%rows,col:Math.floor(i/rows),label:sw?String(i+1):name,kind:'rj45',interface:name}));
    const faceplate={source:'rule',match:null,approximate:true,height_u:1,look:sw?'silver':'silver desk',groups:[{type:'rj45',rows,cols:dev.ports/rows,ports:slots}],extra:[],layout:null};
    await page.route('**/api/devices/'+dev.id+'/ports',r=>r.fulfill({json:{device_id:dev.id,name:dev.name,kind:dev.kind,ports,faceplate,unattached:[]}}));
  }
  await page.route('**/api/health',r=>r.fulfill({json:{items:[{device_id:'host',device_name:'hv-01',source:'Proxmox',kind:'storage',name:'local-lvm',status:'ok',summary:'237 GiB free',used_pct:32,read_at:iso(30),since:iso(3600),reasons:[],detail:{cluster:'Proxmox',node:'hv-01',active:true,avail:237*gib}}],counts:{status:'ok',ok:1,warning:0,degraded:0,unknown:0}}}));
  const client='192.0.2.10',domain='training.example.org';
  Object.assign(data.ids.Incidents[2],{Dst:'203.0.113.8',SrcPort:54001,DstPort:443,SNI:domain,Subject:'CN='+domain,Issuer:'Example Training CA',TLS:'TLS 1.3',Fingerprint:'Training certificate',Flow:'120054',Category:'TLS certificate',DstASN:'AS64496 / Example Network',
    DNS:[{Client:client,Time:iso(1802),Type:'A'}],TLSCount:6,Clients:[client],History:Array.from({length:6},(_,i)=>({Time:iso(1800+i*60),Client:client}))});
  data.ids.Incidents=data.ids.Incidents.slice(2);
  data.index.Events=[{Host:client,Level:'7',Title:'DNS activity · '+domain,Time:iso(1802)}];
  data.guests.forEach((g,i)=>Object.assign(g,{MaxMem:[8,4,2,2][i]*gib,MaxCPU:[4,2,1,1][i],MaxDisk:[96,128,64,16][i]*gib}));
  data.dnsLocal=true;
  data.dnsEnabled=true;
  data.dnsAudit=[{At:iso(60),Domain:domain,Operation:'block',User:'reviewer',Result:'added_ready'}];
  data.feed=[{Text:'Suricata IDS · log disk at 86%',Kind:'disk',At:now-420},{Text:'OpenWrt · firewall configuration changed',Kind:'config',At:now-800},{Text:'Guest phone joined Orion Wi-Fi',Kind:'network',At:now-2100}];
  await page.route('**/api/soc/status?notifications=1',r=>r.fulfill({json:{dns:data.dnsAudit,feed:data.feed}}));
  await page.route('**/api/home',async r=>{
    const response=await r.fetch(), home=await response.json();
    home.tiles=['OpenWrt','Proxmox VE','Wazuh'].map((name,i)=>({name,key:'showcase-'+i,kind:'link',category:['Network','Infrastructure','Security'][i],url:'https://app'+i+'.example.org/',status:'up',uptime_24h:100,latency_ms:2,hidden:false,pinned:false,position:i,widgets:[]}));
    await r.fulfill({response,json:home});
  });
  await page.setViewportSize({width:1600,height:1060});
  const shoot=async name=>{
    await page.mouse.move(2,2);
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(650);
    const png=await page.screenshot({path:'ui-checks/showcase-'+name+'.png',animations:'disabled'});
    for(const chunk of png.toString('base64').match(/.{1,4096}/g)) console.log('PNG-'+name+' '+chunk);
    console.log('SHOWCASE',name,png.length);
  };
  await page.goto(origin+'/#/home');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.sw-plot svg').first().waitFor();
  await shoot('dashboard');
  await page.locator('.sidebar .nc-bell').click();
  await page.locator('.nc-panel[open]').getByText(/training\.example\.org/).first().waitFor();
  await shoot('notifications');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1600,height:1220});
  await page.goto(origin+'/#/security?tab=Investigate');
  await page.locator('article.sw-row').filter({hasText:'Suspicious certificate pattern'}).locator('.ioc-open').first().click();
  await page.getByText('TLS evidence',{exact:true}).waitFor();
  await shoot('alert');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1600,height:1060});
  await page.goto(origin+'/#/health/capacity');
  await page.locator('.lab27-nodes button').filter({hasText:'Wazuh'}).click();
  await page.locator('.lab27-plan select').first().selectOption({index:1});
  await page.getByLabel('RAM (GiB)',{exact:true}).fill('10');
  await page.getByText('Plan exceeds the selected resource budget.',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Capacity advisor',exact:true}).first().click();
  await shoot('planner');
  await page.goto(origin+'/#/map');
  await page.locator('.react-flow__node').filter({hasText:'CORE-01'}).first().waitFor();
  await page.waitForTimeout(1100);
  await shoot('map');
  const {spawnSync}=require('node:child_process');
  const files=['dashboard','alert','notifications','map','planner'].map(key=>'ui-checks/showcase-'+key+'.png');
  const args=['-delay','350','-loop','0',...files,'-resize','1200x795','-gravity','center','-background','#090e1b','-extent','1200x795','+dither','-colors','256','ui-checks/tour.gif'];
  const result=spawnSync('convert',args);
  if(result.status===0) {
    const gif=fs.readFileSync('ui-checks/tour.gif');
    for(const chunk of gif.toString('base64').match(/.{1,4096}/g)) console.log('PNG-tour '+chunk);
    console.log('SHOWCASE','tour',gif.length);
  } else console.log('SHOWCASE unavailable',result.error?.code,result.stderr?.toString()?.slice(0,200));
}
module.exports=showcase;
