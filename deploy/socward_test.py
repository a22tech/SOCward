import runpy, unittest
from pathlib import Path
import lab
sensor=runpy.run_path(str(Path(__file__).with_name("soc-sensor.py")))

class TestTelemetry(unittest.TestCase):
    def test_bad_timestamps_do_not_displace_alerts(self):
        import json, tempfile
        from unittest.mock import patch
        row=dict(timestamp="2026-01-01T10:00:00.123456+0000",event_type="alert",
                 src_ip="192.0.2.1",dest_ip="192.0.2.2",alert=dict(signature="sample",severity=1))
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sensor['recent_alerts'].__globals__,network_owner=lambda ip: ''):
            p=Path(tmp)/'eve.json'
            p.write_text('\n'.join(json.dumps(x) for x in [row]+[dict(row,timestamp='bad')]*20))
            warnings=[]
            self.assertEqual([x['Time'] for x in sensor["recent_alerts"](p,warnings)],[row['timestamp']])
            self.assertEqual(warnings,['Incomplete EVE sample (20 unreadable records)'])

    def test_https_anchor_requires_valid_proof_for_this_packet(self):
        import base64, hmac
        key, packet, root = bytes(range(32)), b'sample', b'public root'
        proof = hmac.digest(key, b'SOCward HTTPS v1\x00' + packet + root, 'sha256')
        headers = {'Socward-Root': base64.b64encode(root), 'Socward-Proof': base64.b64encode(proof)}
        verify = sensor['verified_root']
        self.assertIsNone(verify({}, key, packet))
        self.assertEqual(verify(headers, key, packet), root)
        with self.assertRaises(RuntimeError):
            verify(headers, key, packet + b'x')
        with self.assertRaises(RuntimeError):
            verify(headers, bytes(32), packet)
        headers['Socward-Root'] = base64.b64encode(b'other root')
        with self.assertRaises(RuntimeError):
            verify(headers, key, packet)

    def test_sensor_guide_matches_script(self):
        import hashlib
        root = Path(__file__).parent
        digest = hashlib.sha256((root / "soc-sensor.py").read_bytes()).hexdigest()
        self.assertIn(f"with {chr(96)}{digest}{chr(96)}", (root / "SOC.md").read_text(encoding="utf-8"))

    def test_refresh_existing_protected_unit(self):
        import tempfile
        from unittest.mock import patch
        update=sensor['update_sender']
        for role in ('ids','index','pve'):
            for mode in ('upgrade','existing','failure'):
                with self.subTest(role=role,mode=mode), tempfile.TemporaryDirectory() as tmp:
                    root=Path(tmp)
                    conf=root/'config'/'socward-metrics'
                    conf.mkdir(parents=True)
                    app=root/'socward-metrics'
                    app.write_bytes(b'old')
                    units=root/'units'
                    units.mkdir()
                    unit=units/'socward-metrics.service'
                    unit.write_text('[Service]\nProtectSystem=strict\n')
                    drop=units/'socward-metrics.service.d'/'socward-state.conf'
                    (conf/'key').write_bytes(b'a'*32)
                    (conf/'target').write_text(role+'\nhttp://receiver')
                    (conf/'index.json').write_bytes(b'private')
                    calls=[]
                    def run(*args):
                        calls.append(args[1])
                        if args[1]=='show':
                            return b'socward-metrics' if mode=='existing' else b''
                        if args[1]=='start' and mode=='failure':
                            raise RuntimeError('failed start')
                    with patch.dict(update.__globals__,CONF=conf,APP=app,UNITS=units,run=run):
                        if mode=='failure':
                            with self.assertRaises(RuntimeError):
                                update(role,b'new')
                            self.assertEqual(app.read_bytes(),b'old')
                            self.assertFalse(drop.exists())
                            self.assertEqual(calls[-1],'daemon-reload')
                        else:
                            update(role,b'new')
                            self.assertEqual(app.read_bytes(),b'new')
                            if mode=='upgrade':
                                self.assertIn('StateDirectory=socward-metrics',drop.read_text())
                                self.assertEqual(calls,['show','daemon-reload','start'])
                            else:
                                self.assertFalse(drop.exists())
                    self.assertEqual((conf/'key').read_bytes(),b'a'*32)
                    self.assertIn('ProtectSystem=strict',unit.read_text())

    def test_sender_migration(self):
        import tempfile, subprocess, base64
        from unittest.mock import patch
        update=sensor['update_sender']
        for role in ('ids','index','pve'):
            for mode in ('refresh','install','failure','conflict'):
                with self.subTest(role=role,mode=mode), tempfile.TemporaryDirectory() as tmp:
                    root=Path(tmp)
                    old=root/'rackward-metrics'
                    new=root/'socward-metrics'
                    old.mkdir()
                    units=root/'units'
                    units.mkdir()
                    app=root/'bin'/'socward-metrics'
                    app.parent.mkdir()
                    files=[app.with_name(old.name),units/'rackward-metrics.timer',units/'rackward-metrics.service']
                    for p in files:
                        p.write_bytes(b'old')
                    (old/'target').write_bytes((role+'\nhttps://receiver').encode())
                    (old/'key').write_bytes(b'a'*32)
                    (old/'index.json').write_bytes(b'private')
                    calls=[]
                    def run(*args,**kw):
                        calls.append(args)
                        if args[1]=='show':
                            return b'socward-metrics'
                        if mode=='failure' and args[1:]==('start','socward-metrics.service'):
                            raise RuntimeError('delivery failed')
                    with patch.dict(update.__globals__,CONF=new,APP=app,UNITS=units,run=run), patch.object(subprocess,'run') as proc:
                        proc.return_value.returncode=0
                        if mode in ('failure','conflict'):
                            if mode=='conflict':
                                new.mkdir()
                            with self.assertRaises(RuntimeError):
                                update(role,b'new')
                            self.assertTrue(all(p.exists() for p in files))
                            self.assertEqual((old/'key').read_bytes(),b'a'*32)
                            if mode=='failure':
                                self.assertIn(('systemctl','start','rackward-metrics.timer'),calls)
                            else:
                                self.assertFalse(calls)
                            continue
                        bundle=dict(kind=role,url='https://receiver',key=base64.b64encode(b'b'*32)) if mode=='install' else None
                        update(role,b'new',bundle)
                        self.assertFalse(any(p.exists() for p in files))
                        self.assertFalse(old.exists())
                        self.assertEqual((new/'index.json').read_bytes(),b'private')
                        self.assertEqual((new/'key').read_bytes(),(b'b' if bundle else b'a')*32)
                        self.assertEqual((new/'target').read_bytes(),(role+'\nhttps://receiver').encode())
                        self.assertIn(('systemctl','disable','--now','rackward-metrics.timer'),calls)
                        self.assertIn(('systemctl','enable','--now','socward-metrics.timer'),calls)
                        update(role,b'next')
                        self.assertEqual(app.read_bytes(),b'next')

    def test_guest_payload_boundary(self):
        src = Path(__file__).with_name("soc-sensor.py").read_bytes()
        program=sensor["guest_program"](src,b"loaded = callable(guest_install)")
        namespace={}
        exec(compile(program,"guest_test","exec"),namespace)
        self.assertTrue(namespace["loaded"])
        self.assertEqual(namespace["__name__"],"socward_guest")

    def test_invalid_eve_is_not_a_quiet_sample(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"eve"
            p.write_text("invalid\n{}\n")
            warnings=[]
            self.assertEqual(sensor["recent_alerts"](p,warnings),[])
            self.assertIn("2 unreadable records",warnings[0])
            p.write_text('{"event_type":"stats"}\n')
            warnings=[]
            self.assertEqual(sensor["recent_alerts"](p,warnings),[])
            self.assertEqual(warnings,[])

    def test_cpu_thermal_sensor(self):
        import tempfile
        with tempfile.TemporaryDirectory() as root:
            chip=Path(root)/'hwmon0'
            chip.mkdir()
            self.assertIsNone(sensor['host_thermal'](Path(root)))
            (chip/'name').write_text('coretemp')
            (chip/'temp1_label').write_text('Package id 0')
            (chip/'temp1_input').write_text('53000')
            self.assertEqual(sensor['host_thermal'](Path(root)),53)
            (chip/'name').write_text('nvme')
            self.assertIsNone(sensor['host_thermal'](Path(root)))

    def test_wazuh5(self):
        for doc in [{'wazuh.rule.title':['Example'],'wazuh.rule.id':7,'wazuh.agent.name':'node','wazuh.rule.level':'high'},
                    {'wazuh':{'rule':{'title':'Example','id':'7','level':'high'},'agent':{'name':'node'}}}]:
            doc['@timestamp']='2026-01-01T00:00:00Z'
            self.assertEqual(sensor['summaries'](lambda *args:{'hits':{'hits':[{'_source':doc}]}})[0],
                dict(Time=doc['@timestamp'],Host='node',Title='Rule 7 / Example',Level='high'))
        items=[]
        alert=dict(id='test',severity='2',start_time=100000,monitor_name='Monitor',trigger_name='Threshold')
        sensor['alerts'](lambda path:dict(alerts=[alert,alert],totalAlerts=2),101,items)
        self.assertEqual([x['Title'] for x in items],['Monitor / Threshold'])

    def test_host_inventory_under_read_only_systemd(self):
        import tempfile
        from unittest.mock import patch
        sample=sensor['host_sample']
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            for name in ('103.conf','105.conf','104.conf.bak','other.conf','12.conf','.103.conf'):
                (directory/name).touch()
            calls=[]
            def run(*args):
                calls.append(args)
                if args==('hostname','-s'):
                    return b'node'
                if args==('/usr/sbin/dmsetup','status','--target','thin-pool'):
                    return b'vg-data-tpool: 0 123456 thin-pool 42 1/100 8/32 - rw'
                if args==('pvesh','get','/nodes/node/qemu','--output-format','json'):
                    return b'[{"vmid":100}]'
                if args[0]=='pvesh' and args[2].endswith('/snapshot'):
                    return b'[{"name":"current"},{"name":"before","snaptime":123}]'
                raise AssertionError(args)
            def config(path):
                self.assertEqual(path,'/etc/pve/local/lxc')
                return directory
            with patch.dict(sample.__globals__,run=run,Path=config,host_thermal=lambda:42), \
                 patch.object(sensor['os'],'getloadavg',return_value=(0,0,0),create=True):
                data=sample()
                self.assertNotIn('Error',data)
                self.assertEqual(data['Volumes'],[dict(Name='vg-data-tpool',Metadata=1.0,Data=25.0)])
                self.assertEqual([x['Guest'] for x in data['Snapshots']],['qemu/100','lxc/103','lxc/105'])
                self.assertEqual([a[2] for a in calls if a[0]=='pvesh'],[
                    '/nodes/node/qemu','/nodes/node/qemu/100/snapshot',
                    '/nodes/node/lxc/103/snapshot','/nodes/node/lxc/105/snapshot'])
                for entry in directory.iterdir():
                    entry.unlink()
                self.assertNotIn('Error',sample())
                directory=directory/'missing'
                self.assertEqual(sample()['Error'],'Incomplete snapshot inventory')

    def test_pool_status(self):
        parse=sensor['thin_status']
        self.assertEqual(parse('vg-data-tpool: 0 123456 thin-pool 42 1/100 8/32 - rw discard_passdown'),
            [dict(Name='vg-data-tpool',Metadata=1.0,Data=25.0)])
        for bad in ['', 'vg-data: 0 12 thin-pool Fail','vg-data: 0 12 thin-pool 1 0/0 1/10']:
            with self.assertRaises(ValueError):
                parse(bad)

    def test_version(self):
        for v in [b"rackward v1.20.0-socward.2 (built unknown)", b"SOCward v2.1", b"SOCward v2.7.1 (built test)", b"SOCward v3"]:
            self.assertTrue(sensor["supported"](v))
        self.assertFalse(sensor["supported"](b"rackward v1.20.0-lab.6"))
        self.assertFalse(sensor["supported"](b"rackward v2.1"))

    def test_summary_fields(self):
        def read(path, query):
            self.assertNotIn("full_log", query["_source"])
            return {"hits":{"hits":[{"_source":{"@timestamp":"2026-01-01T00:00:00Z","agent":{"name":"node"},"rule":{"description":"Example","level":4},"full_log":"unwanted"}}]}}
        self.assertEqual(sensor["summaries"](read),[dict(Time="2026-01-01T00:00:00Z",Host="node",Title="Example",Level="4")])
    def test_update_target(self):
        self.assertEqual((lab.REPO,lab.BRANCH),("a22tech/socward","main"))

    def test_reverse_tls_and_dns(self):
        import json,tempfile
        base=dict(timestamp="2026-01-01T10:00:00+00:00",src_ip="10.0.0.2",dest_ip="192.0.2.3",src_port=4000,dest_port=443,flow_id=9007199254740993)
        query=dict(base,event_type="dns",dns=dict(type="query",queries=[dict(rrname="example.org.",rrtype="A")]))
        tls=dict(base,event_type="tls",tls=dict(sni="EXAMPLE.ORG",issuerdn="Issuer"))
        alert=dict(base,event_type="alert",src_ip=base["dest_ip"],dest_ip=base["src_ip"],src_port=443,dest_port=4000,alert=dict(signature="Test",severity=2))
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"eve"
            p.write_text("\n".join(map(json.dumps,[query,dict(query,src_ip="10.0.0.8"),dict(alert,flow_id=10),alert,tls,dict(tls,flow_id=12,src_ip="10.0.0.5")])))
            a,b=sensor["recent_alerts"](p)
            self.assertEqual((a["SNI"],a["Issuer"],a["TLSCount"],len(a["DNS"]),a["Flow"]),("example.org","Issuer",2,1,"9007199254740993"))
            self.assertEqual(b["SNI"],"")

    def test_dns_alert_without_tls(self):
        import json,tempfile
        event=dict(timestamp="2026-01-01T10:00:00+00:00",src_ip="10.0.0.2",dest_ip="10.0.0.1",flow_id=42,
                   event_type="alert",alert=dict(signature="DNS",severity=2),
                   dns=dict(type="request",queries=[dict(rrname="Sample.example.org",rrtype="HTTPS")]))
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"eve"
            p.write_text(json.dumps(event))
            a=sensor["recent_alerts"](p)[0]
            self.assertEqual((a["Query"],a["QueryType"],a["SNI"],a["TLSCount"]),("sample.example.org","HTTPS","",0))

class SingleSender(unittest.TestCase):
    def test_only_selected_vm_receives_a_key(self):
        import tempfile
        from unittest.mock import patch
        pve = sensor["pve"]
        tmp = tempfile.NamedTemporaryFile
        for role in ("ids", "index"):
            calls = []
            def run(*args, **kwargs):
                calls.append(args)
                if kwargs.get("data"):
                    compile(kwargs["data"], "guest_install", "exec")
                    return b'{"exitcode":0,"out-data":"/usr/local/sbin/socward-metrics"}'
                return b"SOCward v3.2.0" if args[-1] == "version" else b'{"exitcode":0}'
            with patch.dict(pve.__globals__, run=run), patch.object(tempfile, "NamedTemporaryFile", lambda **kw: tmp()):
                with self.assertRaises(SystemExit):
                    pve("101", "http://example.test", ids_vm="101")
                self.assertEqual(calls, [])
                pve("101", "https://example.test", **{role+"_vm": "102"})
            self.assertEqual([a[3] for a in calls if a[0]=="qm"], ["102", "102"])
            self.assertEqual([a[4] for a in calls if a[1]=="push"], ["/etc/socward/soc-"+role+".key"])

    def test_cli_rejects_unrecognized_or_incomplete_commands(self):
        import subprocess, sys
        script = str(Path(__file__).with_name("soc-sensor.py"))
        for args in ([], ["install-id"], ["install-index", "103"], ["--help"]):
            result = subprocess.run([sys.executable,script,*args],capture_output=True,text=True)
            self.assertEqual(result.returncode == 0, args == ["--help"])
            self.assertIn("install-ids",result.stdout+result.stderr)
            self.assertIn("install-index",result.stdout+result.stderr)
