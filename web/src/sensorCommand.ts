const download = "file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&\ncurl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/d70175a38968fe90cb02d1ee345bc49dc97718a4/deploy/soc-sensor.py -o \"$file\" &&\necho \"ab96b058cff50c364a62ac4fe264ad7d5c94e2f59d5d51b5e75a47f7c059524a  $file\" | sha256sum -c - &&\npython3 \"$file\" --help";

export function validOrigin(value:string) {
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]{1,5})?$/.test(value)) return false;
  try {
    const {hostname,port} = new URL(value);
    return port !== "0" && !/^(localhost\.?$|127\.|0\.0\.0\.0$)/i.test(hostname);
  } catch {
    return false;
  }
}

export function sensorCommand(kind:"pve"|"ids"|"index", refresh:boolean, ct:string, vm:string, url:string) {
  const host = kind === "pve";
  const id = /^[1-9]\d{2,8}$/;
  if (!host && !id.test(vm)) return "";
  if (!refresh && (!id.test(ct) || ct === vm || !validOrigin(url))) return "";
  const action = refresh ? "refresh-" + (host ? "host" : kind + " " + vm)
    : (host ? "host" : "install-" + kind) + " " + ct + " " + url + (host ? "" : " " + vm);
  return download + " &&\n" + (host ? "" : "qm agent " + vm + " ping &&\n") + 'python3 "$file" ' + action;
}
