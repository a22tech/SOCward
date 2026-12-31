#!/usr/bin/python3
"""Run the installer on PVE. SOCward includes selected event fields and local resource metrics."""
import base64, hashlib, hmac, getpass, json, os, re, ssl, subprocess, sys, tempfile, time
from pathlib import Path
import urllib.request, urllib.parse
from collections import Counter

CONF=Path('/etc/socward-metrics')
APP=Path('/usr/local/sbin/socward-metrics')
UNITS=Path('/etc/systemd/system')

def run(*a, data=None):
    return subprocess.run(a,input=data,stdout=subprocess.PIPE,check=True).stdout

def save(path,data,mode=0o600):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(),mode)
    os.replace(f.name,path)

def parse_stats(text):
    blocks=re.split(r'(?m)^Date:.*$',text)
    block=blocks[-1]
    result={}
    for key,label in [('kernel_drops','Drops'),('kernel_packets','Packets')]:
        match=re.search(r'(?m)^capture\.'+key+r'\s*\|\s*Total\s*\|\s*(\d+)',block)
        if match:
            result[label]=int(match[1])
    return result

def network_owner(ip):
    # Optional, strictly local ASN database. No DNS or API calls.
    try:
        import ipaddress, maxminddb
        if not ipaddress.ip_address(ip).is_global:
            return ''
        with maxminddb.open_database('/usr/share/GeoIP/GeoLite2-ASN.mmdb') as db:
            row=db.get(ip) or {}
            if row.get('autonomous_system_number'):
                return ('AS%d %s'%(row['autonomous_system_number'],row.get('autonomous_system_organization','')))[:120]
    except (ImportError, OSError, ValueError, TypeError, RuntimeError):
        pass
    return ''

def recent_alerts(path, warnings=None):
    from datetime import datetime
    def stamp(r):
        value=r['timestamp']
        if not isinstance(value,str) or len(value)>40 or value[10:11]!='T':
            raise ValueError('invalid EVE timestamp')
        parsed=datetime.fromisoformat(value.replace('Z','+00:00'))
        if parsed.tzinfo is None:
            raise ValueError('missing EVE time zone')
        return parsed.timestamp()
    def name(v):
        return v.lower().rstrip('.')[:253] if isinstance(v,str) else ''
    def flow(r):
        # Same flow and endpoints, including reverse-direction certificate alerts.
        pair=sorted(((r['src_ip'],r.get('src_port',0)),(r['dest_ip'],r.get('dest_port',0))))
        return (str(r['flow_id']),r.get('proto',''),*pair)
    alerts,connections,queries=[],{},[]
    with path.open('rb') as f:
        start=max(0,os.fstat(f.fileno()).st_size-2097152)
        f.seek(max(0,start-1))
        if start and f.read(1)!=b'\n':
            f.readline(2097152)  # discard only the cut leading record
        skipped=0
        for line in reversed(f.read(2097152).splitlines()):
            if not line.strip():
                continue
            try:
                r=json.loads(line)
                kind=r.get('event_type')
                if not isinstance(kind,str) or not kind:
                    raise ValueError('missing event type')
                if kind=='alert' and len(alerts)<20:
                    stamp(r)  # Reject bad records before they consume a slot.
                    a=r['alert']
                    alerts.append((r,dict(Time=str(r['timestamp'])[:40],Src=str(r['src_ip'])[:48],
                      Dst=str(r['dest_ip'])[:48],Category=str(a.get('category',''))[:72],
                      Signature=str(a['signature'])[:140],Severity=int(a['severity']),
                      SID=str(a.get('signature_id',''))[:16],Flow=str(r.get('flow_id',''))[:24],
                      SrcPort=str(r.get('src_port',''))[:6],DstPort=str(r.get('dest_port',''))[:6],
                      Proto=str(r.get('proto',''))[:12],Action=str(a.get('action',''))[:24])))
                elif kind=='tls' and r.get('flow_id') and isinstance(r.get('tls'),dict):
                    connections[flow(r)]=(r,stamp(r))
                elif kind=='dns':
                    dns=r['dns']
                    if dns.get('type') in ('query','request'):
                        for q in (dns.get('queries') or [dns])[:10]:
                            queries.append((name(q.get('rrname')),r['src_ip'],stamp(r),r['timestamp'],str(q.get('rrtype',''))[:12]))
            except (ValueError,TypeError,KeyError,AttributeError,OverflowError,OSError):
                skipped+=1
        if skipped and warnings is not None:
            warnings.append(f'Incomplete EVE sample ({skipped} unreadable records)')
    events=[]
    owners={}
    for r,e in alerts:
        for field in ('Src','Dst'):
            ip=e[field]
            if ip not in owners:
                owners[ip]=network_owner(ip)
            if owners[ip]:
                e[field+'ASN']=owners[ip]
        try:
            when=stamp(r)
            other=connections.get(flow(r)) if r.get('flow_id') else None
            tls=dict(other[0]['tls']) if other and abs(other[1]-when)<86400 else {}
            if isinstance(r.get('tls'),dict):
                tls.update(r['tls'])
            domain=name(tls.get('sni'))
            dns=r.get('dns') or {}
            if isinstance(dns,dict) and dns.get('type') in ('request','query'):
                first=(dns.get('queries') or [dns])[0]
                if isinstance(first,dict):
                    e['Query']=name(first.get('rrname'))
                    e['QueryType']=str(first.get('rrtype',''))[:12]
            pivot=domain or e.get('Query')
            e.update(SNI=domain,Subject=str(tls.get('subject',''))[:160],Issuer=str(tls.get('issuerdn') or tls.get('issuer') or '')[:160],
                     TLS=str(tls.get('version',''))[:24],Fingerprint=str(tls.get('fingerprint',''))[:96])
            if pivot:
                hits=sorted((ts,row['src_ip'],row['timestamp']) for row,ts in connections.values()
                            if name(row['tls'].get('sni'))==pivot and abs(ts-when)<86400)
                e['TLSCount']=len(hits)
                e['History']=[dict(Time=t,Client=ip) for _,ip,t in hits[-6:]]
                e['Clients']=sorted({ip for _,ip,_ in hits})[:12]
                e['DNS']=[dict(Time=t,Client=ip,Type=qt) for d,ip,ts,t,qt in queries
                          if d==pivot and ip in (e['Src'],e['Dst']) and 0<=when-ts<=300][:4]
        except (ValueError,TypeError,KeyError,AttributeError,OverflowError,OSError):
            if warnings is not None and 'Incomplete alert context' not in warnings:
                warnings.append('Incomplete alert context')
        events.append(e)
    return events

def log_sizes(root):
    try:
        sizes={p.name:p.stat().st_size for p in root.iterdir() if p.is_file() and not p.is_symlink() and p.suffix in ('.log','.json')}
        return dict(sorted(sizes.items(), key=lambda item:-item[1])[:10])
    except OSError:
        return {}

def supported(version):
    return bool(re.match(rb'^(?:rackward v1\.20\.0-socward\.\d+|SOCward v\d+(?:\.\d+){0,2})(?:\s|$)', version))

def thin_status(text):
    pools=[]
    def percent(pair):
        used,total=map(int,pair.split('/'))
        if not 0<=used<=total or not total:
            raise ValueError('invalid pool counters')
        return round(100*used/total,2)
    for line in text.splitlines():
        if not line.strip():
            continue
        name,sep,stats=line.partition(': ')
        cols=stats.split()
        if not sep or len(cols)<6 or cols[2]!='thin-pool':
            raise ValueError('unexpected pool status')
        pools.append(dict(Name=name,Metadata=percent(cols[4]),Data=percent(cols[5])))
    if not pools:
        raise ValueError('no active pool')
    return pools

def host_thermal(root=Path('/sys/class/hwmon')):
    readings=[]
    for chip in root.glob('hwmon*'):
        try:
            if (chip/'name').read_text().strip() not in ('coretemp','k10temp','zenpower'):
                continue
        except OSError:
            continue
        for label in chip.glob('temp*_label'):
            try:
                if label.read_text().strip().startswith(('Package id','Tctl','Tdie')):
                    value=int(label.with_name(label.name.replace('_label','_input')).read_text())/1000
                    if 0 < value < 150:
                        readings.append(value)
            except (OSError,ValueError):
                continue
    return max(readings,default=None)

def local_guest_ids(kind, prefix):
    if kind=='lxc':
        # Listing live CTs calls lxc-info, which needs a writable lock directory.
        # Only the local guest IDs are needed for the snapshot API.
        return sorted(p.stem for p in Path('/etc/pve/local/lxc').iterdir()
                      if re.fullmatch(r'[1-9][0-9]{2,8}\.conf',p.name))
    return [str(int(vm['vmid'])) for vm in json.loads(
        run('pvesh','get',prefix,'--output-format','json'))]

def host_sample():
    out={'Volumes':[],'Snapshots':[]}
    try:
        # lvs tries to lock even for reporting under ProtectSystem=strict.
        out['Volumes']=thin_status(run('/usr/sbin/dmsetup','status','--target','thin-pool').decode())
    except (OSError,ValueError,subprocess.SubprocessError) as err:
        out['Error']='Thin pool sample unavailable / dmsetup: '+type(err).__name__
    try:
        node=run('hostname','-s').decode().strip()
        out['HostNode']=node
        out['HostTemp']=host_thermal()
        out['HostLoad']=list(os.getloadavg())
        for kind in ['qemu','lxc']:
            prefix='/nodes/'+node+'/'+kind
            for ident in local_guest_ids(kind,prefix):
                for snap in json.loads(run('pvesh','get',prefix+'/'+ident+'/snapshot','--output-format','json')):
                    if snap.get('snaptime') and snap['name']!='current':
                        out['Snapshots'].append(dict(Guest=kind+'/'+ident,Name=snap['name'],Created=int(snap['snaptime'])))
        if len(out['Snapshots'])>150:
            out['Snapshots']=sorted(out['Snapshots'],key=lambda x:x['Created'])[:150]
            out['Error']='Only the oldest 150 snapshots are shown'
    except Exception:
        out['Error']=' · '.join(filter(None,[out.get('Error'),'Incomplete snapshot inventory']))
    return out

def install_host(ct,url):
    if not ct.isdigit() or not re.fullmatch(r'https?://[a-zA-Z0-9.-]+(:[0-9]+)?',url):
        raise SystemExit('Invalid target')
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if not supported(run('pct','exec',ct,'--','/usr/local/bin/socward','version')):
        raise SystemExit('Upgrade to SOCward first')
    if APP.exists() and (not (CONF/'target').exists() or (CONF/'target').read_text().splitlines()[0]!='pve'):
        raise SystemExit('Another sensor already exists here')
    key=os.urandom(32)
    guest_install(dict(kind='pve',url=url,root=receiver_root(ct,url),key=base64.b64encode(key),code=base64.b64encode(Path(__file__).read_bytes())))
    with tempfile.NamedTemporaryFile(dir='/root') as f:
        f.write(key)
        f.flush()
        run('pct','push',ct,f.name,'/etc/socward/soc-pve.key','--perms','0640')
    run('pct','exec',ct,'--','chown','root:socward','/etc/socward/soc-pve.key')
    print('Host sensor installed')

def summaries(read):
    fields = ['wazuh.rule.title','wazuh.rule.description','wazuh.rule.id','wazuh.rule.level','wazuh.agent.name','host.hostname','rule.id','rule.title','@timestamp', 'agent.name', 'rule.description', 'rule.level', 'message.title', 'event.severity', 'rule.name', 'host.name', 'severity', 'title']
    result = read('/wazuh-findings-v5-*/_search', {
        'size': 15, '_source': fields, 'sort': [{'@timestamp':'desc'}],
        'query': {'range': {'@timestamp': {'gte':'now-24h','lte':'now'}}}})
    if result.get('_shards',{}).get('failed'):
        raise ValueError('incomplete findings')
    events = []
    for hit in result['hits']['hits']:
        doc = hit['_source']
        def field(*keys):
            for key in keys:
                value = doc
                for part in key.split('.'):
                    value = value.get(part) if isinstance(value,dict) else None
                value = doc.get(key,value)
                if isinstance(value,list) and value:
                    value=value[0]
                if isinstance(value,(int,str)) and str(value):
                    return str(value)
            return ''
        stamp = field('@timestamp')
        if stamp:
            rule=field('wazuh.rule.id','rule.id')[:32]
            title=field('wazuh.rule.title','wazuh.rule.description','rule.title','rule.description','rule.name','message.title','title')
            events.append(dict(Time=stamp[:40], Host=field('wazuh.agent.name','agent.name','host.name','host.hostname')[:80],
                Title=((('Rule '+rule+' / ') if rule else '')+(title or 'Title missing in index'))[:144],
                Level=field('wazuh.rule.level','event.severity','severity','rule.level')[:24]))
    return events

def extra_index(read,out,errors):
    try:
        out['Events'] = summaries(read)
    except Exception:
        errors.append('Finding summaries unavailable')
    try:
        result=read('/wazuh-findings-v5-*/_search',{'size':0,'aggs':{'last':{'max':{'field':'@timestamp'}}}})
        latest=result['aggregations']['last']['value']
        if latest:
            out['LastEvent']=int(latest/1000)
    except Exception:
        errors.append('Finding timestamp unavailable')
    try:
        aggs={'hosts':{'terms':{'field':'agent.name','size':128},'aggs':{'levels':{'terms':{'field':'vulnerability.severity','size':12}}}}}
        result=read('/wazuh-states-vulnerabilities-*/_search',{'size':0,'aggs':aggs})
        if result['_shards']['failed'] or not result['_shards']['total']:
            raise ValueError()
        hosts=result['aggregations']['hosts']
        if hosts['sum_other_doc_count']:
            errors.append('Vulnerability list truncated')
        out['Vulns']={b['key']:{k['key'].lower():k['doc_count'] for k in b['levels']['buckets']} for b in hosts['buckets']}
    except Exception:
        errors.append('Vulnerability index unavailable')
    out['Logs']=log_sizes(Path('/var/log/wazuh-indexer'))
    out['Logs'].update(log_sizes(Path('/var/wazuh-manager/logs')))

def ids():
    root=Path('/var/log/suricata')
    out={'Running':subprocess.run(['systemctl','is-active','--quiet','suricata.service']).returncode==0}
    try:
        out['LogBytes']=int(run('du','-sb',str(root)).split()[0])
        stats=root/'stats.log'
        if time.time()-stats.stat().st_mtime<180:
            with stats.open('rb') as f:
                f.seek(max(0,stats.stat().st_size-524288))
                out.update(parse_stats(f.read().decode(errors='replace')))
    except (OSError,subprocess.CalledProcessError):
        pass
    out['Logs']=log_sizes(root)
    try:
        proc=subprocess.run(['suricatasc','-c','ruleset-stats'],capture_output=True,timeout=4,check=True)
        stats=json.loads(proc.stdout)['message']
        if isinstance(stats,dict):
            stats=[stats]
        if stats:
            out['RulesLoaded']=sum(int(row['rules_loaded']) for row in stats)
            out['RulesFailed']=sum(int(row['rules_failed']) for row in stats)
    except (OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError):
        pass
    warnings=[]
    try:
        out['Incidents']=recent_alerts(root/'eve.json',warnings)
    except OSError:
        warnings.append('EVE alerts unavailable')
    if 'Drops' not in out:
        warnings.append('No recent kernel_drops sample in stats.log')
    if warnings:
        out['Error']='. '.join(warnings)
    return out

def alerts(read,now,items=None):
    from datetime import datetime, timezone
    levels=Counter()
    seen=set()
    for offset in range(0,10000,100):
        page=read('/_plugins/_alerting/monitors/alerts?sortString=start_time&sortOrder=desc&size=100&startIndex='+str(offset))
        for a in page['alerts']:
            if int(a['start_time'])<(now-86400)*1000:
                return levels
            if a['id'] not in seen:
                levels['P'+str(int(a['severity']))]+=1
                seen.add(a['id'])
                if items is not None and len(items)<15:
                    title=' / '.join(str(a[k]) for k in ('monitor_name','trigger_name') if a.get(k))
                    items.append(dict(Time=datetime.fromtimestamp(int(a['start_time'])/1000,timezone.utc).isoformat(),
                        Title=(title or 'Monitor alert')[:144],Host='',Level=('P'+str(int(a['severity']))+' '+str(a.get('state') or ''))[:40]))
        if offset+len(page['alerts'])>=page['totalAlerts']:
            return levels
        if not page['alerts']:
            break
    raise ValueError('incomplete alerts')

def index():
    import http.client
    if not (CONF/'index.json').exists():
        return {'Error':'Run sudo socward-metrics setup on Wazuh'}
    cfg=json.loads((CONF/'index.json').read_text())
    context=ssl.create_default_context(cafile=cfg['ca'])
    auth='Basic '+base64.b64encode((cfg['user']+':'+cfg['password']).encode()).decode()
    def read(path,body=None):
        c=http.client.HTTPSConnection(cfg['host'],9200,context=context,timeout=8)
        try:
            c.request('GET' if body is None else 'POST',path,None if body is None else json.dumps(body),
                      {'Authorization':auth,'Content-Type':'application/json'})
            response=c.getresponse()
            if response.status!=200:
                raise ValueError('HTTP '+str(response.status))
            return json.loads(response.read(4000000))
        finally:
            c.close()
    out={}
    errors=[]
    try:
        page=read('/wazuh-findings-v5-*/_count',{'query':{'range':{'@timestamp':{'gte':'now-24h','lte':'now'}}}})
        if page['_shards']['failed'] or not page['_shards']['total']:
            raise ValueError('index unavailable')
        out['Findings']=page['count']
    except Exception as e:
        errors.append('Findings: '+type(e).__name__)
    try:
        items=[]
        levels=alerts(read,int(time.time()),items)
        out.update(MonitorAlerts=items,Alerts=sum(levels.values()),Levels=dict(levels))
    except Exception as e:
        errors.append('Alerts: '+type(e).__name__)
    extra_index(read,out,errors)
    if errors:
        out['Error']=' · '.join(errors)
    return out

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def receiver_root(ct,url):
    # For new, explicit HTTPS installs obtain the public root over pct.
    if not url.startswith('https://'):
        return ''
    path='/var/lib/socward/local-https/'
    marker=run('pct','exec',ct,'--','sh','-c','if test -f '+path+'enabled; then cat '+path+'enabled; fi').decode().strip()
    if not marker or url not in ('https://'+marker,'https://'+marker+':443'):
        return ''
    return run('pct','exec',ct,'--','cat',path+'root.crt').decode('ascii')

def verified_root(headers,key,packet):
    if not headers.get('Socward-Root'):
        return None
    root=base64.b64decode(headers['Socward-Root'],validate=True)
    proof=base64.b64decode(headers.get('Socward-Proof',''),validate=True)
    expected=hmac.digest(key,b'SOCward HTTPS v1\x00'+packet+root,'sha256')
    if not hmac.compare_digest(expected,proof):
        raise RuntimeError('Invalid receiver certificate proof')
    return root

def collect():
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    kind,url=(CONF/'target').read_text().splitlines()
    try:
        data=ids() if kind=='ids' else host_sample() if kind=='pve' else index()
    except Exception as e:
        data={'Error':type(e).__name__}
    data['At']=int(time.time())
    if kind=='ids':
        while data.get('Incidents') and len(json.dumps(data).encode())>64000:
            data['Incidents'].pop()
    nonce=os.urandom(12)
    packet=nonce+AESGCM((CONF/'key').read_bytes()).encrypt(nonce,json.dumps(data).encode(),kind.encode())
    key=(CONF/'key').read_bytes()
    state=Path('/var/lib/socward-metrics')/(hashlib.sha256(key+url.encode()).hexdigest()+'.crt')
    handlers=[urllib.request.ProxyHandler({}),NoRedirect()]
    dest=url
    if state.exists():
        dest='https://'+urllib.parse.urlsplit(url).hostname
        handlers.append(urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=str(state))))
    elif url.startswith('https://') and (CONF/'receiver.crt').exists():
        handlers.append(urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=str(CONF/'receiver.crt'))))
    req=urllib.request.Request(dest+'/lab-sample/'+kind,data=packet,headers={'Content-Type':'application/octet-stream'})
    with urllib.request.build_opener(*handlers).open(req,timeout=10) as r:
        if r.status!=204:
            raise RuntimeError('sensor rejected')
        if dest.startswith('http://'):
            root=verified_root(r.headers,key,packet)
            if root:
                ctx=ssl.create_default_context(cadata=root.decode('ascii'))
                check='https://'+urllib.parse.urlsplit(url).hostname+'/healthz'
                with urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect(),urllib.request.HTTPSHandler(context=ctx)).open(check,timeout=8) as health:
                    if health.status!=200 or json.load(health).get('status')!='ok':
                        raise RuntimeError('HTTPS receiver is unhealthy')
                save(state,root)
                print('Verified local HTTPS for subsequent samples')
    print(kind,data.get('Error','sample delivered'),urllib.parse.urlsplit(dest).scheme)

def setup():
    host=input('Local indexer TLS host or IP (without port): ').strip()
    if not re.fullmatch('[a-zA-Z0-9.-]+',host):
        raise SystemExit('Invalid hostname')
    ca=input('Local CA PEM file [/etc/wazuh-indexer/certs/root-ca.pem]: ').strip() or '/etc/wazuh-indexer/certs/root-ca.pem'
    ssl.create_default_context(cafile=ca)
    user=input('Read-only indexer account: ').strip()
    if not user or user.lower() in ('admin','root'):
        raise SystemExit('Use a restricted reader')
    password=getpass.getpass('Indexer password: ')
    if not password:
        raise SystemExit('Empty password')
    save(CONF/'index.json',json.dumps(dict(host=host,ca=ca,user=user,password=password)).encode())
    run('systemctl','start',APP.name+'.service')
    print('Check the SOC tab in one minute.')

def guest_install(bundle):
    update_sender(bundle['kind'],base64.b64decode(bundle['code']),bundle)

def update_sender(kind,source,bundle=None):
    """Refresh preserves the receiver. Only an explicit install provisions a new key."""
    old=CONF.with_name('rackward-metrics')
    old_app=APP.with_name('rackward-metrics')
    legacy_files=[old_app,UNITS/'rackward-metrics.service',UNITS/'rackward-metrics.timer']
    new_files=[APP,UNITS/'socward-metrics.service',UNITS/'socward-metrics.timer']
    legacy=old.exists() or any(p.exists() for p in legacy_files)
    current=old if legacy else CONF
    if legacy and (CONF.exists() or any(p.exists() for p in new_files)):
        raise RuntimeError('Both sensor layouts exist. Review the two configurations before migrating.')
    if legacy or bundle is None or (current/'target').exists():
        if (current/'target').read_text().splitlines()[0]!=kind:
            raise RuntimeError('Wrong sensor type')
    if bundle is None:
        if not (old_app if legacy else APP).is_file() or len((current/'key').read_bytes())!=32:
            raise RuntimeError('Missing sensor or key')
        if kind=='index' and not (current/'index.json').is_file():
            raise RuntimeError('Missing index settings')
    if not legacy:
        if bundle is not None:
            write_sender(source,bundle)
        else:
            previous=APP.read_bytes()
            save(APP.with_suffix('.previous'),previous,0o700)
            # Pre-HTTPS units use ProtectSystem=strict without a writable
            # certificate directory. Keep local overrides and timer settings.
            unit=APP.name+'.service'
            drop=UNITS/(unit+'.d')/'socward-state.conf'
            created_drop=False
            try:
                current_dirs=run('systemctl','show',unit,'--property=StateDirectory','--value').split()
                if b'socward-metrics' not in current_dirs:
                    if current_dirs or drop.exists() or drop.is_symlink():
                        raise RuntimeError('Review custom StateDirectory for '+unit)
                    drop.parent.mkdir(mode=0o755,exist_ok=True)
                    save(drop,b'[Service]\nStateDirectory=socward-metrics\nStateDirectoryMode=0700\n',0o644)
                    created_drop=True
                    run('systemctl','daemon-reload')
                save(APP,source,0o755)
                run('systemctl','start',unit)
            except Exception:
                save(APP,previous,0o755)
                if created_drop:
                    drop.unlink()
                    run('systemctl','daemon-reload')
                raise
        return

    if any(p.is_symlink() or not p.is_file() for p in legacy_files) or old.is_symlink():
        raise RuntimeError('Expected standard rackward-metrics files')
    import shutil
    timer='rackward-metrics.timer'
    enabled=subprocess.run(['systemctl','is-enabled','--quiet',timer]).returncode==0
    active=subprocess.run(['systemctl','is-active','--quiet',timer]).returncode==0
    archived=[]
    created=False
    try:
        run('systemctl','disable','--now',timer)
        run('systemctl','stop','rackward-metrics.service')
        CONF.mkdir(mode=0o700)
        created=True
        shutil.copytree(old,CONF,dirs_exist_ok=True,symlinks=True)
        CONF.chmod(0o700)
        archive=CONF/'previous-install'
        archive.mkdir(mode=0o700)
        for path in legacy_files:
            backup=archive/path.name
            shutil.move(path,backup)
            archived.append((path,backup))
        write_sender(source,bundle)
        if bundle is None:
            run('systemctl','start','socward-metrics.service')
        run('systemctl','is-active','--quiet','socward-metrics.timer')
        old.rename(archive/'config')
    except BaseException:
        if created:
            subprocess.run(['systemctl','disable','--now','socward-metrics.timer'])
            subprocess.run(['systemctl','stop','socward-metrics.service'])
            for path in new_files:
                path.unlink(missing_ok=True)
            for path,backup in archived:
                shutil.move(backup,path)
            shutil.rmtree(CONF)
        run('systemctl','daemon-reload')
        if enabled:
            run('systemctl','enable',timer)
        if active:
            run('systemctl','start',timer)
        raise

def write_sender(source,bundle):
    CONF.mkdir(mode=0o700,exist_ok=True)
    save(APP,source,0o755)
    if bundle is not None:
        if bundle.get('root'):
            save(CONF/'receiver.crt',bundle['root'].encode('ascii'))
        else:
            (CONF/'receiver.crt').unlink(missing_ok=True)
        save(CONF/'key',base64.b64decode(bundle['key']))
        save(CONF/'target',(bundle['kind']+'\n'+bundle['url']).encode())
    base=UNITS
    save(base/'socward-metrics.service',b"""[Unit]
Description=Publish encrypted local SOC totals
After=network-online.target
[Service]
Type=oneshot
StateDirectory=socward-metrics
StateDirectoryMode=0700
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
TimeoutStartSec=50
ExecStart=/usr/bin/python3 -I /usr/local/sbin/socward-metrics collect
""",0o644)
    save(base/'socward-metrics.timer',b"""[Unit]
Description=Sample SOC counters
[Timer]
OnBootSec=15
OnUnitActiveSec=60
AccuracySec=5
[Install]
WantedBy=timers.target
""",0o644)
    run('systemctl','daemon-reload')
    run('systemctl','enable','--now','socward-metrics.timer')

def guest_program(source, entry):
    # Load the whole helper as a module, independent of the CLI guard's formatting.
    program = b"__name__ = 'socward_guest'\n" + source + b"\n" + entry + b"\n"
    compile(program, 'socward_guest', 'exec')
    return program

def pve(ct,url,ids_vm=None,index_vm=None):
    if not re.fullmatch(r'https?://[a-zA-Z0-9.-]+(:[0-9]+)?',url):
        raise SystemExit('Invalid SOCward address')
    targets=[(v,k) for v,k in ((ids_vm,'ids'),(index_vm,'index')) if v is not None]
    ids=[ct]+[v for v,_ in targets]
    if not targets or not all(re.fullmatch(r'[1-9][0-9]{2,8}',i) for i in ids) or len(set(ids))!=len(ids):
        raise SystemExit('Use distinct numeric guest IDs')
    version=run('pct','exec',ct,'--','/usr/local/bin/socward','version')
    if not supported(version):
        raise SystemExit('Upgrade to SOCward first')
    def guest(vm,cmd,data=None):
        args=['qm','guest','exec',vm,'--timeout','60']
        if data is not None:
            args+=['--pass-stdin','1']
        r=json.loads(run(*args,'--','/usr/bin/python3','-I',*(['-'] if data is not None else ['-c',cmd]),data=data))
        if r.get('exitcode')!=0:
            raise SystemExit('VM '+vm+' failed. Verify the guest agent, python3-cryptography, service and log paths. '+r.get('err-data','')[-300:])
        return r.get('out-data','').strip()
    src=Path(__file__).read_bytes()
    for vm,kind in targets:
        print('Checking',kind,'on VM',vm,'for SOCward CT',ct,flush=True)
        guest(vm,'from cryptography.hazmat.primitives.ciphers.aead import AESGCM;from pathlib import Path;assert Path("/var/log/suricata").is_dir()' if kind=='ids' else 'from cryptography.hazmat.primitives.ciphers.aead import AESGCM;from pathlib import Path;assert Path("/etc/wazuh-indexer").is_dir()')
        key=os.urandom(32)
        bundle={'kind':kind,'url':url,'root':receiver_root(ct,url),'key':base64.b64encode(key).decode(),'code':base64.b64encode(src).decode()}
        installer=guest_program(src,b"guest_install("+repr(bundle).encode()+b")\n"+b"""if not APP.is_file() or not os.access(APP,os.X_OK):
    raise SystemExit('Sender executable missing')
run('systemctl','is-active','--quiet',APP.name+'.timer')
print(APP)
""")
        installed=guest(vm,None,installer)
        if installed!='/usr/local/sbin/socward-metrics':
            raise SystemExit('Cannot verify the sender path on VM '+vm+'. Check its timer before retrying.')
        with tempfile.NamedTemporaryFile(dir='/root') as f:
            f.write(key)
            f.flush()
            run('pct','push',ct,f.name,'/etc/socward/soc-'+kind+'.key','--perms','0640')
        run('pct','exec',ct,'--','chown','root:socward','/etc/socward/soc-'+kind+'.key')
        print('Configured',kind,'on VM',vm)
        print('Sender on VM',vm,installed,'(timer active)')
        if kind=='index':
            print('On the indexer VM, for first-time credentials run: sudo',installed,'setup')
        print('Verify on VM',vm,': sudo journalctl -u',Path(installed).name+'.service','-n 15 --no-pager')

if __name__=='__main__':
    commands={'install-ids':3,'install-index':3,'pve':4,'host':2,'refresh-ids':1,'refresh-index':1,'refresh-host':0,'setup':0,'collect':0}
    usage=('SOCward sensor installer 3.3\n'
           'Proxmox: python3 soc-sensor.py install-ids CT_ID URL IDS_VM_ID\n'
           '         python3 soc-sensor.py install-index CT_ID URL INDEX_VM_ID\n'
           'Other commands: pve CT_ID URL IDS_VM_ID INDEX_VM_ID, host CT_ID URL, refresh-host, refresh-ids VM_ID, refresh-index VM_ID, setup, collect')
    if sys.argv[1:] in (['--help'],['-h']):
        print(usage)
        sys.exit(0)
    if len(sys.argv)<2 or commands.get(sys.argv[1])!=len(sys.argv)-2:
        raise SystemExit('Unknown command or wrong argument count. Check your installer version.\n'+usage)
    if sys.argv[1]=='refresh-host':
        update_sender('pve',Path(__file__).read_bytes())
        print('Host sensor updated')
    elif sys.argv[1] in ('refresh-ids','refresh-index'):
        vm=sys.argv[2]
        check_code="expected="+repr(sys.argv[1][8:])+"\n"+"""
if expected=='ids' and not Path('/var/log/suricata').is_dir(): raise RuntimeError('Missing IDS logs')
update_sender(expected,source)
"""
        source=Path(__file__).read_bytes()
        code=guest_program(source,b"source="+repr(source).encode()+b"\n"+check_code.encode())
        result=json.loads(run('qm','guest','exec',vm,'--timeout','80','--pass-stdin','1','--','/usr/bin/python3','-I','-',data=code))
        if result.get('exitcode')!=0:
            raise SystemExit('Sensor refresh failed. Check the guest agent and socward-metrics logs.')
        print(sys.argv[1][8:],'sensor updated on VM',vm)
    elif sys.argv[1]=='host':
        install_host(*sys.argv[2:])
    elif sys.argv[1] in ('install-ids','install-index'):
        ct,url,vm=sys.argv[2:]
        pve(ct,url,**({'ids_vm':vm} if sys.argv[1]=='install-ids' else {'index_vm':vm}))
    elif sys.argv[1]=='pve':
        pve(*sys.argv[2:])
    elif sys.argv[1]=='setup':
        setup()
    elif sys.argv[1]=='collect':
        collect()
